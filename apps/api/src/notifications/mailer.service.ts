import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  type OnModuleInit,
} from '@nestjs/common';
import { documentStore } from '../common/document-store.js';
import { FirestoreService } from '../firebase/firestore.service.js';
import { COLLECTIONS, toPlain } from '../firebase/firestore.helpers.js';
import { newId } from '../firebase/firestore.utils.js';
import { IntegrationsService, type MailConfig } from '../site/integrations.service.js';
import { composeMail, escapeHtml, withContact } from './mail-layout.js';
import { emailAddress, sendWith, type MailFailureReason } from './mail-transports.js';
import { brandName } from '../common/brand.js';

export { emailAddress, type MailFailureReason } from './mail-transports.js';

export type MailAttachment = {
  filename: string;
  content: Buffer;
  contentType: string;
  /**
   * Identifiant d'image intégrée (`cid`), référencé dans le HTML par
   * `src="cid:qr"`. Gmail et Outlook n'affichent une image que si elle est
   * réellement jointe au message : les images distantes sont bloquées.
   */
  cid?: string;
};

/** Rubrique du journal : ce que la direction filtre à l'écran. */
export type MailCategory =
  | 'account'
  | 'order'
  | 'shop'
  | 'payout'
  | 'shipment'
  | 'support'
  | 'quote'
  | 'newsletter'
  | 'team'
  | 'test';

export type MailMessage = {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** Pièces jointes (ex. le reçu PDF). */
  attachments?: MailAttachment[];
  /** Où arrive la réponse ; par défaut l'adresse de contact des Réglages. */
  replyTo?: string;
  headers?: Record<string, string>;
  category?: MailCategory;
  /**
   * `false` : l'appelant relance lui-même (file des colis), ou le message n'a
   * plus de sens plus tard (code valable 15 minutes, mot de passe initial).
   * Son contenu n'est alors jamais écrit en base.
   */
  retry?: boolean;
};

export type DeliveryOutcome = {
  channel: 'email' | 'sms';
  status: 'sent' | 'skipped' | 'failed';
  provider: string;
  /** Erreur lisible quand `status === 'failed'`. */
  error?: string;
  /** Cause normalisée : l'interface traduit, elle n'affiche pas le JSON brut. */
  reason?: MailFailureReason;
  /** Adresse qui a réellement reçu le message (utile après un repli). */
  to?: string;
  /** Identifiant du message chez le fournisseur (`re_…` chez Resend). */
  id?: string;
};

/**
 * `SENDING` est un bail : si le serveur s'arrête en plein envoi, le message
 * redevient à envoyer à `nextAttemptAt`. `REDIRECTED` : parti vers le titulaire
 * du compte Resend, donc jamais reçu par le client.
 */
export type MailStatus = 'SENDING' | 'WAITING' | 'SENT' | 'DELIVERED' | 'REDIRECTED' | 'FAILED';

export type MailRecord = {
  id: string;
  to: string;
  subject: string;
  category: MailCategory;
  status: MailStatus;
  provider: string | null;
  providerMessageId: string | null;
  error: string | null;
  reason: MailFailureReason | null;
  attempts: number;
  nextAttemptAt: Date | null;
  /** Message complet, gardé seulement tant qu'il reste à envoyer. */
  payload: string | null;
  createdAt: Date;
  updatedAt: Date;
  sentAt: Date | null;
};

const MINUTE = 60_000;
/** Attente avant chaque nouvel essai ; après le dernier, l'échec est définitif. */
const RETRY_DELAYS = [5, 15, 60, 240, 720].map((minutes) => minutes * MINUTE);
const LEASE = 10 * MINUTE;
/** Au-delà, « votre commande est prête » n'est plus une nouvelle. */
const MAX_AGE = 48 * 60 * MINUTE;
const KEEP = 90 * 24 * 60 * MINUTE;
/** Un document Firestore est limité à 1 Mo. */
const MAX_PAYLOAD = 900_000;

/**
 * E-mails de la plateforme.
 *
 * Tout message passe par ici : il est inscrit au journal, remis au premier
 * fournisseur qui l'accepte, et repris plus tard si tous refusent. La
 * configuration vient des Réglages, puis des variables d'environnement
 * (`IntegrationsService.mailConfig`). Sans fournisseur, les messages attendent.
 */
@Injectable()
export class MailerService implements OnModuleInit {
  private readonly logger = new Logger('MailerService');
  private readonly integrations: IntegrationsService;
  private flushing = false;
  private purgedAt = 0;

  constructor(
    private readonly firestore: FirestoreService,
    @Optional() integrations?: IntegrationsService,
  ) {
    this.integrations = integrations ?? new IntegrationsService(firestore);
  }

  onModuleInit(): void {
    if (process.env.BACKGROUND_TASKS === 'off' || process.env.NODE_ENV !== 'production') return;
    const run = () =>
      void this.flush().catch((error) => this.logger.warn(`Relance des e-mails : ${error}`));
    setTimeout(run, MINUTE).unref();
    setInterval(run, 5 * MINUTE).unref();
  }

  /** Envoie un e-mail et renvoie le résultat (jamais d'exception). */
  async send(message: MailMessage): Promise<DeliveryOutcome> {
    const target = { ...message, to: message.to.trim() };
    const id = await this.open(target);
    const outcome = await this.deliver(target);
    if (id) await this.close(id, 1, outcome, target.retry !== false);
    return outcome;
  }

  /** Alerte à l'équipe ; `null` quand aucune adresse n'est renseignée. */
  async sendToTeam(message: Omit<MailMessage, 'to'>): Promise<DeliveryOutcome | null> {
    const { teamTo } = await this.integrations.mailConfig();
    return teamTo ? this.send({ category: 'team', ...message, to: teamTo }) : null;
  }

  // ------------------------------------------------------------- envoi

  private async deliver(message: MailMessage): Promise<DeliveryOutcome> {
    if (!isPlausibleAddress(message.to)) {
      return {
        channel: 'email',
        status: 'failed',
        provider: 'aucun',
        reason: 'invalid_recipient',
        error: `« ${message.to} » n’est pas une adresse e-mail valide.`,
      };
    }
    const config = await this.integrations.mailConfig();
    if (config.transports.length === 0) {
      this.logger.log(`[mail:dry-run] ${message.subject} (aucun fournisseur configuré)`);
      return {
        channel: 'email',
        status: 'skipped',
        provider: 'aucun',
        reason: 'missing_transport',
        error: 'Aucun fournisseur d’e-mails n’est branché.',
      };
    }

    const ready = finish(message, config);
    let last: DeliveryOutcome | null = null;
    for (const transport of config.transports) {
      const result = await sendWith(transport, ready);
      if (result.ok) {
        return {
          channel: 'email',
          status: 'sent',
          provider: transport.kind,
          to: ready.to,
          id: result.id,
        };
      }
      this.logger.warn(`${transport.kind} a refusé « ${ready.subject} » : ${result.error}`);
      last = {
        channel: 'email',
        status: 'failed',
        provider: transport.kind,
        error: result.error,
        reason: result.reason,
      };
      // Adresse inexistante : aucun autre fournisseur ne fera mieux.
      if (result.reason === 'invalid_recipient') return last;
    }
    return (last?.reason === 'sandbox_recipient' && (await this.redirect(ready, config))) || last!;
  }

  /**
   * Repli « bac à sable » de Resend.
   *
   * Sans domaine vérifié, Resend n'accepte que l'adresse du titulaire. Le
   * message lui est remis avec un bandeau explicite : l'équipe voit le contenu,
   * sait que le client ne l'a pas reçu, et sait quoi valider.
   */
  private async redirect(
    message: MailMessage,
    config: MailConfig,
  ): Promise<DeliveryOutcome | null> {
    const transport = config.transports.find((item) => item.kind === 'resend');
    const account = transport?.kind === 'resend' ? transport.account : null;
    if (!transport || !account || account.toLowerCase() === message.to.toLowerCase()) return null;
    const result = await sendWith(transport, {
      ...message,
      to: account,
      html: message.html.replace(/<body[^>]*>/, (body) => body + sandboxNotice(message.to)),
      text:
        `[Message destiné à ${message.to} — non délivré par Resend tant que ` +
        `le domaine d'envoi n'est pas vérifié]\n\n${message.text}`,
    });
    if (!result.ok) return null;
    return {
      channel: 'email',
      status: 'sent',
      provider: 'resend',
      to: account,
      id: result.id,
      reason: 'sandbox_recipient',
      error: `Resend n'autorise que l'adresse du compte (${account}) tant que le domaine d'envoi n'est pas vérifié : le message lui a été adressé, le client ne l'a pas reçu.`,
    };
  }

  /**
   * E-mail de vérification, déclenché depuis « Réglages ».
   *
   * Un « envoyé » ne prouve rien : seul le retour du fournisseur dit si
   * l'expéditeur est vérifié et la clé valide. On renvoie donc son diagnostic.
   */
  async sendTest(to: string): Promise<{
    sent: boolean;
    provider: string;
    from: string;
    sandbox: boolean;
    /** Adresse réellement servie (différente en bac à sable). */
    deliveredTo: string;
    reason?: MailFailureReason;
    error?: string;
    id?: string;
  }> {
    const from = (await this.integrations.mailConfig()).transports[0]?.from ?? '';
    const outcome = await this.send({
      to,
      category: 'test',
      retry: false,
      ...composeMail({
        subject: `Test d’envoi — ${brandName()}`,
        title: 'Les e-mails fonctionnent',
        paragraphs: [
          'Ce message confirme que les notifications de la plateforme peuvent partir : commandes, colis, comptes et boutiques.',
        ],
      }),
    });
    return {
      sent: outcome.status === 'sent',
      provider: outcome.provider,
      from,
      sandbox: emailAddress(from).endsWith('@resend.dev'),
      deliveredTo: outcome.to ?? to,
      reason: outcome.reason,
      error: outcome.error,
      id: outcome.id,
    };
  }

  // ----------------------------------------------------------- journal

  private get mails() {
    return documentStore<MailRecord>(COLLECTIONS.mails, true, () => this.firestore.client);
  }

  /** Inscrit le message **avant** l'envoi : un arrêt du serveur ne le perd pas. */
  private async open(message: MailMessage): Promise<string | null> {
    if (!this.firestore.ready) return null;
    const now = new Date();
    const id = newId();
    const record: Omit<MailRecord, 'id'> = {
      to: message.to,
      subject: message.subject,
      category: message.category ?? 'account',
      status: 'SENDING',
      provider: null,
      providerMessageId: null,
      error: null,
      reason: null,
      attempts: 0,
      nextAttemptAt: new Date(now.getTime() + LEASE),
      payload: message.retry === false ? null : pack(message),
      createdAt: now,
      updatedAt: now,
      sentAt: null,
    };
    try {
      await this.mails.put(id, record);
      return id;
    } catch (error) {
      this.logger.warn(`Journal des e-mails indisponible : ${error}`);
      return null;
    }
  }

  private async close(
    id: string,
    attempts: number,
    outcome: DeliveryOutcome,
    retry: boolean,
  ): Promise<void> {
    const now = new Date();
    const sent = outcome.status === 'sent';
    // Sans fournisseur, rien n'a été tenté : l'attente ne compte pas comme un essai.
    const idle = outcome.reason === 'missing_transport';
    const delay = idle ? 0 : RETRY_DELAYS[attempts - 1];
    const waits = !sent && retry && delay !== undefined && outcome.reason !== 'invalid_recipient';
    const patch: Partial<MailRecord> = {
      status: sent
        ? outcome.reason === 'sandbox_recipient'
          ? 'REDIRECTED'
          : 'SENT'
        : waits
          ? 'WAITING'
          : 'FAILED',
      provider: outcome.provider === 'aucun' ? null : outcome.provider,
      providerMessageId: outcome.id ?? null,
      error: outcome.error ?? null,
      reason: outcome.reason ?? null,
      attempts: idle ? attempts - 1 : attempts,
      nextAttemptAt: waits ? new Date(now.getTime() + delay) : null,
      updatedAt: now,
      ...(sent ? { sentAt: now, payload: null } : {}),
    };
    await this.mails
      .put(id, patch)
      .catch((error: unknown) => this.logger.warn(`Journal des e-mails non mis à jour : ${error}`));
  }

  /** Reprend les messages en attente dont l'heure est venue. */
  async flush(options: { force?: boolean } = {}): Promise<{ sent: number; waiting: number }> {
    if (this.flushing || !this.firestore.ready) return { sent: 0, waiting: 0 };
    this.flushing = true;
    try {
      const now = Date.now();
      await this.purge(now);
      const open = (await Promise.all([this.byStatus('WAITING'), this.byStatus('SENDING')])).flat();
      const { transports } = await this.integrations.mailConfig();
      let sent = 0;
      let waiting = 0;
      for (const row of open.sort((a, b) => +a.createdAt - +b.createdAt).slice(0, 40)) {
        const due = +(row.nextAttemptAt ?? 0) <= now;
        if (row.status === 'SENDING' && !due) continue;
        if (now - +row.createdAt > MAX_AGE || !row.payload) {
          await this.mails.put(row.id, {
            status: 'FAILED',
            error: row.error ?? 'Envoi interrompu.',
            nextAttemptAt: null,
            updatedAt: new Date(),
          });
          continue;
        }
        if (transports.length > 0 && (due || options.force) && (await this.attempt(row))) sent += 1;
        else waiting += 1;
      }
      return { sent, waiting };
    } finally {
      this.flushing = false;
    }
  }

  /** Renvoi demandé depuis l'écran, même après un échec définitif. */
  async resend(id: string): Promise<{ status: MailStatus; error: string | null }> {
    const row = this.firestore.ready ? await this.mails.get(id) : null;
    if (!row) throw new NotFoundException('E-mail introuvable.');
    if (!row.payload) {
      throw new ConflictException(
        'Ce message ne se renvoie pas d’ici : il est déjà parti, ou il contenait un code à usage unique.',
      );
    }
    await this.attempt(row);
    const after = await this.mails.get(id);
    return { status: after?.status ?? row.status, error: after?.error ?? null };
  }

  /** Un nouvel essai, réservé d'abord : deux relances simultanées n'envoient qu'une fois. */
  private async attempt(row: MailRecord): Promise<boolean> {
    const claimed = await this.mails.transact([row.id], (docs) => {
      const current = docs.get(row.id);
      const free = current?.status === row.status && current.attempts === row.attempts &&
        +(current.nextAttemptAt ?? 0) === +(row.nextAttemptAt ?? 0);
      return {
        writes: new Map<string, Record<string, unknown>>(
          free
            ? [[row.id, { status: 'SENDING', nextAttemptAt: new Date(Date.now() + LEASE) }]]
            : [],
        ),
        result: free,
      };
    });
    if (!claimed) return false;
    const outcome = await this.deliver(unpack(row.payload!));
    await this.close(row.id, row.attempts + 1, outcome, true);
    return outcome.status === 'sent';
  }

  private async byStatus(status: MailStatus): Promise<MailRecord[]> {
    const snapshot = await this.firestore.client
      .collection(COLLECTIONS.mails)
      .where('status', '==', status)
      .get();
    return snapshot.docs.map((doc) => toPlain<MailRecord>({ id: doc.id, ...doc.data() }));
  }

  private async purge(now: number): Promise<void> {
    if (now - this.purgedAt < 12 * 60 * MINUTE) return;
    this.purgedAt = now;
    const old = await this.firestore.client
      .collection(COLLECTIONS.mails)
      .where('createdAt', '<', new Date(now - KEEP))
      .limit(300)
      .get();
    await Promise.all(old.docs.map((doc) => doc.ref.delete()));
  }

  /** Les derniers messages, sans leur contenu. */
  async journal(limit = 300) {
    if (!this.firestore.ready) return [];
    const snapshot = await this.firestore.client
      .collection(COLLECTIONS.mails)
      .orderBy('createdAt', 'desc')
      .limit(limit)
      .get();
    return snapshot.docs.map((doc) => {
      const { payload, ...row } = toPlain<MailRecord>({ id: doc.id, ...doc.data() });
      return { ...row, canResend: Boolean(payload) && row.status !== 'SENDING' };
    });
  }

  /** Accusé du fournisseur : distribué, ou rejeté par la boîte du destinataire. */
  async applyDelivery(
    providerMessageId: string,
    status: 'delivered' | 'failed',
    error: string | null,
  ): Promise<number> {
    if (!this.firestore.ready) return 0;
    const snapshot = await this.firestore.client
      .collection(COLLECTIONS.mails)
      .where('providerMessageId', '==', providerMessageId)
      .get();
    const rows = snapshot.docs.map((doc) => ({ id: doc.id, status: doc.data().status }));
    for (const row of rows) {
      // Un rejet ne doit pas être masqué par un « ouvert » arrivé plus tard.
      if (status === 'delivered' && row.status !== 'SENT') continue;
      await this.mails.put(row.id, {
        status: status === 'failed' ? 'FAILED' : 'DELIVERED',
        error,
        updatedAt: new Date(),
      });
    }
    return rows.length;
  }

  /**
   * Trace une notification de colis dans Firestore (`notifications`).
   *
   * Une erreur d'écriture ne doit jamais faire échouer la requête métier.
   */
  async record(entry: {
    shipmentId: string;
    trackingNumber: string;
    channel: DeliveryOutcome['channel'];
    recipient: string;
    recipientName?: string | null;
    template: string;
    outcome: DeliveryOutcome;
    subject?: string;
    body?: string;
  }): Promise<void> {
    if (!this.firestore.ready) return;

    try {
      const id = newId();
      await this.firestore.client
        .collection(COLLECTIONS.notifications)
        .doc(id)
        .set({
          id,
          shipmentId: entry.shipmentId,
          trackingNumber: entry.trackingNumber,
          channel: entry.channel,
          recipient: entry.recipient,
          recipientName: entry.recipientName ?? null,
          template: entry.template,
          subject: entry.subject ?? null,
          body: entry.body ?? null,
          status: entry.outcome.status,
          provider: entry.outcome.provider,
          // Identifiant du message chez le fournisseur (`re_…` chez Resend) :
          // c'est la seule clé qui rattache ensuite un accusé de distribution
          // ou un rebond à cet envoi.
          providerMessageId: entry.outcome.id ?? null,
          error: entry.outcome.error ?? null,
          createdAt: new Date(),
        });
    } catch (error) {
      this.logger.warn(
        `Trace de notification non enregistrée : ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }
}

/** Coordonnées des Réglages en pied de message, et adresse de réponse. */
function finish(message: MailMessage, config: MailConfig): MailMessage {
  return {
    ...message,
    ...withContact(message, config.contact),
    replyTo: message.replyTo ?? config.replyTo ?? undefined,
  };
}

function pack(message: MailMessage): string | null {
  const packed = JSON.stringify({
    ...message,
    attachments: message.attachments?.map((file) => ({
      ...file,
      content: file.content.toString('base64'),
    })),
  });
  // Pièce jointe trop lourde pour la base : ce message n'aura pas de relance.
  return packed.length > MAX_PAYLOAD ? null : packed;
}

function unpack(payload: string): MailMessage {
  const message = JSON.parse(payload) as Omit<MailMessage, 'attachments'> & {
    attachments?: (Omit<MailAttachment, 'content'> & { content: string })[];
  };
  return {
    ...message,
    attachments: message.attachments?.map((file) => ({
      ...file,
      content: Buffer.from(file.content, 'base64'),
    })),
  };
}

/** Bandeau ajouté quand le message est redirigé vers le compte Resend. */
function sandboxNotice(intendedFor: string): string {
  return (
    '<div style="border:1px solid #f59e0b;background:#fffbeb;color:#78350f;' +
    'padding:12px;border-radius:8px;font:14px/1.5 Arial,sans-serif;margin-bottom:16px">' +
    `<strong>Message de test — destinataire réel : ${escapeHtml(intendedFor)}</strong><br>` +
    'Le domaine d’envoi n’est pas encore vérifié dans Resend : ' +
    'ce message a été adressé à votre propre compte au lieu du client.</div>'
  );
}

/** Vérifie grossièrement une adresse avant de solliciter le fournisseur. */
export function isPlausibleAddress(value: string | null | undefined): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  if (/[\s,;<>"]/.test(trimmed)) return false;
  return /^[^@]+@[^@.][^@]*\.[^@.]{2,}$/.test(trimmed);
}
