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
};

export type MailMessage = {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** Pièces jointes (ex. le reçu PDF). */
  attachments?: MailAttachment[];
};

export type DeliveryOutcome = {
  channel: 'email' | 'sms';
  status: 'sent' | 'skipped' | 'failed';
  provider: string;
  /** Erreur lisible quand `status === 'failed'`. */
  error?: string;
};

@Injectable()
export class MailerService {
  private readonly logger = new Logger('MailerService');
  private transporter?: Transporter;

  constructor(private readonly firestore: FirestoreService) {}

  /** Adresse d'expédition (par défaut celle du compte SMTP). */
  get from(): string {
    return (
      process.env.MAIL_FROM ??
      process.env.SMTP_USER ??
      'Muana Bitinda Logistique <no-reply@muana-bitinda.com>'
    );
  }

  /** Vrai si un transport est configuré. */
  get configured(): boolean {
    return Boolean(
      (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) ||
        process.env.RESEND_API_KEY,
    );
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
      return { channel: 'email', status: 'skipped', provider: 'aucun' };
    }

    try {
      if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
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
          })),
        });
        return { channel: 'email', status: 'sent', provider: 'smtp' };
      }

      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          from: this.from,
          to: [message.to],
          subject: message.subject,
          html: message.html,
          text: message.text,
          attachments: message.attachments?.map((file) => ({
            filename: file.filename,
            content: file.content.toString('base64'),
          })),
        }),
      });

      if (!response.ok) {
        const body = await response.text();
        throw new Error(`Resend ${response.status} : ${body.slice(0, 200)}`);
      }

      return { channel: 'email', status: 'sent', provider: 'resend' };
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      this.logger.warn(`E-mail vers ${message.to} refusé : ${detail}`);
      return {
        channel: 'email',
        status: 'failed',
        provider: process.env.SMTP_HOST ? 'smtp' : 'resend',
        error: detail,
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
