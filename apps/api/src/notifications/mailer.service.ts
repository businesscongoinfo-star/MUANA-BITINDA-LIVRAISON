import { Injectable, Logger } from '@nestjs/common';
import { createTransport, type Transporter } from 'nodemailer';
import { FirestoreService } from '../firebase/firestore.service.js';
import { COLLECTIONS } from '../firebase/firestore.helpers.js';
import { newId } from '../firebase/firestore.utils.js';

/**
 * Envoi d'e-mails transactionnels.
 *
 * Deux transports, dans cet ordre :
 *  1. **SMTP** (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`) — fonctionne
 *     avec Gmail (mot de passe d'application), Brevo, Mailgun, Resend, OVH… ;
 *  2. **API Resend** (`RESEND_API_KEY`) — un seul secret, utile si l'on ne veut
 *     pas de SMTP.
 *
 * Sans configuration, rien n'est envoyé : le message est seulement journalisé
 * (`[mail:dry-run]`), ce qui laisse l'application utilisable en local.
 *
 * Chaque tentative (envoyée, simulée ou en échec) est tracée dans la collection
 * Firestore `notifications`, pour pouvoir répondre à « le client a-t-il été
 * prévenu ? » depuis l'espace d'administration.
 */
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

export type MailMessage = {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** Pièces jointes (ex. le reçu PDF). */
  attachments?: MailAttachment[];
};

/** Extrait l'adresse d'un champ « Nom <adresse@domaine> » ou « adresse ». */
export function emailAddress(value: string): string {
  const match = value.match(/<([^>\s]+@[^>\s]+)>/);
  return (match?.[1] ?? value).trim();
}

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
 * Pourquoi un envoi n'est pas parti.
 *
 * Resend répond en anglais avec un JSON technique ; l'agent du guichet, lui, a
 * besoin de savoir quoi corriger dans les Réglages. On classe donc la cause
 * côté serveur et l'interface affiche une phrase utile.
 */
export type MailFailureReason =
  | 'sandbox_recipient'
  | 'domain_unverified'
  | 'missing_transport'
  | 'invalid_key'
  | 'rate_limited'
  | 'unknown';

@Injectable()
export class MailerService {
  private readonly logger = new Logger('MailerService');
  private transporter?: Transporter;

  constructor(private readonly firestore: FirestoreService) {}

  /**
   * Adresse d'expédition.
   *
   * Resend n'accepte que des domaines **vérifiés** dans le compte. Tant que
   * `muana-bitinda.com` ne l'est pas, l'API refuse l'envoi avec un 403
   * (« domain is not verified »). Deux variables permettent donc de corriger
   * sans redéployer de code : `MAIL_FROM` (nom + adresse) et
   * `RESEND_FROM` (repli explicite pour Resend).
   */
  get from(): string {
    return (
      process.env.MAIL_FROM ??
      process.env.RESEND_FROM ??
      process.env.SMTP_USER ??
      'NATAPHIL GLOBAL LOGISTICS <onboarding@resend.dev>'
    );
  }

  /** Adresse technique réellement utilisée comme expéditeur. */
  get fromAddress(): string {
    return emailAddress(this.from);
  }

  /** Vrai si l'expéditeur ressemble au bac à sable Resend (tests seulement). */
  get usingResendSandbox(): boolean {
    return this.fromAddress.endsWith('@resend.dev');
  }

  /**
   * Adresse du compte Resend (`RESEND_ACCOUNT_EMAIL`).
   *
   * Tant qu'aucun domaine n'est vérifié, Resend n'accepte d'envoyer **qu'à
   * cette adresse** : « You can only send testing emails to your own email
   * address ». La connaître permet de le dire avant l'envoi, au lieu de
   * laisser l'agent découvrir un 403.
   */
  get sandboxRecipient(): string | null {
    const value = process.env.RESEND_ACCOUNT_EMAIL?.trim();
    return value ? emailAddress(value) : null;
  }

  /** Vrai si un transport est configuré. */
  get configured(): boolean {
    return Boolean(
      (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) ||
        process.env.RESEND_API_KEY,
    );
  }

  /** Classe un message d'erreur du fournisseur en cause exploitable. */
  classify(error: string): MailFailureReason {
    const text = error.toLowerCase();
    if (
      text.includes('only send testing emails') ||
      text.includes('own email address') ||
      text.includes('sandbox')
    ) {
      return 'sandbox_recipient';
    }
    if (text.includes('domain is not verified') || text.includes('not verified')) {
      return 'domain_unverified';
    }
    if (
      text.includes('api key') ||
      text.includes('unauthorized') ||
      text.includes('invalid api') ||
      text.includes('401')
    ) {
      return 'invalid_key';
    }
    if (text.includes('rate limit') || text.includes('too many requests') || text.includes('429')) {
      return 'rate_limited';
    }
    return 'unknown';
  }

  private smtp(): Transporter {
    if (!this.transporter) {
      const port = Number(process.env.SMTP_PORT ?? 587);
      const secure = process.env.SMTP_SECURE
        ? process.env.SMTP_SECURE === 'true'
        : port === 465;

      this.transporter = createTransport({
        host: process.env.SMTP_HOST,
        port,
        secure,
        auth: {
          user: process.env.SMTP_USER,
          pass: process.env.SMTP_PASS,
        },
      });
    }
    return this.transporter;
  }

  /** Envoie un e-mail et renvoie le résultat (jamais d'exception). */
  async send(message: MailMessage): Promise<DeliveryOutcome> {
    if (!this.configured) {
      this.logger.log(
        `[mail:dry-run] → ${message.to} · ${message.subject} (SMTP/RESEND non configuré)`,
      );
      return {
        channel: 'email',
        status: 'skipped',
        provider: 'aucun',
        reason: 'missing_transport',
      };
    }

    try {
      if (this.smtpConfigured) {
        await this.smtp().sendMail({
          from: this.from,
          to: message.to,
          subject: message.subject,
          text: message.text,
          html: message.html,
          attachments: message.attachments?.map((file) => ({
            filename: file.filename,
            content: file.content,
            contentType: file.contentType,
            cid: file.cid,
          })),
        });
        return {
          channel: 'email',
          status: 'sent',
          provider: 'smtp',
          to: message.to,
        };
      }

      this.logger.warn(
        '[mail] SMTP non configuré — repli sur Resend (service externe). ' +
          'Pour un envoi local gratuit, définir SMTP_HOST, SMTP_USER et SMTP_PASS.',
      );
      return await this.sendWithResend(message);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      this.logger.warn(`E-mail vers ${message.to} refusé : ${detail}`);
      return {
        channel: 'email',
        status: 'failed',
        provider: this.smtpConfigured ? 'smtp' : 'resend',
        error: detail,
        reason: this.classify(detail),
      };
    }
  }

  /** SMTP activé seulement si les trois variables sont présentes. */
  private get smtpConfigured(): boolean {
    return Boolean(
      process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS,
    );
  }

  /**
   * Envoi via l'API Resend, avec repli explicite en mode bac à sable.
   *
   * Compte Resend sans domaine vérifié : la plateforme n'accepte que l'adresse
   * du titulaire (`RESEND_ACCOUNT_EMAIL`), et répond 403 autrement. Plutôt
   * qu'un « échec » sec qui laisse croire à une panne, le message part vers
   * l'adresse du compte avec un bandeau explicite : l'agent voit le contenu,
   * sait que le client ne l'a pas reçu, et sait quoi valider pour corriger.
   */
  private async sendWithResend(
    message: MailMessage,
  ): Promise<DeliveryOutcome & { id?: string }> {
    const account = this.sandboxRecipient;
    let outcome = await this.postResend(message, message.to);

    if (outcome.status === 'failed' && outcome.reason === 'sandbox_recipient') {
      if (account && account.toLowerCase() !== message.to.toLowerCase()) {
        const redirected: MailMessage = {
          ...message,
          html: sandboxNotice(message.to) + message.html,
          text:
            `[Message destiné à ${message.to} — non délivré par Resend tant que ` +
            `le domaine d'envoi n'est pas vérifié]\n\n${message.text}`,
        };
        const retry = await this.postResend(redirected, account);
        if (retry.status === 'sent') {
          this.logger.warn(
            `E-mail destiné à ${message.to} redirigé vers ${account} (bac à sable Resend).`,
          );
          outcome = {
            ...retry,
            to: account,
            reason: 'sandbox_recipient',
            error: `Resend n'autorise que l'adresse du compte (${account}) tant que le domaine d'envoi n'est pas vérifié : le message lui a été adressé, le client ne l'a pas reçu.`,
          };
        }
      }
    }

    return outcome;
  }

  /** Un appel à l'API Resend, sans repli. */
  private async postResend(
    message: MailMessage,
    to: string,
  ): Promise<DeliveryOutcome & { id?: string }> {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        from: this.from,
        to: [to],
        subject: message.subject,
        html: message.html,
        text: message.text,
        attachments: message.attachments?.map((file) => ({
          filename: file.filename,
          content: file.content.toString('base64'),
          // Resend exige `content_id` pour une image référencée par `cid:`.
          content_id: file.cid,
        })),
      }),
    });

    if (!response.ok) {
      const raw = await readBody(response);
      // Le message du fournisseur est montré tel quel : c'est lui qui dit quoi
      // corriger (« domain is not verified », « only send testing emails »…).
      let message = raw.slice(0, 300);
      try {
        const parsed = JSON.parse(raw) as {
          message?: string;
          error?: { message?: string };
        };
        message = parsed.message ?? parsed.error?.message ?? message;
      } catch {
        // Réponse non JSON : on garde le texte brut.
      }
      const detail = message || `Resend a répondu ${response.status}`;
      this.logger.warn(`E-mail vers ${to} refusé : ${detail}`);
      return {
        channel: 'email',
        status: 'failed',
        provider: 'resend',
        error: detail,
        reason: this.classify(`${response.status} ${detail}`),
      };
    }

    const sent = (await response.json().catch(() => null)) as
      | { id?: string }
      | null;

    return {
      channel: 'email',
      status: 'sent',
      provider: 'resend',
      to,
      id: sent?.id,
    };
  }

  /**
   * E-mail de vérification, déclenché depuis l'onglet « Réglages ».
   *
   * Un « envoyé » ne prouve rien : seul le retour du fournisseur dit si le
   * domaine est vérifié, si la clé est valide et si l'adresse source est
   * acceptée. On renvoie donc le diagnostic brut plutôt qu'un simple booléen.
   */
  async sendTest(to: string): Promise<{
    sent: boolean;
    provider: 'smtp' | 'resend' | 'aucun';
    from: string;
    sandbox: boolean;
    /** Adresse réellement servie (différente en bac à sable). */
    deliveredTo: string;
    reason?: MailFailureReason;
    error?: string;
    id?: string;
  }> {
    const provider = this.smtpConfigured
      ? 'smtp'
      : process.env.RESEND_API_KEY
        ? 'resend'
        : 'aucun';

    if (!this.configured) {
      return {
        sent: false,
        provider,
        from: this.from,
        sandbox: false,
        deliveredTo: to,
        reason: 'missing_transport',
        error:
          'Aucun transport configuré : renseignez RESEND_API_KEY (ou les variables SMTP) dans Vercel, puis redéployez.',
      };
    }

    // Une adresse mal saisie (espace, virgule, guillemet) ne doit jamais faire
    // tomber la page Réglages : on répond une erreur lisible.
    if (!isPlausibleAddress(to)) {
      return {
        sent: false,
        provider,
        from: this.from,
        sandbox: this.usingResendSandbox,
        deliveredTo: to,
        reason: 'invalid_key',
        error: `« ${to} » n’est pas une adresse e-mail valide.`,
      };
    }

    let outcome: (DeliveryOutcome & { id?: string }) | undefined;
    try {
      outcome = await this.sendDetailed({
        to,
        subject: 'Test d’envoi — NATAPHIL GLOBAL LOGISTICS',
        text: 'Ce message confirme que les e-mails de suivi et de reçu peuvent partir.',
        html: '<p>Ce message confirme que les e-mails de suivi et de reçu peuvent partir.</p>',
      });
    } catch (error) {
      outcome = {
        channel: 'email',
        status: 'failed',
        provider,
        error: error instanceof Error ? error.message : String(error),
        reason: 'unknown',
      };
    }

    return {
      sent: outcome.status === 'sent',
      provider,
      from: this.from,
      sandbox: this.usingResendSandbox,
      deliveredTo: outcome.to ?? to,
      reason: outcome.reason,
      error: outcome.error,
      id: outcome.id,
    };
  }

  /**
   * Envoi avec le détail du fournisseur (identifiant ou message d'erreur).
   *
   * `send()` reste l'entrée utilisée par le parcours métier ; celle-ci sert au
   * diagnostic, où le message renvoyé par Resend doit être affiché tel quel.
   */
  private async sendDetailed(
    message: MailMessage,
  ): Promise<DeliveryOutcome & { id?: string }> {
    if (!this.configured) {
      return {
        channel: 'email',
        status: 'skipped',
        provider: 'aucun',
        reason: 'missing_transport',
      };
    }

    try {
      if (this.smtpConfigured) {
        await this.smtp().sendMail({
          from: this.from,
          to: message.to,
          subject: message.subject,
          text: message.text,
          html: message.html,
        });
        return {
          channel: 'email',
          status: 'sent',
          provider: 'smtp',
          to: message.to,
        };
      }

      // Même chemin que le parcours métier : ce que montre le test est ce qui
      // se passera réellement à l'enregistrement d'un colis.
      const outcome = await this.sendWithResend(message);
      return outcome;
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Test e-mail refusé : ${detail}`);
      return {
        channel: 'email',
        status: 'failed',
        provider: this.smtpConfigured ? 'smtp' : 'resend',
        error: detail,
        reason: this.classify(detail),
      };
    }
  }

  /**
   * Trace une notification dans Firestore (`notifications`).
   *
   * Utilise le SDK Admin : la collection est fermée côté client par les règles.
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

/** Corps de réponse en texte, quel que soit le mock (fetch réel ou test). */
async function readBody(response: Response): Promise<string> {
  try {
    return await response.text();
  } catch {
    try {
      return JSON.stringify(await response.json());
    } catch {
      return '';
    }
  }
}

/** Bandeau ajouté quand le message est redirigé vers le compte Resend. */
function sandboxNotice(intendedFor: string): string {
  return (
    '<div style="border:1px solid #f59e0b;background:#fffbeb;color:#78350f;' +
    'padding:12px;border-radius:8px;font:14px/1.5 system-ui,sans-serif;margin-bottom:16px">' +
    '<strong>Message de test — destinataire réel : ' +
    escapeHtml(intendedFor) +
    '</strong><br>Le domaine d’envoi n’est pas encore vérifié dans Resend : ' +
    'ce message a été adressé à votre propre compte au lieu du client.' +
    '</div>'
  );
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Vérifie grossièrement une adresse avant de solliciter le fournisseur. */
export function isPlausibleAddress(value: string | null | undefined): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  if (/[\s,;<>"]/.test(trimmed)) return false;
  return /^[^@]+@[^@.]+\.[^@]{2,}$/.test(trimmed);
}
