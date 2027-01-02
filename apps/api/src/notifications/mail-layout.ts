import { publicSiteUrl } from '../common/public-site.js';
import { brandLogoPath, brandName } from '../common/brand.js';

/**
 * Présentation commune à tous les e-mails.
 *
 * Un modèle décrit son contenu une seule fois ; le HTML et le texte brut en
 * sont tirés ensemble. Tout ce qui vient d'une saisie est échappé ici, donc
 * un nom de boutique ou une note ne peut pas glisser de balise dans un message.
 *
 * Tableaux et styles en ligne : Outlook ne comprend rien d'autre.
 */
export type Mail = { subject: string; text: string; html: string };
export type MailLocale = 'fr' | 'en' | 'pt';
export type MailRow = { label: string; value: string; strong?: boolean };
export type MailContact = { email: string | null; phone: string | null; address: string | null };

type MailContent = {
  subject: string;
  /** Titre dans le message ; l'objet par défaut. */
  title?: string;
  /** Nom complet : seul le prénom est repris dans « Bonjour ». */
  to?: string | null;
  paragraphs: string[];
  /** Valeur à recopier : code, numéro de suivi. */
  code?: { label: string; value: string; hint?: string; qr?: boolean };
  /** Texte écrit par quelqu'un d'autre (réponse du support, message client). */
  quote?: string;
  rows?: MailRow[];
  button?: { label: string; href: string };
  secondary?: { label: string; href: string };
  footnote?: string;
  /** `warning` : quelque chose demande une action. */
  tone?: 'normal' | 'warning';
  /** Lien de désinscription, obligatoire pour une lettre d'information. */
  unsubscribe?: string;
  locale?: MailLocale;
};

const GREEN = '#024809';
const FONT = "font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;";

const WORDS = {
  fr: {
    hello: 'Bonjour',
    help: 'Une question ? Répondez à ce message ou contactez-nous.',
    aide: 'Aide',
    track: 'Suivre un colis',
    leave: 'Se désinscrire',
  },
  en: {
    hello: 'Hello',
    help: 'Any questions? Reply to this message or contact us.',
    aide: 'Help',
    track: 'Track a parcel',
    leave: 'Unsubscribe',
  },
  pt: {
    hello: 'Olá',
    help: 'Alguma dúvida? Responda a esta mensagem ou contacte-nos.',
    aide: 'Ajuda',
    track: 'Seguir uma encomenda',
    leave: 'Cancelar a subscrição',
  },
} as const;

export const mailLocale = (value: string | null | undefined): MailLocale =>
  value === 'en' || value === 'pt' ? value : 'fr';

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const multiline = (value: string) => escapeHtml(value).replace(/\n/g, '<br>');

const firstName = (fullName: string): string => fullName.trim().split(/\s+/)[0] ?? '';

/** Coordonnées de repli, tant que les Réglages n'en ont pas. */
const DEFAULT_CONTACT: MailContact = {
  phone: process.env.CONTACT_PHONE ?? '+242 06 000 00 01',
  email: process.env.CONTACT_EMAIL ?? process.env.SUPPORT_EMAIL ?? 'contact@muanabitinda.site',
  address: process.env.CONTACT_ADDRESS ?? 'Agence centrale, Brazzaville, Congo',
};

const contactText = (contact: MailContact) =>
  [contact.phone, contact.email].filter(Boolean).join(' · ');

const link = (href: string, label: string) =>
  `<a href="${escapeHtml(href)}" style="color:${GREEN};text-decoration:underline;">${escapeHtml(label)}</a>`;

const contactHtml = (contact: MailContact) =>
  [
    contact.phone && link(`tel:+${contact.phone.replace(/\D/g, '')}`, contact.phone),
    contact.email && link(`mailto:${contact.email}`, contact.email),
    contact.address && escapeHtml(contact.address),
  ]
    .filter(Boolean)
    .join('<br>');

const CONTACT_BLOCK = /<!--contact-->[\s\S]*?<!--\/contact-->/g;

/**
 * Met les coordonnées des Réglages à la place de celles de repli.
 *
 * Fait à l'envoi : les modèles restent de simples fonctions, et un nouveau
 * numéro vaut aussi pour les messages encore en attente.
 */
export function withContact(
  message: { html: string; text: string },
  contact: MailContact,
): { html: string; text: string } {
  const merged: MailContact = {
    phone: contact.phone ?? DEFAULT_CONTACT.phone,
    email: contact.email ?? DEFAULT_CONTACT.email,
    address: contact.address ?? DEFAULT_CONTACT.address,
  };
  return {
    html: message.html.replace(CONTACT_BLOCK, () => contactHtml(merged)),
    text: message.text.replace(contactText(DEFAULT_CONTACT), () => contactText(merged)),
  };
}

export function composeMail(content: MailContent): Mail {
  return { subject: content.subject, text: renderText(content), html: renderHtml(content) };
}

function renderText(content: MailContent): string {
  const words = WORDS[content.locale ?? 'fr'];
  const blocks = [
    content.to !== undefined ? `${words.hello} ${firstName(content.to ?? '')}`.trim() + ',' : '',
    ...content.paragraphs,
    content.code
      ? [`${content.code.label} : ${content.code.value}`, content.code.hint].filter(Boolean).join('\n')
      : '',
    content.quote ?? '',
    (content.rows ?? []).map((row) => `${row.label} : ${row.value}`).join('\n'),
    [content.button, content.secondary]
      .filter((item) => item !== undefined)
      .map((item) => `${item.label} : ${item.href}`)
      .join('\n'),
    content.footnote ?? '',
    `${brandName()}\n${contactText(DEFAULT_CONTACT)}`,
    content.unsubscribe ? `${words.leave} : ${content.unsubscribe}` : '',
  ];
  return blocks.filter(Boolean).join('\n\n');
}

function renderHtml(content: MailContent): string {
  const locale = content.locale ?? 'fr';
  const words = WORDS[locale];
  const site = publicSiteUrl();
  const accent = content.tone === 'warning' ? '#b45309' : GREEN;
  const paragraph = (html: string) =>
    `<p style="margin:0 0 16px;font-size:16px;line-height:1.6;color:#27303b;">${html}</p>`;
  const parts: string[] = [];

  if (content.to !== undefined) {
    parts.push(paragraph(`${words.hello} ${escapeHtml(firstName(content.to ?? ''))}`.trim() + ','));
  }
  parts.push(...content.paragraphs.map((text) => paragraph(multiline(text))));

  if (content.code) {
    const { label, value, hint, qr } = content.code;
    parts.push(`
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 24px;background:#f1f6f1;border-radius:10px;">
        <tr>
          <td style="padding:16px 18px;vertical-align:middle;">
            <p style="margin:0 0 4px;font-size:14px;color:#52606d;">${escapeHtml(label)}</p>
            <p style="margin:0;font-family:Menlo,Consolas,monospace;font-size:22px;font-weight:700;letter-spacing:.06em;color:#14181f;">${escapeHtml(value)}</p>
            ${hint ? `<p style="margin:8px 0 0;font-size:14px;line-height:1.5;color:#52606d;">${escapeHtml(hint)}</p>` : ''}
          </td>
          ${qr ? `<td style="padding:12px 16px 12px 0;width:104px;text-align:right;vertical-align:middle;"><img src="cid:qr" width="96" height="96" alt="QR code de suivi ${escapeHtml(value)}" style="display:block;border:0;width:96px;height:96px;"></td>` : ''}
        </tr>
      </table>`);
  }

  if (content.quote) {
    parts.push(`
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 24px;">
        <tr><td style="padding:2px 0 2px 16px;border-left:3px solid ${GREEN};font-size:16px;line-height:1.6;color:#27303b;">${multiline(content.quote)}</td></tr>
      </table>`);
  }

  if (content.rows?.length) {
    const rows = content.rows
      .map((row) => {
        const weight = row.strong ? 'font-weight:700;font-size:17px;color:#14181f;' : 'color:#14181f;';
        return `
        <tr>
          <td style="padding:10px 12px 10px 0;border-top:1px solid #e6eaee;font-size:15px;line-height:1.45;vertical-align:top;${row.strong ? weight : 'color:#52606d;'}">${escapeHtml(row.label)}</td>
          <td style="padding:10px 0;border-top:1px solid #e6eaee;font-size:15px;line-height:1.45;text-align:right;vertical-align:top;${weight}">${multiline(row.value)}</td>
        </tr>`;
      })
      .join('');
    parts.push(
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 24px;border-bottom:1px solid #e6eaee;">${rows}</table>`,
    );
  }

  if (content.button) {
    parts.push(`
      <table role="presentation" cellpadding="0" cellspacing="0" style="margin:4px 0 ${content.secondary ? '12px' : '24px'};">
        <tr><td style="background:${GREEN};border-radius:8px;"><a href="${escapeHtml(content.button.href)}" style="display:inline-block;padding:13px 22px;font-size:16px;font-weight:600;color:#ffffff;text-decoration:none;">${escapeHtml(content.button.label)}</a></td></tr>
      </table>`);
  }
  if (content.secondary) {
    parts.push(paragraph(link(content.secondary.href, content.secondary.label)));
  }
  if (content.footnote) {
    parts.push(
      `<p style="margin:0 0 8px;font-size:14px;line-height:1.55;color:#52606d;">${multiline(content.footnote)}</p>`,
    );
  }

  return `<!doctype html>
<html lang="${locale}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="color-scheme" content="light">
  <title>${escapeHtml(content.subject)}</title>
</head>
<body style="margin:0;padding:0;background:#eef1f3;${FONT}">
  <div style="display:none;max-height:0;overflow:hidden;">${escapeHtml((content.paragraphs[0] ?? '').slice(0, 140))}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef1f3;">
    <tr><td style="padding:24px 12px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:12px;overflow:hidden;">
        <tr>
          <td style="padding:16px 28px;background:${GREEN};">
            <table role="presentation" cellpadding="0" cellspacing="0"><tr>
              <td style="padding-right:12px;"><img src="${site}${escapeHtml(brandLogoPath() ?? '/brand/icon-192.png')}" width="36" height="36" alt="" style="display:block;border:0;border-radius:8px;"></td>
              <td style="${FONT}font-size:16px;font-weight:700;color:#ffffff;">${escapeHtml(brandName())}</td>
            </tr></table>
          </td>
        </tr>
        <tr>
          <td style="padding:28px 28px 16px;${FONT}">
            <h1 style="margin:0 0 18px;font-size:23px;line-height:1.3;font-weight:700;color:${accent};">${escapeHtml(content.title ?? content.subject)}</h1>
            ${parts.join('')}
          </td>
        </tr>
        <tr>
          <td style="padding:18px 28px 24px;border-top:1px solid #e6eaee;${FONT}font-size:14px;line-height:1.7;color:#52606d;">
            ${words.help}<br>
            <!--contact-->${contactHtml(DEFAULT_CONTACT)}<!--/contact--><br>
            ${link(`${site}/suivi`, words.track)} &nbsp; ${link(`${site}/aide`, words.aide)}${
              content.unsubscribe ? ` &nbsp; ${link(content.unsubscribe, words.leave)}` : ''
            }
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}
