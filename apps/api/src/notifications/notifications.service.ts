import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';
import {
  MailerService,
  type DeliveryOutcome,
  type MailAttachment,
} from './mailer.service.js';
import { SmsService } from './sms.service.js';
import {
  shipmentEmail,
  shipmentSms,
  statusEmail,
  statusSms,
  type ClientContact,
  type NotificationTarget,
  type ShipmentForMessage,
} from './notification-templates.js';
import { buildReceiptPdf, type ReceiptData } from './receipt-pdf.js';
import { encodeQrPng } from './qr-png.js';
import { SHIPMENT_STATUS_LABELS } from './labels.js';
import { FirestoreService } from '../firebase/firestore.service.js';
import { SiteService, type SiteSettings } from '../site/site.service.js';
import { COLLECTIONS, toPlain } from '../firebase/firestore.helpers.js';
import { patchOne, readOne } from '../firebase/firestore.utils.js';
import { publicSiteUrl, publicTrackingUrl } from '../common/public-site.js';

/**
 * Notifications client d'une expédition : e-mail + SMS.
 *
 * Comportement par défaut (résumé dans l'e-mail « colis enregistré ») :
 *  - e-mail **activé** (`NOTIFY_EMAIL=0` pour couper) ;
 *  - SMS **désactivé** sauf si `NOTIFY_SMS=1` — un SMS se facture et la
 *    plupart des clients n'ont pas encore d'e-mail au dossier.
 *
 * Règle de sécurité : on n'écrit **jamais** vers une adresse ou un numéro
 * trouvé par tâtonnement. Le destinataire est le client enregistré sur le
 * colis, avec ses coordonnées saisies au dépôt.
 *
 * Les envois sont déclenchés « après coup » (`afterSend`) : une panne SMTP ne
 * doit pas faire échouer la création du colis, et l'utilisateur n'attend pas la
 * réponse du fournisseur.
 */
export type NotificationReport = {
  email?: DeliveryOutcome;
  sms?: DeliveryOutcome;
};

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger('NotificationsService');

  constructor(
    private readonly mailer: MailerService,
    private readonly sms: SmsService,
    private readonly firestore: FirestoreService,
    private readonly site: SiteService,
  ) {}

  /**
   * En-tête et pied du reçu : coordonnées réellement publiées sur le site.
   *
   * Elles se règlent dans Réglages ; le reçu imprimé doit porter le numéro que
   * le client peut appeler, pas une constante compilée dans le code.
   */
  private async receiptChrome(): Promise<
    Pick<ReceiptData, 'siteUrl' | 'contactEmail' | 'contactPhone' | 'contactAddress'>
  > {
    let settings: SiteSettings | null = null;
    try {
      settings = await this.site.read();
    } catch {
      settings = null;
    }

    const cityLine = [settings?.address, settings?.city, settings?.country]
      .filter((part): part is string => Boolean(part && part.trim()))
      .join(', ');

    return {
      siteUrl: publicSiteUrl(),
      contactEmail: settings?.supportEmail ?? settings?.email ?? null,
      contactPhone: settings?.phone ?? null,
      contactAddress: cityLine || null,
    };
  }

  /** Un e-mail part-il par défaut ? (`NOTIFY_EMAIL`, activé par défaut) */
  private get emailEnabled(): boolean {
    return process.env.NOTIFY_EMAIL !== '0';
  }

  /**
   * Un SMS part-il par défaut ?
   *
   * Case cochée dans Réglages (`meta/integrations`) d'abord ; à défaut,
   * `NOTIFY_SMS` fait foi — comportement identique aux déploiements qui n'ont
   * jamais touché aux réglages.
   */
  private async smsEnabled(): Promise<boolean> {
    return this.sms.status().then((state) => state.enabled);
  }

  /**
   * Prévient le client qu'un colis vient d'être enregistré.
   *
   * `force` (utilisé par le renvoi manuel depuis l'administration) ignore les
   * réglages `NOTIFY_*` et envoie sur les canaux possibles.
   */
  async shipmentCreated(
    shipment: ShipmentForMessage,
    recipient: ClientContact,
    options: {
      force?: 'email' | 'sms' | 'both';
      /**
       * Propriétaire du colis à notifier à la place du destinataire.
       * `receipt` fournit les données du reçu à joindre au format PDF.
       */
      owner?: NotificationTarget | null;
      receipt?: ReceiptData | null;
      /** Qui reçoit le SMS ; `null` = personne ici, la file s'en charge. */
      smsTo?: ClientContact | null;
    } = {},
  ): Promise<NotificationReport> {
    return this.dispatch(
      shipment,
      recipient,
      'shipment_created',
      options.force,
      options.owner,
      options.receipt,
      options.smsTo === undefined ? recipient : options.smsTo,
    );
  }

  /** Prévient le client d'un changement de statut. */
  async shipmentStatusChanged(
    shipment: ShipmentForMessage,
    recipient: ClientContact,
  ): Promise<NotificationReport> {
    const label = SHIPMENT_STATUS_LABELS[shipment.status] ?? shipment.status;

    const report: NotificationReport = {};

    if (this.emailEnabled && recipient.email) {
      const message = statusEmail(shipment, recipient, label);
      const qr = qrAttachment(shipment.trackingNumber);
      const outcome = await this.mailer.send({
        to: recipient.email,
        ...message,
        attachments: qr ? [qr] : undefined,
      });
      report.email = outcome;
      await this.mailer.record({
        shipmentId: shipment.id,
        trackingNumber: shipment.trackingNumber,
        channel: 'email',
        recipient: recipient.email,
        recipientName: recipient.fullName,
        template: `status_${shipment.status}`,
        subject: message.subject,
        outcome,
      });
    }

    if (await this.smsEnabled()) {
      const body = statusSms(shipment, recipient, label);
      const result = await this.sms.send(recipient.phone, body);
      report.sms = {
        channel: 'sms',
        status: result.status,
        provider: result.provider,
        error: result.error,
      };
      await this.mailer.record({
        shipmentId: shipment.id,
        trackingNumber: shipment.trackingNumber,
        channel: 'sms',
        recipient: recipient.phone,
        recipientName: recipient.fullName,
        template: `status_${shipment.status}`,
        body,
        outcome: report.sms,
      });
    }

    return report;
  }

  private async dispatch(
    shipment: ShipmentForMessage,
    recipient: ClientContact,
    template: string,
    force?: 'email' | 'sms' | 'both',
    owner?: NotificationTarget | null,
    receipt?: ReceiptData | null,
    smsTarget: ClientContact | null = recipient,
  ): Promise<NotificationReport> {
    const report: NotificationReport = {};

    // Le propriétaire déclaré prime : c'est lui qui a demandé à être notifié
    // de la création et qui doit recevoir le reçu. À défaut, le destinataire.
    const emailTarget: ClientContact = owner?.email ? owner : recipient;

    const wantsEmail =
      (force === 'email' || force === 'both' || (!force && this.emailEnabled)) &&
      Boolean(emailTarget.email);
    const wantsSms =
      force === 'sms' || force === 'both' || (!force && (await this.smsEnabled()));

    if (wantsEmail && emailTarget.email) {
      const attachReceipt = Boolean(receipt);
      const message = shipmentEmail(shipment, emailTarget as ClientContact, {
        attachReceipt,
      });
      const chrome = await this.receiptChrome();
      const qr = qrAttachment(shipment.trackingNumber);
      const outcome = await this.mailer.send({
        to: emailTarget.email,
        ...message,
        attachments: [
          ...(qr ? [qr] : []),
          ...(attachReceipt && receipt
            ? [
                {
                  filename: `${shipment.trackingNumber}-recu.pdf`,
                  content: buildReceiptPdf({ ...receipt, ...chrome }),
                  contentType: 'application/pdf',
                },
              ]
            : []),
        ],
      });
      report.email = outcome;
      await this.mailer.record({
        shipmentId: shipment.id,
        trackingNumber: shipment.trackingNumber,
        channel: 'email',
        recipient: emailTarget.email,
        recipientName: emailTarget.fullName,
        template,
        subject: message.subject,
        outcome,
      });
    }

    if (wantsSms && smsTarget) {
      const body = shipmentSms(shipment, smsTarget);
      const result = await this.sms.send(smsTarget.phone, body);
      report.sms = {
        channel: 'sms',
        status: result.status,
        provider: result.provider,
        error: result.error,
      };
      await this.mailer.record({
        shipmentId: shipment.id,
        trackingNumber: shipment.trackingNumber,
        channel: 'sms',
        recipient: smsTarget.phone,
        recipientName: smsTarget.fullName,
        template,
        body,
        outcome: report.sms,
      });
    }

    if (!report.email && !report.sms) {
      this.logger.log(
        `Aucune notification envoyée pour ${shipment.trackingNumber} ` +
          `(e-mail ${recipient.email ? 'présent' : 'absent'}, SMS ${(await this.smsEnabled()) ? 'activé' : 'désactivé'}).`,
      );
    }

    return report;
  }

  /** Profil d'un client destinataire (nom, e-mail, téléphone). */
  async recipientOf(customerId: string): Promise<ClientContact | null> {
    if (!this.firestore.ready) return null;

    const customer = await readOne<{
      fullName: string;
      email: string | null;
      phone: string;
    }>(this.firestore.client, COLLECTIONS.customers, customerId);

    if (!customer) return null;
    return {
      fullName: customer.fullName,
      email: customer.email,
      phone: customer.phone,
    };
  }

  /**
   * Destinataire d'un colis : la copie stockée sur l'expédition d'abord (elle
   * suit les mises à jour de la fiche client), la fiche ensuite.
   */
  private async recipientForShipment(
    shipment: Record<string, any>,
  ): Promise<ClientContact | null> {
    const copy = shipment.recipient as
      | { fullName?: string; email?: string | null; phone?: string }
      | undefined;

    if (copy?.phone) {
      return {
        fullName: copy.fullName ?? 'Client',
        email: copy.email ?? null,
        phone: copy.phone,
      };
    }

    return this.recipientOf(shipment.recipientId);
  }

  /** Historique des notifications d'une expédition (le plus récent d'abord). */
  async history(shipmentId: string) {
    if (!this.firestore.ready) return [];

    const snapshot = await this.firestore.client
      .collection(COLLECTIONS.notifications)
      .where('shipmentId', '==', shipmentId)
      .get();

    // `toPlain` convertit les `Timestamp` Firestore en `Date` : sans cela,
    // l'interface affichait « Invalid Date » sous le compteur de messages.
    return toPlain<Record<string, unknown>[]>(snapshot.docs.map((doc) => doc.data()))
      .sort(
        (a, b) =>
          new Date(b.createdAt as Date).getTime() -
          new Date(a.createdAt as Date).getTime(),
      );
  }

  /**
   * Événement du fournisseur d'e-mail (webhook Resend).
   *
   * Resend ne renvoie que son propre identifiant de message (`id`, de la forme
   * `re_…`) et l'adresse : on retrouve la trace dans `notifications` par
   * `providerMessageId`. Résultat :
   *  - `delivered` → la notification passe de `sent` à `delivered` ;
   *  - `bounced` / `complained` → `failed`, avec la raison lisible ;
   *  - `opened` / `clicked` → compteurs d'ouverture, jamais un statut d'échec
   *    rétrogradé.
   *
   * Un événement non reconnu (message envoyé hors application, ou trace
   * purgée) est accepté sans effet : le fournisseur ne doit pas réessayer en
   * boucle. Rien n'est deviné : sans `providerMessageId`, aucune écriture.
   */
  async applyProviderEvent(
    headers: { id?: string; timestamp?: string; signature?: string },
    rawBody: Buffer | undefined,
    body: Record<string, any>,
  ): Promise<{ received: true; kind: string; matched: number }> {
    verifySvixSignature(headers, rawBody);

    const kind = String(body?.type ?? '');
    const data = body?.data ?? {};
    const providerMessageId: string | null = data?.email_id ?? data?.id ?? null;

    if (!providerMessageId || !this.firestore.ready) {
      return { received: true, kind, matched: 0 };
    }

    const snapshot = await this.firestore.client
      .collection(COLLECTIONS.notifications)
      .where('providerMessageId', '==', providerMessageId)
      .get();

    if (snapshot.empty) {
      this.logger.log(
        `Webhook e-mail ${kind} : aucun envoi tracé pour ${providerMessageId}.`,
      );
      return { received: true, kind, matched: 0 };
    }

    const status: Record<string, string> = {
      'email.sent': 'sent',
      'email.delivered': 'delivered',
      'email.delivery_delayed': 'sent',
      'email.opened': 'delivered',
      'email.clicked': 'delivered',
      'email.bounced': 'failed',
      'email.complained': 'failed',
    };
    const next = status[kind];
    const reason: string | null =
      kind === 'email.bounced'
        ? 'Adresse inexistante ou boîte pleine (rebond du fournisseur).'
        : kind === 'email.complained'
          ? 'Le destinataire a signalé le message comme indésirable.'
          : null;

    await Promise.all(
      snapshot.docs.map(async (doc) => {
        const current = doc.data() as Record<string, any>;
        const patch: Record<string, unknown> = { lastEventAt: new Date() };
        if (next) patch.providerStatus = next;
        // Un échec prime sur un succès : un rebond ne doit pas être masqué par
        // un « ouvert » arrivé plus tard.
        if (next === 'failed') patch.status = 'failed';
        if (next === 'delivered' && current.status !== 'failed') {
          patch.status = 'delivered';
        }
        if (reason) patch.error = reason;
        if (kind === 'email.opened') patch.openedAt = new Date();

        try {
          await doc.ref.set(patch, { merge: true });
        } catch (error) {
          this.logger.warn(
            `Webhook e-mail non enregistré : ${
              error instanceof Error ? error.message : String(error)
            }`,
          );
        }
      }),
    );

    return { received: true, kind, matched: snapshot.size };
  }

  /**
   * Renvoi manuel d'une notification depuis l'administration.
   *
   * `channel` : `email` (exige une adresse au dossier), `sms`, ou `both`.
   */
  async resend(
    shipmentId: string,
    channel: 'email' | 'sms' | 'both',
  ): Promise<NotificationReport> {
    const shipment = await this.shipmentFor(shipmentId);
    const recipient = await this.recipientForShipment(
      await this.rawShipment(shipmentId),
    );

    if (!recipient) {
      throw new NotFoundException('Client destinataire introuvable.');
    }
    if (channel !== 'sms' && !recipient.email) {
      throw new NotFoundException(
        'Ce client n’a pas d’adresse e-mail : renseignez-la dans sa fiche.',
      );
    }

    return this.dispatch(shipment, recipient, 'shipment_created_manual', channel);
  }

  /** Met à jour le drapeau « client prévenu » de l'expédition. */
  async markNotified(shipmentId: string, report: NotificationReport): Promise<void> {
    if (!this.firestore.ready) return;

    const sent = [report.email, report.sms].filter(
      (outcome) => outcome && outcome.status !== 'failed',
    ).length;

    if (sent === 0) return;

    try {
      await patchOne(this.firestore.client, COLLECTIONS.shipments, shipmentId, {
        clientNotifiedAt: new Date(),
      });
    } catch {
      // Confort d'affichage : jamais bloquant.
    }
  }

  private async rawShipment(shipmentId: string): Promise<Record<string, any>> {
    const doc = await readOne<Record<string, any>>(
      this.firestore.client,
      COLLECTIONS.shipments,
      shipmentId,
    );
    if (!doc) throw new NotFoundException(`Expédition ${shipmentId} introuvable`);
    return doc;
  }

  private async shipmentFor(shipmentId: string): Promise<ShipmentForMessage & { recipientId: string }> {
    const doc = await this.rawShipment(shipmentId);

    const customerName = async (id: string) =>
      (await readOne<{ fullName: string }>(this.firestore.client, COLLECTIONS.customers, id))
        ?.fullName ?? '—';

    return {
      id: doc.id,
      recipientId: doc.recipientId,
      trackingNumber: doc.trackingNumber,
      status: doc.status,
      priority: doc.priority,
      description: doc.description,
      price: doc.price,
      currency: doc.currency,
      paymentStatus: doc.paymentStatus,
      quantity: doc.quantity,
      expectedAt: doc.expectedAt ? new Date(doc.expectedAt) : null,
      createdAt: new Date(doc.createdAt),
      originCity: doc.originCity,
      destinationCity: doc.destinationCity,
      recipientName: await customerName(doc.recipientId),
      recipientPhone: '',
      senderName: await customerName(doc.senderId),
    };
  }
}

/**
 * Image QR intégrée au corps de l'e-mail (`cid:qr`).
 *
 * Gmail et Outlook bloquent les images distantes mais affichent une image
 * jointe : c'est le seul moyen fiable de faire scanner le colis depuis le
 * téléphone. Un échec d'encodage ne doit jamais empêcher l'envoi.
 */
function qrAttachment(trackingNumber: string): MailAttachment | null {
  try {
    const link = publicTrackingUrl(trackingNumber);
    return {
      filename: `qr-${trackingNumber}.png`,
      content: encodeQrPng(link),
      contentType: 'image/png',
      cid: 'qr',
    };
  } catch {
    return null;
  }
}

/**
 * Vérifie la signature Svix utilisée par Resend pour ses webhooks.
 *
 * Format de l'en-tête : `v1,<base64(hmac-sha256(secret, "id.timestamp.body"))>`,
 * les versions étant séparées par des espaces. Le secret est fourni par Resend
 * (`whsec_…`) ; sa partie annoncée en base64 est le corps de la clé HMAC.
 *
 * Sans `RESEND_WEBHOOK_SECRET` : toléré hors production (tests, démonstration),
 * refusé en production — mieux vaut ne pas recevoir d'accusé que d'accepter un
 * faux « distribué ».
 */
export function verifySvixSignature(
  headers: { id?: string; timestamp?: string; signature?: string },
  rawBody: Buffer | undefined,
): void {
  const secret = process.env.RESEND_WEBHOOK_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV === 'production') {
      throw new ForbiddenException(
        'RESEND_WEBHOOK_SECRET n’est pas configuré : webhook refusé.',
      );
    }
    return;
  }

  if (!headers.id || !headers.timestamp || !headers.signature) {
    throw new ForbiddenException('Signature Resend manquante.');
  }
  if (!rawBody) {
    throw new ForbiddenException(
      'Corps brut indisponible : signature non vérifiable.',
    );
  }

  // Anti-rejeu : un événement de plus de cinq minutes est refusé.
  const age = Math.abs(Date.now() / 1000 - Number(headers.timestamp));
  if (!Number.isFinite(age) || age > 300) {
    throw new ForbiddenException('Horodatage du webhook trop ancien.');
  }

  const key = Buffer.from(
    secret.startsWith('whsec_') ? secret.slice('whsec_'.length) : secret,
    'base64',
  );
  const expected = createHmac('sha256', key)
    .update(`${headers.id}.${headers.timestamp}.`)
    .update(rawBody)
    .digest('base64');

  const candidates = headers.signature
    .split(' ')
    .map((part) => part.trim())
    .filter((part) => part.startsWith('v1,'))
    .map((part) => part.slice('v1,'.length));

  const expectedBuffer = Buffer.from(expected, 'utf8');
  const ok = candidates.some((candidate) => {
    const received = Buffer.from(candidate, 'utf8');
    return (
      received.length === expectedBuffer.length &&
      timingSafeEqual(received, expectedBuffer)
    );
  });

  if (!ok) throw new ForbiddenException('Signature Resend invalide.');
}
