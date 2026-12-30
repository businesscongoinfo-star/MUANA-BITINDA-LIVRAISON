import { BadRequestException, Injectable, Logger } from '@nestjs/common';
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
import type { NewsletterDto } from './newsletter.dto.js';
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

  /** Cible joignable : un e-mail valide, client actif, non désinscrit. */
  private async recipients(ids?: string[]): Promise<Recipient[]> {
    const wanted = new Set((ids ?? []).filter(Boolean));

    const rows = isDemoMode()
      ? demoDb().customers.map((customer) => ({
          id: customer.id,
          fullName: customer.fullName,
          email: customer.email,
          isActive: customer.isActive,
          newsletterOptOut: (customer as { newsletterOptOut?: boolean })
            .newsletterOptOut,
        }))
      : await readAll<{
          fullName: string;
          email: string | null;
          isActive?: boolean;
          newsletterOptOut?: boolean;
        }>(this.firestore.client, COLLECTIONS.customers);

    const seen = new Set<string>();
    const out: Recipient[] = [];

    for (const row of rows) {
      if (wanted.size > 0 && !wanted.has(row.id)) continue;
      if (row.isActive === false) continue;
      if (row.newsletterOptOut) continue;

      const email = (row.email ?? '').trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) continue;
      if (seen.has(email)) continue;

      seen.add(email);
      out.push({ id: row.id, fullName: row.fullName, email });
    }

    return out;
  }

  /** Aperçu : combien de destinataires, et lesquels (sans rien envoyer). */
  async audience(ids?: string[]) {
    const recipients = await this.recipients(ids);
    return {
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
    const recipients = await this.recipients(dto.recipientIds);
    const first = recipients[0];
    return {
      audience: recipients.length,
      ...this.mail(dto, first?.id ?? 'apercu', campaignId),
    };
  }

  /** Envoi réel (ou simulation si `send` est faux). */
  async send(dto: NewsletterDto) {
    const recipients = await this.recipients(dto.recipientIds);
    if (recipients.length === 0) {
      throw new BadRequestException(
        'Aucun destinataire joignable : les clients visés n’ont pas d’adresse e-mail valide ou se sont désinscrits.',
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
        .set(toPlain(doc));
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
        createdAt?: unknown;
      }>(this.firestore.client, COLLECTIONS.meta);
      const campaigns = rows.filter(
        (row) =>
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
        await patchOne(this.firestore.client, COLLECTIONS.customers, customerId, {
          newsletterOptOut: true,
          newsletterOptOutAt: new Date(),
        });
      }
    }

    return { ok: true, campaignId: campaignId ?? null };
  }

  /** Message d'un destinataire, avec son propre lien de désinscription. */
  private mail(dto: NewsletterDto, customerId: string, campaignId: string): Mail {
    return composeMail({
      subject: dto.subject,
      paragraphs: dto.body.split(/\n{2,}/).filter((block) => block.trim()),
      button: { label: 'Visiter le site', href: publicSiteUrl() },
      footnote: 'Vous recevez ces informations parce que vous êtes client.',
      unsubscribe: unsubscribeUrl(customerId, campaignId),
    });
  }
}

const unsubscribeUrl = (customerId: string, campaignId: string) =>
  `${publicSiteUrl()}/newsletter/desinscription?client=${encodeURIComponent(customerId)}&campagne=${encodeURIComponent(campaignId)}`;
