import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { FirestoreService } from '../firebase/firestore.service.js';
import { COLLECTIONS, toPlain } from '../firebase/firestore.helpers.js';
import {
  newId,
  patchOne,
  readAll,
  readOne,
} from '../firebase/firestore.utils.js';
import { MailerService } from '../notifications/mailer.service.js';
import { isDemoMode } from '../common/demo-data.js';
import { demoDb } from '../common/demo-store.js';
import type { NewsletterDto } from './newsletter.dto.js';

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

  constructor(
    private readonly firestore: FirestoreService,
    private readonly mailer: MailerService,
  ) {}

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
      subject: dto.subject,
      html: this.html(dto, first?.id ?? 'apercu', campaignId),
      text: this.text(dto, first?.id ?? 'apercu', campaignId),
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

    let sent = 0;
    let failed = 0;
    const failures: { email: string; error: string }[] = [];

    for (const recipient of recipients) {
      const outcome = await this.mailer.send({
        to: recipient.email,
        subject: dto.subject,
        html: this.html(dto, recipient.id, campaignId),
        text: this.text(dto, recipient.id, campaignId),
      });

      if (outcome.status === 'sent') {
        sent += 1;
      } else if (outcome.status === 'failed') {
        failed += 1;
        if (failures.length < 5) {
          failures.push({ email: recipient.email, error: outcome.error ?? '' });
        }
      }
    }

    // Trace de la campagne : qui, quand, combien — indispensable pour répondre
    // à « avez-vous prévenu les clients ? » et pour ne pas renvoyer par erreur.
    if (this.firestore.ready) {
      try {
        await this.firestore.client
          .collection(COLLECTIONS.meta)
          .doc(`newsletter_${campaignId}`)
          .set(
            toPlain({
              id: campaignId,
              subject: dto.subject,
              body: dto.body,
              audience: recipients.length,
              sent,
              failed,
              createdAt: new Date(),
            }),
          );
      } catch (error) {
        this.logger.warn(
          `Campagne ${campaignId} non archivée : ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }

    return {
      campaignId,
      audience: recipients.length,
      sent,
      failed,
      failures,
      simulated: false,
    };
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

  /** Gabarit HTML : sobre, lisible sur mobile, un seul lien de désinscription. */
  private html(dto: NewsletterDto, customerId: string, campaignId: string): string {
    const site = (process.env.PUBLIC_SITE_URL ?? 'https://muanabitinda.site').replace(/\/+$/, '');
    const brand = process.env.MAIL_BRAND ?? 'Muana Bitinda Logistique';
    const contact = process.env.CONTACT_EMAIL ?? 'contact@muanabitinda.site';
    const unsubscribe = `${site}/newsletter/desinscription?client=${encodeURIComponent(customerId)}&campagne=${encodeURIComponent(campaignId)}`;
    const paragraphs = dto.body
      .split(/\n{2,}/)
      .map(
        (block) =>
          `<p style="margin:0 0 14px;font-size:14px;line-height:1.65;color:#334155;">${block
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/\n/g, '<br />')}</p>`,
      )
      .join('');

    return `<!doctype html>
<html lang="fr">
  <body style="margin:0;padding:24px;background:#f7f8fa;font-family:ui-sans-serif,system-ui,'Segoe UI',Arial,sans-serif;color:#14181f;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e3e7ec;border-radius:14px;">
      <tr>
        <td style="padding:22px 24px;border-bottom:1px solid #e3e7ec;">
          <p style="margin:0;font-size:15px;font-weight:700;color:#024809;">${brand}</p>
          <p style="margin:2px 0 0;font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#64748b;">Informations et nouveautés</p>
        </td>
      </tr>
      <tr>
        <td style="padding:24px;">
          <h1 style="margin:0 0 14px;font-size:19px;line-height:1.3;">${dto.subject}</h1>
          ${paragraphs}
          <p style="margin:22px 0 0;">
            <a href="${site}" style="display:inline-block;background:#024809;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;padding:11px 18px;border-radius:10px;">Visiter le site</a>
          </p>
        </td>
      </tr>
      <tr>
        <td style="padding:16px 24px;border-top:1px solid #e3e7ec;background:#fafbfc;">
          <p style="margin:0 0 6px;font-size:11px;color:#64748b;">
            ${brand} — <a href="mailto:${contact}" style="color:#024809;text-decoration:none;">${contact}</a>
          </p>
          <p style="margin:0;font-size:10px;color:#94a3b8;">
            Vous recevez ces informations parce que vous êtes client.
            <a href="${unsubscribe}" style="color:#64748b;">Se désinscrire</a>.
          </p>
        </td>
      </tr>
    </table>
  </body>
</html>`;
  }

  private text(dto: NewsletterDto, customerId: string, campaignId: string): string {
    const site = (process.env.PUBLIC_SITE_URL ?? 'https://muanabitinda.site').replace(/\/+$/, '');
    return [
      dto.subject,
      '',
      dto.body,
      '',
      `Site : ${site}`,
      `Désinscription : ${site}/newsletter/desinscription?client=${encodeURIComponent(customerId)}&campagne=${encodeURIComponent(campaignId)}`,
    ].join('\n');
  }
}
