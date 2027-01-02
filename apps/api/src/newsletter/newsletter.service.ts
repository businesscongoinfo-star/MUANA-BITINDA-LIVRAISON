import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { brandName } from '../common/brand.js';
import { documentStore } from '../common/document-store.js';
import { FirestoreService } from '../firebase/firestore.service.js';
import { COLLECTIONS, toPlain } from '../firebase/firestore.helpers.js';
import {
  newId,
  patchOne,
  readAll,
  readOne,
} from '../firebase/firestore.utils.js';
import { composeMail, type Mail } from '../notifications/mail-layout.js';
import { MailerService } from '../notifications/mailer.service.js';
import { isDemoMode } from '../common/demo-data.js';
import { demoDb } from '../common/demo-store.js';
import { AUDIENCES, type Audience, type NewsletterDto } from './newsletter.dto.js';
import { publicSiteUrl } from '../common/public-site.js';

/**
 * Newsletter client.
 *
 * L'agent choisit un segment (tous les clients joignables, ou un sous-ensemble
 * précis), écrit un message et l'envoie. Trois règles :
 *  1. on n'écrit **jamais** deux fois à la même adresse (dédoublonnage) ;
 *  2. un client sans e-mail n'est pas inventé : il est simplement écarté ;
 *  3. chaque message porte un lien de désinscription, et une désinscription
 *     est définitive.
 *
 * L'envoi se fait un message par destinataire : un fournisseur qui limite le
 * débit ne fait pas perdre toute la campagne, et le résultat est chiffré.
 */

type Recipient = { id: string; fullName: string; email: string };

/** Visiteur inscrit depuis le site ; il ne reçoit rien avant d'avoir confirmé. */
type Subscriber = {
  id: string;
  email: string;
  token: string;
  confirmedAt: Date | string | null;
  newsletterOptOut?: boolean;
  createdAt: Date | string;
  /** Dernier e-mail de confirmation : pas plus d'un par heure et par adresse. */
  sentAt?: Date | string;
};

type ShopContact = {
  id: string;
  name: string;
  email?: string | null;
  ownerEmail?: string | null;
  status?: string;
  newsletterOptOut?: boolean;
};

/** Campagne telle que l'écran d'administration la relit. */
export type Campaign = {
  id: string;
  subject: string;
  body: string;
  audience: number;
  sent: number;
  failed: number;
  status: 'sending' | 'done';
  announce: boolean;
  createdAt: string | null;
};

/** L'identifiant dit de quelle liste vient l'adresse : la désinscription y retourne. */
const SHOP_PREFIX = 'shop:';
const SUBSCRIBER_PREFIX = 'sub:';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

@Injectable()
export class NewsletterService {
  private readonly logger = new Logger('NewsletterService');
  /**
   * File d'envoi en tâche de fond : le temps de réponse du serveur ne limite
   * plus la campagne, et la trace est écrite **avant** le premier message.
   */
  private deliveries: Promise<void> = Promise.resolve();

  constructor(
    private readonly firestore: FirestoreService,
    private readonly mailer: MailerService,
  ) {}

  /** Attends la fin des envois en cours (tests, arrêt propre). */
  async drain(): Promise<void> {
    await this.deliveries;
  }

  private get shops() {
    return documentStore<ShopContact>(
      COLLECTIONS.shopVendors,
      Boolean(this.firestore.ready),
      () => this.firestore.client,
    );
  }

  private get subscribers() {
    return documentStore<Subscriber>(
      COLLECTIONS.newsletterSubscribers,
      Boolean(this.firestore.ready),
      () => this.firestore.client,
    );
  }

  private async group(audience: Audience): Promise<Recipient[]> {
    if (audience === 'shops') {
      return (await this.shops.list())
        .filter((shop) => shop.status === 'ACTIVE' && !shop.newsletterOptOut)
        .map((shop) => ({
          id: `${SHOP_PREFIX}${shop.id}`,
          fullName: shop.name,
          email: shop.ownerEmail ?? shop.email ?? '',
        }));
    }
    if (audience === 'subscribers') {
      return (await this.subscribers.list())
        .filter((item) => item.confirmedAt && !item.newsletterOptOut)
        .map((item) => ({
          id: `${SUBSCRIBER_PREFIX}${item.id}`,
          fullName: item.email,
          email: item.email,
        }));
    }
    const rows: {
      id: string;
      fullName: string;
      email: string | null;
      isActive?: boolean;
      newsletterOptOut?: boolean;
    }[] = isDemoMode()
      ? demoDb().customers
      : await readAll(this.firestore.client, COLLECTIONS.customers);
    return rows
      .filter((row) => row.isActive !== false && !row.newsletterOptOut)
      .map((row) => ({ id: row.id, fullName: row.fullName, email: row.email ?? '' }));
  }

  /**
   * Cible joignable : adresse valide, compte actif, non désinscrit, et une
   * seule fois par adresse même si la personne est dans plusieurs listes.
   */
  private async recipients(
    ids?: string[],
    audiences: Audience[] = ['customers'],
  ): Promise<Recipient[]> {
    const wanted = new Set((ids ?? []).filter(Boolean));
    const groups = await Promise.all(audiences.map((audience) => this.group(audience)));
    const seen = new Set<string>();
    const out: Recipient[] = [];
    for (const row of groups.flat()) {
      if (wanted.size > 0 && !wanted.has(row.id)) continue;
      const email = row.email.trim().toLowerCase();
      if (!EMAIL.test(email) || seen.has(email)) continue;
      seen.add(email);
      out.push({ ...row, email });
    }
    return out;
  }

  /** Aperçu : combien de destinataires, et lesquels (sans rien envoyer). */
  async audience(ids?: string[], audiences?: Audience[]) {
    const recipients = await this.recipients(ids, audiences);
    const sizes = await Promise.all(
      AUDIENCES.map(async (item) => [item, (await this.recipients(undefined, [item])).length]),
    );
    return {
      groups: Object.fromEntries(sizes) as Record<Audience, number>,
      total: recipients.length,
      recipients: recipients.slice(0, 50).map((recipient) => ({
        id: recipient.id,
        fullName: recipient.fullName,
        email: recipient.email,
      })),
      truncated: recipients.length > 50,
    };
  }

  /** Simulation : le HTML réellement envoyé, pour relecture avant envoi. */
  async preview(dto: NewsletterDto) {
    const campaignId = 'apercu';
    const recipients = await this.recipients(dto.recipientIds, dto.audiences);
    const first = recipients[0];
    return {
      audience: recipients.length,
      ...this.mail(dto, first?.id ?? 'apercu', campaignId),
    };
  }

  /** Le message réel, envoyé à une seule adresse pour relecture dans sa boîte. */
  async sendTest(dto: NewsletterDto, to: string) {
    const mail = this.mail(dto, 'apercu', 'essai');
    const outcome = await this.mailer.send({
      to,
      ...mail,
      subject: `[Essai] ${mail.subject}`,
      category: 'newsletter',
      retry: false,
    });
    return { sent: outcome.status === 'sent', reason: outcome.reason ?? null };
  }

  /** Envoi réel (ou simulation si `send` est faux). */
  async send(dto: NewsletterDto) {
    const recipients = await this.recipients(dto.recipientIds, dto.audiences);
    if (recipients.length === 0) {
      throw new BadRequestException(
        'Aucun destinataire joignable : les personnes visées n’ont pas d’adresse e-mail valide ou se sont désinscrites.',
      );
    }

    const campaignId = newId();
    if (!dto.send) {
      return {
        campaignId,
        sent: 0,
        failed: 0,
        skipped: recipients.length,
        simulated: true,
        audience: recipients.length,
      };
    }

    // Trace de la campagne écrite AVANT le premier message : un process qui
    // redémarre en plein envoi laisse quand même la trace de la campagne, et
    // l'annonce du site paraît dès la publication.
    const createdAt = new Date();
    await this.archive({
      id: campaignId,
      subject: dto.subject,
      body: dto.body,
      audience: recipients.length,
      sent: 0,
      failed: 0,
      status: 'sending',
      announce: dto.announce !== false,
      createdAt,
    });

    // Envoi en tâche de fond : le client de l'administration n'attend pas
    // N messages SMTP, et un destinataire en échec n'interrompt pas les autres.
    this.deliveries = this.deliveries
      .then(() => this.deliver(recipients, dto, campaignId, createdAt))
      .catch((error) => {
        this.logger.warn(
          `Campagne ${campaignId} interrompue : ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      });

    return {
      campaignId,
      audience: recipients.length,
      sent: 0,
      failed: 0,
      queued: true,
      simulated: false,
    };
  }

  /** Boucle d'envoi réelle, exécutée après la réponse à l'administration. */
  private async deliver(
    recipients: Recipient[],
    dto: NewsletterDto,
    campaignId: string,
    createdAt: Date,
  ): Promise<void> {
    let sent = 0;
    let failed = 0;
    const failures: { email: string; error: string }[] = [];

    for (const recipient of recipients) {
      try {
        const outcome = await this.mailer.send({
          to: recipient.email,
          ...this.mail(dto, recipient.id, campaignId),
          headers: { 'List-Unsubscribe': `<${unsubscribeUrl(recipient.id, campaignId)}>` },
          category: 'newsletter',
          // Le bilan de la campagne compte les échecs : pas d'envoi après coup.
          retry: false,
        });
        if (outcome.status === 'sent') {
          sent += 1;
        } else if (outcome.status === 'failed') {
          failed += 1;
          if (failures.length < 5) {
            failures.push({ email: recipient.email, error: outcome.error ?? '' });
          }
        }
      } catch (error) {
        // Un destinataire qui planterait la boucle coûterait toute la suite.
        failed += 1;
        if (failures.length < 5) {
          failures.push({
            email: recipient.email,
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }
    }

    // Compte rendu final : qui, quand, combien — indispensable pour répondre
    // à « avez-vous prévenu les clients ? » et pour ne pas renvoyer par erreur.
    await this.archive({
      id: campaignId,
      subject: dto.subject,
      body: dto.body,
      audience: recipients.length,
      sent,
      failed,
      status: 'done',
      failures,
      createdAt,
    });
  }

  /** Écrit (ou réécrit) la trace d'une campagne dans `meta`. */
  private async archive(doc: Record<string, unknown>): Promise<void> {
    if (!this.firestore.ready) return;
    try {
      await this.firestore.client
        .collection(COLLECTIONS.meta)
        .doc(`newsletter_${String(doc.id)}`)
        // Fusion : l'annonce retirée pendant l'envoi ne doit pas réapparaître.
        .set(toPlain(doc), { merge: true });
    } catch (error) {
      this.logger.warn(
        `Campagne ${String(doc.id)} non archivée : ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  /**
   * Dernière campagne publiée : l'annonce affichée sur le site aux
   * utilisateurs connectés. Publique et volontairement nue — aucun détail
   * d'envoi (effectifs, échecs) n'y figure.
   */
  async announcement(): Promise<{
    id: string;
    subject: string;
    body: string;
    createdAt: string | null;
  } | null> {
    if (!this.firestore.ready) return null;
    try {
      const rows = await readAll<{
        subject?: string;
        body?: string;
        sent?: number;
        announce?: boolean;
        createdAt?: unknown;
      }>(this.firestore.client, COLLECTIONS.meta);
      const campaigns = rows.filter(
        (row) =>
          row.announce !== false &&
          typeof row.subject === 'string' &&
          typeof row.body === 'string' &&
          typeof row.sent === 'number',
      );
      if (campaigns.length === 0) return null;
      const time = (row: { createdAt?: unknown }): number => {
        const value = row.createdAt;
        if (value instanceof Date) return value.getTime();
        const parsed = Date.parse(String(value ?? ''));
        return Number.isNaN(parsed) ? 0 : parsed;
      };
      campaigns.sort((a, b) => time(b) - time(a));
      const latest = campaigns[0];
      const created = latest.createdAt;
      return {
        id: latest.id ?? 'annonce',
        subject: latest.subject ?? '',
        body: latest.body ?? '',
        createdAt:
          created instanceof Date
            ? created.toISOString()
            : typeof created === 'string'
              ? created
              : null,
      };
    } catch (error) {
      this.logger.warn(
        `Annonce illisible : ${error instanceof Error ? error.message : String(error)}`,
      );
      return null;
    }
  }

  // ----------------------------------------------------------- campagnes

  /** Campagnes envoyées, la plus récente d'abord. */
  async campaigns(): Promise<Campaign[]> {
    if (!this.firestore.ready) return [];
    const rows = await readAll<Record<string, unknown> & { id: string }>(
      this.firestore.client,
      COLLECTIONS.meta,
    );
    return rows
      .filter((row) => typeof row.subject === 'string' && typeof row.audience === 'number')
      .map((row) => ({
        id: String(row.id).replace(/^newsletter_/, ''),
        subject: String(row.subject),
        body: String(row.body ?? ''),
        audience: Number(row.audience),
        sent: Number(row.sent ?? 0),
        failed: Number(row.failed ?? 0),
        status: row.status === 'sending' ? ('sending' as const) : ('done' as const),
        announce: row.announce !== false,
        createdAt: isoDate(row.createdAt),
      }))
      .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
  }

  private async campaignRef(id: string) {
    if (!this.firestore.ready) throw new NotFoundException('Campagne introuvable.');
    const ref = this.firestore.client.collection(COLLECTIONS.meta).doc(`newsletter_${id}`);
    if (!(await ref.get()).exists) throw new NotFoundException('Campagne introuvable.');
    return ref;
  }

  /** Affiche ou retire l'annonce du site, sans toucher aux e-mails partis. */
  async setAnnounce(id: string, announce: boolean): Promise<{ announce: boolean }> {
    await (await this.campaignRef(id)).set({ announce }, { merge: true });
    return { announce };
  }

  async removeCampaign(id: string): Promise<{ deleted: true }> {
    await (await this.campaignRef(id)).delete();
    return { deleted: true };
  }

  // ---------------------------------------------------- inscription du site

  /**
   * Inscription depuis le site.
   *
   * N'importe qui peut saisir l'adresse d'un autre : rien ne part tant que le
   * lien reçu par e-mail n'a pas été ouvert. La réponse est la même dans tous
   * les cas, pour ne pas révéler qui est déjà inscrit.
   */
  async subscribe(address: string): Promise<{ ok: true }> {
    const email = address.trim().toLowerCase();
    const id = createHash('sha256').update(email).digest('hex').slice(0, 32);
    const known = await this.subscribers.get(id);
    if (known?.confirmedAt && !known.newsletterOptOut) return { ok: true };

    const last = known?.sentAt ? new Date(known.sentAt).getTime() : 0;
    if (Date.now() - last < 60 * 60_000) return { ok: true };

    const token = known?.token ?? randomBytes(24).toString('hex');
    await this.subscribers.put(id, {
      id,
      email,
      token,
      confirmedAt: null,
      newsletterOptOut: false,
      createdAt: known?.createdAt ?? new Date(),
      sentAt: new Date(),
    });
    const mail = composeMail({
      subject: `Confirmez votre inscription à la lettre de ${brandName()}`,
      paragraphs: [
        `Vous avez demandé à recevoir les nouvelles de ${brandName()} : départs, tarifs et offres.`,
      ],
      button: {
        label: 'Confirmer mon inscription',
        href: `${publicSiteUrl()}/newsletter/confirmation?id=${id}&code=${token}`,
      },
      footnote: 'Vous n’avez rien demandé ? Ignorez ce message, vous ne recevrez rien d’autre.',
    });
    void this.mailer.send({ to: email, ...mail, category: 'newsletter' }).catch(() => undefined);
    return { ok: true };
  }

  async confirm(id: string, code: string): Promise<{ ok: true }> {
    const known = /^[0-9a-f]{32}$/.test(id) ? await this.subscribers.get(id) : null;
    const expected = Buffer.from(known?.token ?? '');
    const received = Buffer.from(code);
    if (!known || expected.length !== received.length || !timingSafeEqual(expected, received)) {
      throw new BadRequestException('Ce lien de confirmation n’est plus valable.');
    }
    await this.subscribers.put(id, { confirmedAt: new Date(), newsletterOptOut: false }, { merge: true });
    return { ok: true };
  }

  /**
   * Désinscription.
   *
   * Le lien porte l'identifiant du client : pas de jeton à deviner, pas de
   * fuite d'adresse dans l'URL. La désinscription reste réversible depuis
   * l'administration (champ `newsletterOptOut`).
   */
  async unsubscribe(customerId: string, campaignId: string) {
    if (!customerId || customerId.length > 64) {
      throw new BadRequestException('Lien de désinscription invalide.');
    }

    const optOut = { newsletterOptOut: true, newsletterOptOutAt: new Date() };
    for (const [prefix, store] of [
      [SHOP_PREFIX, this.shops],
      [SUBSCRIBER_PREFIX, this.subscribers],
    ] as const) {
      if (!customerId.startsWith(prefix)) continue;
      const id = customerId.slice(prefix.length);
      if (await store.get(id)) await store.put(id, optOut, { merge: true });
      return { ok: true, campaignId: campaignId ?? null };
    }

    if (isDemoMode()) {
      const customer = demoDb().customers.find((c) => c.id === customerId);
      if (!customer) return { ok: true };
      (customer as { newsletterOptOut?: boolean }).newsletterOptOut = true;
    } else if (this.firestore.ready) {
      const customer = await readOne<{ fullName?: string }>(
        this.firestore.client,
        COLLECTIONS.customers,
        customerId,
      );
      if (customer) {
        await patchOne(this.firestore.client, COLLECTIONS.customers, customerId, optOut);
      }
    }

    return { ok: true, campaignId: campaignId ?? null };
  }

  /** Message d'un destinataire, avec son propre lien de désinscription. */
  private mail(dto: NewsletterDto, customerId: string, campaignId: string): Mail {
    return composeMail({
      subject: dto.subject,
      paragraphs: dto.body.split(/\n{2,}/).filter((block) => block.trim()),
      button: {
        label: dto.buttonLabel?.trim() || 'Visiter le site',
        href: dto.buttonUrl?.trim() || publicSiteUrl(),
      },
      footnote: `Vous recevez ce message parce que vous êtes client, partenaire ou abonné de ${brandName()}.`,
      unsubscribe: unsubscribeUrl(customerId, campaignId),
    });
  }
}

const unsubscribeUrl = (customerId: string, campaignId: string) =>
  `${publicSiteUrl()}/newsletter/desinscription?client=${encodeURIComponent(customerId)}&campagne=${encodeURIComponent(campaignId)}`;

function isoDate(value: unknown): string | null {
  const raw =
    typeof (value as { toDate?: unknown } | null)?.toDate === 'function'
      ? (value as { toDate: () => Date }).toDate()
      : value;
  const date = new Date((raw as string | Date | null) ?? NaN);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}
