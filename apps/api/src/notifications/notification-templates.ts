import { PAYMENT_STATUS_LABELS } from './labels.js';
import { publicSiteUrl } from '../common/public-site.js';

/**
 * Modèles de messages client (français, texte + HTML sobre).
 *
 * Les liens pointent vers le site public (suivi et reçu) : aucun compte n'est
 * nécessaire pour le destinataire.
 */

export type ShipmentForMessage = {
  id: string;
  trackingNumber: string;
  status: string;
  priority: string;
  description: string | null;
  price: number | null;
  currency: string;
  paymentStatus: string;
  quantity: number;
  expectedAt: Date | null;
  createdAt: Date;
  originCity: string | null;
  destinationCity: string | null;
  originAgencyName?: string | null;
  destinationAgencyName?: string | null;
  recipientName: string;
  recipientPhone: string;
  senderName: string;
};

export type ClientContact = {
  fullName: string;
  email: string | null;
  phone: string;
};

/**
 * Propriétaire du colis : l'adresse e-mail qui reçoit le reçu.
 *
 * Distincte du destinataire quand le déposant déclare que le colis lui
 * appartient et qu'il souhaite être notifié lui-même (cas fréquent : un
 * commerçant qui expédie à un client final).
 */
export type NotificationTarget = ClientContact & {
  /** `true` si le reçu doit être joint en PDF à l'e-mail. */
  attachReceipt?: boolean;
};

/**
 * Société destinataire du reçu joint (`shipmentEmail`).
 *
 * Les coordonnées imprimées dans le message viennent des Réglages du site
 * (`CONTACT_*`), pas de ces champs : ils ne servent qu'à décider de l'envoi.
 * Le type les rend donc facultatifs — les tests et les appels historiques
 * peuvent transmettre l'objet complet du réglage sans erreur.
 */
export type ReceiptOwner = Partial<ClientContact> & { attachReceipt?: boolean };

const SITE = publicSiteUrl();
const BRAND = 'NATAPHIL GLOBAL LOGISTICS';
const GREEN = '#024809';

/**
 * Coordonnées du pied de message.
 *
 * Le numéro était codé en dur (`+243 …`, indicatif de la RDC) : il ne
 * correspondait à aucune agence et le client rappelait dans le vide. Il se
 * règle maintenant par `CONTACT_PHONE`, comme le reste du site.
 */
const CONTACT_PHONE = process.env.CONTACT_PHONE ?? '+242 06 000 00 01';
const CONTACT_EMAIL =
  process.env.CONTACT_EMAIL ?? process.env.SUPPORT_EMAIL ?? 'contact@muanabitinda.site';
const CONTACT_ADDRESS =
  process.env.CONTACT_ADDRESS ?? 'Agence centrale, Brazzaville, Congo';
const CONTACT_PHONE_E164 = `+${CONTACT_PHONE.replace(/\D/g, '')}`;

const money = (amount: number | null, currency: string): string =>
  amount === null
    ? '—'
    : new Intl.NumberFormat('fr-FR', {
        style: 'currency',
        // Toute devise ISO connue est acceptée (le guichet facture en yuan,
        // dirham, naira…) ; une valeur inconnue retombe sur le dollar plutôt
        // que de faire échouer l'e-mail.
        currency: /^[A-Z]{3}$/.test(currency) ? currency : 'USD',
        maximumFractionDigits: 2,
      }).format(amount);

const date = (value: Date | null): string =>
  value
    ? new Intl.DateTimeFormat('fr-FR', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      }).format(value)
    : 'à confirmer';

const firstName = (fullName: string): string =>
  fullName.trim().split(/\s+/)[0] ?? fullName;

/** Petit gabarit HTML : une carte, le numéro de suivi, deux boutons. */
export function emailLayout(options: {
  title: string;
  intro: string;
  rows: { label: string; value: string }[];
  trackingNumber: string;
  receiptUrl: string;
  footer?: string;
  /** `true` pour afficher le QR code intégré (`cid:qr`) à côté du numéro. */
  withQr?: boolean;
}): string {
  const rows = options.rows
    .map(
      (row) => `
        <tr>
          <td style="padding:6px 0;color:#64748b;font-size:13px;">${row.label}</td>
          <td style="padding:6px 0;color:#14181f;font-size:13px;text-align:right;font-weight:600;">${row.value}</td>
        </tr>`,
    )
    .join('');

  return `<!doctype html>
<html lang="fr">
  <body style="margin:0;padding:24px;background:#f7f8fa;font-family:ui-sans-serif,system-ui,'Segoe UI',Arial,sans-serif;color:#14181f;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e3e7ec;border-radius:14px;">
      <tr>
        <td style="padding:22px 24px;border-bottom:1px solid #e3e7ec;">
          <p style="margin:0;font-size:15px;font-weight:700;color:${GREEN};">${BRAND}</p>
          <p style="margin:2px 0 0;font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#64748b;">Brazzaville &amp; Pointe-Noire</p>
        </td>
      </tr>
      <tr>
        <td style="padding:24px;">
          <h1 style="margin:0 0 10px;font-size:19px;line-height:1.3;">${options.title}</h1>
          <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#334155;">${options.intro}</p>

          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e3e7ec;border-radius:12px;margin-bottom:20px;">
            <tr>
              <td style="padding:14px 16px;vertical-align:middle;">
                <p style="margin:0 0 4px;font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#64748b;">Numéro de suivi</p>
                <p style="margin:0;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:18px;font-weight:700;letter-spacing:.04em;">${options.trackingNumber}</p>
                ${
                  options.withQr
                    ? '<p style="margin:8px 0 0;font-size:11px;line-height:1.5;color:#64748b;">Scannez le QR code avec votre téléphone pour ouvrir le suivi.</p>'
                    : ''
                }
              </td>
              ${
                options.withQr
                  ? `<td style="padding:12px 16px 12px 0;width:104px;text-align:right;vertical-align:middle;">
                       <img src="cid:qr" width="96" height="96" alt="QR code de suivi ${options.trackingNumber}"
                            style="display:block;border:0;width:96px;height:96px;" />
                     </td>`
                  : ''
              }
            </tr>
          </table>

          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #e3e7ec;border-bottom:1px solid #e3e7ec;">
            ${rows}
          </table>

          <p style="margin:22px 0 10px;">
            <a href="${SITE}/suivi?numero=${encodeURIComponent(options.trackingNumber)}"
               style="display:inline-block;background:${GREEN};color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;padding:11px 18px;border-radius:10px;">
              Suivre le colis
            </a>
            <a href="${options.receiptUrl}"
               style="display:inline-block;margin-left:8px;border:1px solid #e3e7ec;color:#14181f;text-decoration:none;font-size:14px;font-weight:600;padding:11px 18px;border-radius:10px;">
              Voir le reçu
            </a>
          </p>

          <p style="margin:18px 0 0;font-size:12px;line-height:1.6;color:#64748b;">
            ${options.footer ?? 'Conservez ce numéro : il suffit pour suivre votre colis à tout moment.'}
          </p>
        </td>
      </tr>
      <tr>
        <td style="padding:16px 24px;border-top:1px solid #e3e7ec;background:#fafbfc;">
          <p style="margin:0 0 6px;font-size:11px;color:#64748b;">
            ${BRAND} — fret international, dédouanement et livraison.<br />
            ${CONTACT_ADDRESS}
          </p>
          <p style="margin:0;font-size:11px;color:#64748b;">
            <a href="tel:${CONTACT_PHONE_E164}" style="color:${GREEN};text-decoration:none;">${CONTACT_PHONE}</a>
            &nbsp;·&nbsp;
            <a href="mailto:${CONTACT_EMAIL}" style="color:${GREEN};text-decoration:none;">${CONTACT_EMAIL}</a>
            &nbsp;·&nbsp;
            <a href="${SITE}/suivi" style="color:${GREEN};text-decoration:none;">Suivre un colis</a>
            &nbsp;·&nbsp;
            <a href="${SITE}/aide" style="color:${GREEN};text-decoration:none;">Aide</a>
          </p>
          <p style="margin:6px 0 0;font-size:10px;color:#94a3b8;">
            Vous recevez ce message parce que votre colis est suivi par ${BRAND}.
          </p>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

/** Spécificité du reçu joint : mention explicite dans le corps du message. */
export const RECEIPT_ATTACHMENT_NOTE =
  'Le reçu de dépôt est joint à cet e-mail au format PDF : conservez-le, il fait foi de dépôt et sert à retirer le colis.';

export function shipmentEmail(
  shipment: ShipmentForMessage,
  recipient: ClientContact,
  owner: ReceiptOwner = {},
) {
  const options = {
    attachReceipt: owner.attachReceipt === true,
  };
  const receiptUrl = `${SITE}/client/recu/${shipment.id}?tel=${encodeURIComponent(
    recipient.phone,
  )}`;

  const rows = [
    {
      label: 'Expéditeur',
      value: shipment.senderName,
    },
    {
      label: 'Trajet',
      value: `${shipment.originCity ?? '—'} → ${shipment.destinationCity ?? '—'}`,
    },
    {
      label: 'Contenu',
      value: shipment.description ?? `${shipment.quantity} colis`,
    },
    {
      label: 'Livraison prévue',
      value: date(shipment.expectedAt),
    },
    {
      label: 'Montant',
      value: `${money(shipment.price, shipment.currency)} · ${
        PAYMENT_STATUS_LABELS[shipment.paymentStatus] ?? shipment.paymentStatus
      }`,
    },
  ];

  const subject = `Votre colis ${shipment.trackingNumber} est enregistré — ${BRAND}`;
  const intro =
    `Bonjour ${firstName(recipient.fullName)}, ` +
    `votre colis a bien été enregistré dans nos dépôts. Voici les informations de suivi. ` +
    `Vous pouvez suivre son avancement à tout moment avec le numéro ci-dessous.`;

  const text = [
    `Bonjour ${recipient.fullName},`,
    '',
    `Votre colis ${shipment.trackingNumber} est enregistré.`,
    ...rows.map((row) => `${row.label} : ${row.value}`),
    '',
    `Suivi : ${SITE}/suivi?numero=${encodeURIComponent(shipment.trackingNumber)}`,
    `Reçu : ${receiptUrl}`,
    ...(options.attachReceipt
      ? ['', `Reçu PDF joint : ${shipment.trackingNumber}-recu.pdf`]
      : []),
    '',
    `${BRAND} — Brazzaville & Pointe-Noire · ${CONTACT_PHONE}`,
  ].join('\n');

  return {
    subject,
    text,
    html: emailLayout({
      title: 'Votre colis est enregistré ✅',
      intro,
      rows,
      trackingNumber: shipment.trackingNumber,
      receiptUrl,
      withQr: true,
      footer: options.attachReceipt
        ? `${RECEIPT_ATTACHMENT_NOTE} Une copie reste consultable et imprimable en ligne avec le bouton « Voir le reçu ».`
        : undefined,
    }),
  };
}

export function shipmentSms(shipment: ShipmentForMessage, recipient: ClientContact) {
  return (
    `${BRAND}: bonjour ${firstName(recipient.fullName)}, ` +
    `votre colis ${shipment.trackingNumber} est enregistré ` +
    `(${shipment.originCity ?? '—'} → ${shipment.destinationCity ?? '—'}). ` +
    `Suivi: ${SITE}/suivi?numero=${encodeURIComponent(shipment.trackingNumber)}`
  );
}

export function statusEmail(
  shipment: ShipmentForMessage,
  recipient: ClientContact,
  statusLabel: string,
) {
  const receiptUrl = `${SITE}/client/recu/${shipment.id}?tel=${encodeURIComponent(
    recipient.phone,
  )}`;

  const subject = `Colis ${shipment.trackingNumber} — ${statusLabel}`;
  const text = [
    `Bonjour ${recipient.fullName},`,
    '',
    `Le statut de votre colis ${shipment.trackingNumber} a changé : ${statusLabel}.`,
    '',
    `Suivi : ${SITE}/suivi?numero=${encodeURIComponent(shipment.trackingNumber)}`,
    `Reçu : ${receiptUrl}`,
    '',
    `${BRAND}`,
  ].join('\n');

  return {
    subject,
    text,
    html: emailLayout({
      title: `Colis ${shipment.trackingNumber} : ${statusLabel}`,
      intro: `Bonjour ${firstName(recipient.fullName)}, le statut de votre colis vient d'être mis à jour.`,
      rows: [
        { label: 'Nouveau statut', value: statusLabel },
        { label: 'Trajet', value: `${shipment.originCity ?? '—'} → ${shipment.destinationCity ?? '—'}` },
        { label: 'Livraison prévue', value: date(shipment.expectedAt) },
      ],
      trackingNumber: shipment.trackingNumber,
      receiptUrl,
      withQr: true,
    }),
  };
}

export function statusSms(
  shipment: ShipmentForMessage,
  recipient: ClientContact,
  statusLabel: string,
) {
  return `${BRAND}: votre colis ${shipment.trackingNumber} est maintenant « ${statusLabel} ». Suivi: ${SITE}/suivi?numero=${encodeURIComponent(shipment.trackingNumber)}`;
}


/* ------------------------------------------------------------------ *
 * Comptes : ouverture et identifiants                                 *
 * ------------------------------------------------------------------ *
 * Deux e-mails sans colis associé — même charte que les gabarits de
 * suivi, mais sans numéro de suivi ni reçu.
 */

function accountEmailLayout(options: {
  title: string;
  intro: string;
  rows: { label: string; value: string }[];
  button: { label: string; href: string };
}): string {
  const rows = options.rows
    .map(
      (row) => `
        <tr>
          <td style="padding:6px 0;color:#64748b;font-size:13px;">${row.label}</td>
          <td style="padding:6px 0;color:#14181f;font-size:13px;text-align:right;font-weight:600;">${row.value}</td>
        </tr>`,
    )
    .join('');

  return `<!doctype html>
<html lang="fr">
  <body style="margin:0;padding:24px;background:#f7f8fa;font-family:ui-sans-serif,system-ui,'Segoe UI',Arial,sans-serif;color:#14181f;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e3e7ec;border-radius:14px;">
      <tr>
        <td style="padding:22px 24px;border-bottom:1px solid #e3e7ec;">
          <p style="margin:0;font-size:15px;font-weight:700;color:${GREEN};">${BRAND}</p>
          <p style="margin:2px 0 0;font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#64748b;">Brazzaville &amp; Pointe-Noire</p>
        </td>
      </tr>
      <tr>
        <td style="padding:24px;">
          <h1 style="margin:0 0 10px;font-size:19px;line-height:1.3;">${options.title}</h1>
          <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#334155;">${options.intro}</p>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e3e7ec;border-radius:12px;margin-bottom:4px;">
            <tr>
              <td style="padding:14px 16px;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}</table>
              </td>
            </tr>
          </table>
          <p style="margin:18px 0 0;"><a href="${options.button.href}" style="display:inline-block;background:${GREEN};color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:10px 18px;border-radius:9px;">${options.button.label}</a></p>
        </td>
      </tr>
      <tr>
        <td style="padding:16px 24px;border-top:1px solid #e3e7ec;font-size:12px;color:#64748b;">
          Une question ? Contactez-nous : ${CONTACT_PHONE} · ${CONTACT_EMAIL}
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

/** Compte client créé : confirmation + identifiants de connexion. */
export function accountWelcomeEmail(options: {
  fullName: string;
  email: string;
  /** Code à saisir pour confirmer l'adresse (optionnel). */
  verificationCode?: string;
}): {
  subject: string;
  text: string;
  html: string;
} {
  const login = `${SITE}/login?espace=client`;
  const name = firstName(options.fullName);
  return {
    subject: 'Votre compte NATAPHIL est ouvert — vos identifiants',
    text: [
      `Bonjour ${name},`,
      '',
      'Votre compte client est créé. Vos identifiants :',
      `- Adresse e-mail : ${options.email}`,
      '- Mot de passe : celui choisi lors de l’inscription.',
      ...(options.verificationCode
        ? [
            '',
            `Code de vérification de votre adresse e-mail : ${options.verificationCode}`,
            'Valable 15 minutes — saisissez-le dans votre espace pour confirmer votre adresse.',
          ]
        : []),
      '',
      `Connexion : ${login}`,
      '',
      `${BRAND} — Brazzaville & Pointe-Noire`,
    ].join('\n'),
    html: accountEmailLayout({
      title: 'Bienvenue parmi nous !',
      intro: `Bonjour ${name}, votre compte client est créé. Voici vos identifiants de connexion.`,
      rows: [
        { label: 'Adresse e-mail', value: options.email },
        { label: 'Mot de passe', value: 'celui choisi à l’inscription' },
        ...(options.verificationCode
          ? [{ label: 'Code de vérification', value: options.verificationCode }]
          : []),
      ],
      button: { label: 'Ouvrir mon espace client', href: login },
    }),
  };
}

/** Membre d'équipe ajouté : coordonnées et identifiants initiaux. */
export function teamCredentialsEmail(options: {
  fullName: string;
  email: string;
  password: string;
}): {
  subject: string;
  text: string;
  html: string;
} {
  const login = `${SITE}/login?espace=personnel`;
  const name = firstName(options.fullName);
  return {
    subject: 'Vos identifiants NATAPHIL — accès équipe',
    text: [
      `Bonjour ${name},`,
      '',
      'Un compte équipe vient d’être ouvert pour vous :',
      `- Adresse e-mail : ${options.email}`,
      `- Mot de passe initial : ${options.password}`,
      '',
      `Connexion : ${login}`,
      '',
      'Gardez ce mot de passe confidentiel.',
      `${BRAND} — Brazzaville & Pointe-Noire`,
    ].join('\n'),
    html: accountEmailLayout({
      title: 'Votre accès équipe',
      intro: `Bonjour ${name}, un compte équipe vient d’être ouvert pour vous. Voici vos identifiants.`,
      rows: [
        { label: 'Adresse e-mail', value: options.email },
        { label: 'Mot de passe initial', value: options.password },
      ],
      button: { label: 'Ouvrir mon espace', href: login },
    }),
  };
}


// ────────────────────────────────── boutique : commandes et fournisseurs

/**
 * Justificatif de commande boutique : résumé complet dans le corps **et**
 * le PDF de la commande en pièce jointe (`attachments` côté envoi).
 */
export function orderJustificationEmail(options: {
  reference: string;
  customerName: string;
  vendorName: string | null;
  lines: { name: string; quantity: number; lineTotalCents: number }[];
  subtotalCents: number;
  deliveryCents: number;
  totalCents: number;
  currency: string;
  note?: string | null;
  pickup?: string | null;
}): { subject: string; text: string; html: string } {
  const list = options.lines
    .map((line) => `${line.quantity} × ${line.name} — ${money(line.lineTotalCents, options.currency)}`)
    .join('\n');
  const rows = [
    ...options.lines.map((line) => ({
      label: `${line.quantity} × ${line.name}`,
      value: money(line.lineTotalCents, options.currency),
    })),
    { label: 'Sous-total', value: money(options.subtotalCents, options.currency) },
    ...(options.deliveryCents > 0
      ? [{ label: 'Livraison', value: money(options.deliveryCents, options.currency) }]
      : []),
    { label: 'Total', value: money(options.totalCents, options.currency) },
    { label: 'Référence', value: options.reference },
    ...(options.pickup ? [{ label: 'Retrait', value: options.pickup }] : []),
  ];
  return {
    subject: `Commande ${options.reference} enregistrée — justificatif`,
    text: [
      `Bonjour ${firstName(options.customerName)},`,
      '',
      'Votre commande est enregistrée. Justificatif :',
      list,
      '',
      `Sous-total : ${money(options.subtotalCents, options.currency)}`,
      options.deliveryCents > 0
        ? `Livraison : ${money(options.deliveryCents, options.currency)}`
        : 'Livraison : calculée selon la marchandise',
      `Total : ${money(options.totalCents, options.currency)}`,
      `Référence : ${options.reference}`,
      options.pickup ? `Retrait : ${options.pickup}` : '',
      options.note ? `Précision : ${options.note}` : '',
      '',
      'Le justificatif PDF est joint à cet e-mail.',
      '',
      `${BRAND} — Brazzaville & Pointe-Noire`,
    ]
      .filter((line) => line !== '')
      .join('\n'),
    html: accountEmailLayout({
      title: 'Votre commande est enregistrée',
      intro: `Bonjour ${firstName(options.customerName)}, voici le justificatif de votre commande${options.vendorName ? ` chez ${options.vendorName}` : ''}. Le PDF est joint à cet e-mail.`,
      rows,
      button: { label: 'Suivre ma commande', href: `${SITE}/suivi` },
    }),
  };
}

/** Nouvelle commande : alerte au fournisseur (vendeur) de la boutique. */
export function newOrderVendorEmail(options: {
  reference: string;
  vendorName: string;
  customerName: string;
  itemCount: number;
  totalCents: number;
  currency: string;
}): { subject: string; text: string; html: string } {
  const backoffice = `${SITE}/fournisseur/commandes`;
  return {
    subject: `Nouvelle commande ${options.reference} — ${options.vendorName}`,
    text: [
      `Bonjour ${firstName(options.vendorName)},`,
      '',
      'Une nouvelle commande vient d’être passée dans votre boutique :',
      `- Client : ${options.customerName}`,
      `- Articles : ${options.itemCount}`,
      `- Total : ${money(options.totalCents, options.currency)}`,
      `- Référence : ${options.reference}`,
      '',
      'Préparez les articles : le client est prévenu à chaque changement d’état.',
      '',
      `${BRAND} — Brazzaville & Pointe-Noire`,
    ].join('\n'),
    html: accountEmailLayout({
      title: 'Nouvelle commande à préparer',
      intro: `La commande ${options.reference} vient d’être passée dans votre boutique.`,
      rows: [
        { label: 'Client', value: options.customerName },
        { label: 'Articles', value: String(options.itemCount) },
        { label: 'Total', value: money(options.totalCents, options.currency) },
        { label: 'Référence', value: options.reference },
      ],
      button: { label: 'Ouvrir mes commandes', href: backoffice },
    }),
  };
}

/** Accusé de réception à l'ouverture d'une boutique. */
export function shopReceivedEmail(options: {
  name: string;
  approved: boolean;
}): { subject: string; text: string; html: string } {
  const intro = options.approved
    ? `Votre boutique « ${options.name} » est ouverte. Ajoutez vos articles pour commencer à vendre.`
    : `Nous avons bien reçu votre boutique « ${options.name} ». Préparez vos articles dès maintenant : ils seront visibles après la validation, que nous vous annoncerons par e-mail.`;
  const link = `${SITE}/fournisseur/produits`;
  return {
    subject: options.approved
      ? `Votre boutique « ${options.name} » est ouverte`
      : `Votre boutique « ${options.name} » est bien enregistrée`,
    text: ['Bonjour,', '', intro, '', link, '', `${BRAND} — Brazzaville & Pointe-Noire`].join('\n'),
    html: accountEmailLayout({
      title: options.approved ? 'Boutique ouverte' : 'Boutique enregistrée',
      intro,
      rows: [{ label: 'Boutique', value: options.name }],
      button: { label: 'Ajouter mes articles', href: link },
    }),
  };
}

/** Décision de la direction sur une boutique (validation ou suspension). */
export function shopReviewEmail(options: {
  name: string;
  approved: boolean;
  note?: string | null;
}): { subject: string; text: string; html: string } {
  const link = options.approved ? `${SITE}/boutique` : `${SITE}/fournisseur`;
  return {
    subject: options.approved
      ? `Votre boutique « ${options.name} » est validée`
      : `Votre boutique « ${options.name} » est suspendue`,
    text: [
      'Bonjour,',
      '',
      options.approved
        ? `Bonne nouvelle : votre boutique « ${options.name} » est validée et visible sur la place de marché.`
        : `Votre boutique « ${options.name} » est suspendue et n’est plus visible.`,
      options.note ? `Motif : ${options.note}` : '',
      '',
      `${BRAND} — Brazzaville & Pointe-Noire`,
    ]
      .filter((line) => line !== '')
      .join('\n'),
    html: accountEmailLayout({
      title: options.approved ? 'Boutique validée' : 'Boutique suspendue',
      intro: options.approved
        ? `Votre boutique « ${options.name} » est validée et visible sur la place de marché.`
        : `Votre boutique « ${options.name} » est suspendue et n’est plus visible.`,
      rows: [
        { label: 'Boutique', value: options.name },
        ...(options.note ? [{ label: 'Motif', value: options.note }] : []),
      ],
      button: { label: options.approved ? 'Voir ma boutique' : 'Ouvrir mon espace', href: link },
    }),
  };
}

/** Résultat d'un paiement d'abonnement validé ou refusé par l'administration. */
export function subscriptionResultEmail(options: {
  shopName: string;
  approved: boolean;
  paidUntil?: string;
  amountCents: number;
  currency: string;
  reference?: string;
}): { subject: string; text: string; html: string } {
  const link = `${SITE}/fournisseur/reglages`;
  return {
    subject: options.approved
      ? 'Paiement d’abonnement validé'
      : 'Paiement d’abonnement refusé',
    text: [
      'Bonjour,',
      '',
      options.approved
        ? `Paiement reçu et validé pour « ${options.shopName} ». Abonnement à jour jusqu’au ${options.paidUntil ?? '—'}.`
        : `Le paiement d’abonnement de « ${options.shopName} » a été refusé par l’administration. Déposez une nouvelle référence depuis vos réglages.`,
      options.reference ? `Référence : ${options.reference}` : '',
      `Montant : ${money(options.amountCents, options.currency)}`,
      '',
      `${BRAND} — Brazzaville & Pointe-Noire`,
    ]
      .filter((line) => line !== '')
      .join('\n'),
    html: accountEmailLayout({
      title: options.approved ? 'Abonnement à jour' : 'Paiement refusé',
      intro: options.approved
        ? `Votre abonnement boutique est à jour jusqu’au ${options.paidUntil ?? '—'}.`
        : 'Votre paiement d’abonnement a été refusé. Vous pouvez renvoyer une référence depuis vos réglages.',
      rows: [
        { label: 'Boutique', value: options.shopName },
        { label: 'Montant', value: money(options.amountCents, options.currency) },
        ...(options.reference ? [{ label: 'Référence', value: options.reference }] : []),
        ...(options.approved && options.paidUntil
          ? [{ label: 'Valable jusqu’au', value: options.paidUntil }]
          : []),
      ],
      button: { label: 'Ouvrir mes réglages', href: link },
    }),
  };
}

/** Rappel d'abonnement : bientôt dû, dû, ou vitrine fermée. */
export function subscriptionReminderEmail(options: {
  shopName: string;
  stage: 'soon' | 'due' | 'closed';
  dueOn: string;
  closesOn: string | null;
  amountCents: number;
  currency: string;
}): { subject: string; text: string; html: string } {
  const day = (iso: string) => iso.split('-').reverse().join('/');
  const amount = money(options.amountCents, options.currency);
  const [title, intro] = {
    soon: [
      `Abonnement à régler le ${day(options.dueOn)}`,
      `L’abonnement de « ${options.shopName} » arrive à échéance le ${day(options.dueOn)}.`,
    ],
    due: [
      'Abonnement à régler',
      `L’abonnement de « ${options.shopName} » est arrivé à échéance.${
        options.closesOn ? ` Sans paiement, la vitrine fermera après le ${day(options.closesOn)}.` : ''
      }`,
    ],
    closed: [
      'Votre vitrine est fermée',
      `L’abonnement de « ${options.shopName} » n’est pas réglé : la vitrine n’est plus visible. Elle rouvre dès le paiement, avec tous vos articles.`,
    ],
  }[options.stage];
  const link = `${SITE}/fournisseur/reglages`;
  return {
    subject: title,
    text: ['Bonjour,', '', intro, `Montant : ${amount}`, `Payer : ${link}`, '', BRAND].join('\n'),
    html: accountEmailLayout({
      title,
      intro,
      rows: [
        { label: 'Boutique', value: options.shopName },
        { label: 'Montant', value: amount },
      ],
      button: { label: 'Payer mon abonnement', href: link },
    }),
  };
}

/** Invitation d'un membre d'équipe : code d'accès de première connexion. */
export function vendorInviteEmail(options: {
  fullName: string;
  vendorName: string;
  code: string;
  expiresAt: string;
}): { subject: string; text: string; html: string } {
  const login = `${SITE}/login?espace=client&next=/fournisseur`;
  const name = firstName(options.fullName) || 'Bonjour';
  return {
    subject: `Invitation à l’équipe « ${options.vendorName} » — votre code`,
    text: [
      `Bonjour ${name},`,
      '',
      `Vous êtes invité à rejoindre l’équipe de la boutique « ${options.vendorName} ».`,
      `- Votre code d’accès : ${options.code}`,
      `- Valable jusqu’au : ${options.expiresAt.slice(0, 10)}`,
      '',
      `Connexion : ${login}`,
      'À la première connexion, le code servira de mot de passe initial.',
      '',
      `${BRAND} — Brazzaville & Pointe-Noire`,
    ].join('\n'),
    html: accountEmailLayout({
      title: 'Invitation à une boutique',
      intro: `Vous êtes invité à rejoindre l’équipe de la boutique « ${options.vendorName} ». Voici votre code d’accès.`,
      rows: [
        { label: 'Boutique', value: options.vendorName },
        { label: 'Code d’accès', value: options.code },
        { label: 'Valable jusqu’au', value: options.expiresAt.slice(0, 10) },
      ],
      button: { label: 'Ouvrir l’espace fournisseur', href: login },
    }),
  };
}

/** Code de vérification d'adresse e-mail (renvoi manuel). */
export function emailVerificationCodeEmail(options: {
  fullName: string;
  code: string;
}): { subject: string; text: string; html: string } {
  const name = firstName(options.fullName);
  return {
    subject: 'Code de vérification de votre adresse e-mail',
    text: [
      `Bonjour ${name},`,
      '',
      `Code de vérification : ${options.code}`,
      'Valable 15 minutes. Saisissez-le dans votre espace pour confirmer votre adresse.',
      '',
      `${BRAND} — Brazzaville & Pointe-Noire`,
    ].join('\n'),
    html: accountEmailLayout({
      title: 'Vérifiez votre adresse e-mail',
      intro: `Bonjour ${name}, saisissez ce code pour confirmer votre adresse e-mail.`,
      rows: [
        { label: 'Code de vérification', value: options.code },
        { label: 'Valable', value: '15 minutes' },
      ],
      button: { label: 'Ouvrir mon espace', href: `${SITE}/login?espace=client` },
    }),
  };
}

/** Paiement Mobile Money demandé : le client valide sur son téléphone. */
export function paymentRequestEmail(options: {
  reference: string;
  message?: string | null;
  ussdCode?: string | null;
}): { subject: string; text: string; html: string } {
  const lines = [
    'Bonjour,',
    '',
    `Votre commande ${options.reference} attend un paiement Mobile Money (MTN MoMo ou Airtel Money).`,
    options.message ? `Instruction : ${options.message}` : 'Validez la demande affichée sur votre téléphone (code PIN).',
    options.ussdCode ? `Code USSD de repli : ${options.ussdCode}` : '',
    '',
    'Dès le paiement confirmé, votre justificatif part par e-mail et la boutique prépare la commande.',
    '',
    `${BRAND} — Brazzaville & Pointe-Noire`,
  ].filter((line) => line !== '');
  return {
    subject: `Paiement en attente — commande ${options.reference}`,
    text: lines.join('\n'),
    html: accountEmailLayout({
      title: 'Validez votre paiement',
      intro: `La commande ${options.reference} attend votre validation Mobile Money sur votre téléphone.`,
      rows: [
        { label: 'Référence', value: options.reference },
        ...(options.ussdCode ? [{ label: 'Code USSD', value: options.ussdCode }] : []),
      ],
      button: { label: 'Voir l’état de ma commande', href: `${SITE}/suivi` },
    }),
  };
}

/** Paiement échoué ou expiré : la commande n'est pas préparée. */
export function paymentFailedEmail(options: {
  reference: string;
  reason?: string | null;
}): { subject: string; text: string; html: string } {
  return {
    subject: `Paiement non reçu — commande ${options.reference}`,
    text: [
      'Bonjour,',
      '',
      `Le paiement Mobile Money de la commande ${options.reference} n’a pas abouti${
        options.reason ? ` (${options.reason})` : ''
      }.`,
      'La commande n’entre pas en préparation : repassez-la en choisissant le paiement au retrait, ou réessayez le Mobile Money.',
      '',
      `${BRAND} — Brazzaville & Pointe-Noire`,
    ].join('\n'),
    html: accountEmailLayout({
      title: 'Paiement non reçu',
      intro: `Le paiement de la commande ${options.reference} n’a pas abouti. La commande reste hors préparation tant qu’elle n’est pas payée.`,
      rows: [
        { label: 'Référence', value: options.reference },
        ...(options.reason ? [{ label: 'Motif', value: options.reason }] : []),
      ],
      button: { label: 'Reprendre mes achats', href: `${SITE}/boutique` },
    }),
  };
}
