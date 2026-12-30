import { createTransport } from 'nodemailer';
import type { MailMessage } from './mailer.service.js';

/**
 * Fournisseurs d'e-mails.
 *
 * Chacun rend un résultat, jamais une exception : `MailerService` essaie le
 * suivant quand le premier refuse. Brevo et Resend passent par HTTPS, seul
 * chemin ouvert chez un hébergeur qui bloque les ports SMTP.
 */
export type MailTransport = { from: string; source: 'settings' | 'env' } & (
  | { kind: 'brevo'; apiKey: string }
  | {
      kind: 'resend';
      apiKey: string;
      /** Titulaire du compte : seule adresse servie tant qu'aucun domaine n'est vérifié. */
      account: string | null;
    }
  | { kind: 'smtp'; host: string; port: number; secure: boolean; user: string; pass: string }
);

/**
 * Pourquoi un envoi n'est pas parti.
 *
 * Le fournisseur répond en anglais avec un JSON technique ; l'interface, elle,
 * doit dire quoi corriger. La cause est donc classée ici.
 */
export type MailFailureReason =
  | 'sandbox_recipient'
  | 'domain_unverified'
  | 'missing_transport'
  | 'invalid_key'
  | 'ip_blocked'
  | 'invalid_recipient'
  | 'rate_limited'
  | 'unknown';

export type TransportResult =
  | { ok: true; id?: string }
  | { ok: false; error: string; reason: MailFailureReason };

const TIMEOUT_MS = 15_000;

/** Extrait l'adresse d'un champ « Nom <adresse@domaine> » ou « adresse ». */
export function emailAddress(value: string): string {
  const match = value.match(/<([^>\s]+@[^>\s]+)>/);
  return (match?.[1] ?? value).trim();
}

/** Nom affiché d'un champ « Nom <adresse@domaine> ». */
function displayName(value: string): string | undefined {
  const name = value.includes('<') ? value.slice(0, value.indexOf('<')) : '';
  return name.replace(/"/g, '').trim() || undefined;
}

/** Classe un message d'erreur du fournisseur en cause exploitable. */
export function classifyMailError(error: string): MailFailureReason {
  const text = error.toLowerCase();
  if (
    text.includes('only send testing emails') ||
    text.includes('own email address') ||
    text.includes('sandbox')
  ) {
    return 'sandbox_recipient';
  }
  // Avant la clé : Brevo répond aussi 401 quand il ne reconnaît pas le serveur.
  if (/unrecogni[sz]ed ip|ip address/.test(text)) return 'ip_blocked';
  if (/not verified|sender.*(not valid|invalid|rejected)|validate your sender/.test(text)) {
    return 'domain_unverified';
  }
  if (/\b5(50|11|53)\b|invalid `?to`? field|email is not valid in to|no recipients/.test(text)) {
    return 'invalid_recipient';
  }
  if (/rate limit|too many requests|quota|credits|\b(402|429)\b/.test(text)) return 'rate_limited';
  if (/api.?key|key not found|unauthorized|invalid login|\b(401|535)\b/.test(text)) {
    return 'invalid_key';
  }
  return 'unknown';
}

export async function sendWith(
  transport: MailTransport,
  message: MailMessage,
): Promise<TransportResult> {
  try {
    if (transport.kind === 'brevo') return await sendBrevo(transport, message);
    if (transport.kind === 'resend') return await sendResend(transport, message);
    return await sendSmtp(transport, message);
  } catch (cause) {
    const error = cause instanceof Error ? cause.message : String(cause);
    return { ok: false, error, reason: classifyMailError(error) };
  }
}

async function sendBrevo(
  { apiKey, from }: Extract<MailTransport, { kind: 'brevo' }>,
  message: MailMessage,
): Promise<TransportResult> {
  return post('Brevo', 'https://api.brevo.com/v3/smtp/email', { 'api-key': apiKey }, {
    sender: { email: emailAddress(from), name: displayName(from) },
    to: [{ email: message.to }],
    replyTo: message.replyTo ? { email: message.replyTo } : undefined,
    subject: message.subject,
    // Pas d'image intégrée (`cid:`) chez Brevo : le fichier reste joint, et la
    // balise disparaît au lieu d'afficher une image cassée.
    htmlContent: message.html.replace(/<img[^>]*src="cid:[^>]*>/g, ''),
    textContent: message.text,
    headers: message.headers,
    attachment: message.attachments?.length
      ? message.attachments.map((file) => ({
          name: file.filename,
          content: file.content.toString('base64'),
        }))
      : undefined,
  });
}

async function sendResend(
  { apiKey, from }: Extract<MailTransport, { kind: 'resend' }>,
  message: MailMessage,
): Promise<TransportResult> {
  return post('Resend', 'https://api.resend.com/emails', { authorization: `Bearer ${apiKey}` }, {
    from,
    to: [message.to],
    reply_to: message.replyTo,
    subject: message.subject,
    html: message.html,
    text: message.text,
    headers: message.headers,
    attachments: message.attachments?.map((file) => ({
      filename: file.filename,
      content: file.content.toString('base64'),
      // Resend exige `content_id` pour une image référencée par `cid:`.
      content_id: file.cid,
    })),
  });
}

async function sendSmtp(
  { host, port, secure, user, pass, from }: Extract<MailTransport, { kind: 'smtp' }>,
  message: MailMessage,
): Promise<TransportResult> {
  const sent = await createTransport({
    host,
    port,
    secure,
    auth: { user, pass },
    // Port bloqué par l'hébergeur : on renonce vite, un autre fournisseur attend.
    connectionTimeout: 8_000,
    greetingTimeout: 8_000,
    socketTimeout: 20_000,
  }).sendMail({
    from,
    to: message.to,
    replyTo: message.replyTo,
    subject: message.subject,
    text: message.text,
    html: message.html,
    headers: message.headers,
    attachments: message.attachments,
  });
  return { ok: true, id: sent.messageId };
}

async function post(
  provider: string,
  url: string,
  headers: Record<string, string>,
  body: unknown,
): Promise<TransportResult> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { ...headers, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const data = ((await response.json().catch(() => null)) ?? {}) as {
    id?: string;
    messageId?: string;
    message?: string;
    error?: { message?: string };
  };
  if (response.ok) return { ok: true, id: data.id ?? data.messageId };
  // Le message du fournisseur est gardé tel quel : c'est lui qui dit quoi corriger.
  const error = data.message ?? data.error?.message ?? `${provider} a répondu ${response.status}`;
  return { ok: false, error, reason: classifyMailError(`${response.status} ${error}`) };
}
