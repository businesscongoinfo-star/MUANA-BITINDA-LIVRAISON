import { PAYMENT_STATUS_LABELS } from './labels.js';
import { composeMail, type Mail } from './mail-layout.js';
import { publicSiteUrl } from '../common/public-site.js';
import { brandName, brandShort } from '../common/brand.js';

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

/** Montant en unités entières (colis, retraits) ; un prix boutique est en centimes. */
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

const moneyCents = (cents: number, currency: string): string => money(cents / 100, currency);

const date = (value: Date | null): string =>
  value
    ? new Intl.DateTimeFormat('fr-FR', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      }).format(value)
    : 'à confirmer';

/** `2026-12-31…` → `31/12/2026`. */
const day = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/');

const firstName = (fullName: string): string =>
  fullName.trim().split(/\s+/)[0] ?? fullName;

const trackingUrl = (trackingNumber: string) =>
  `${SITE}/suivi?numero=${encodeURIComponent(trackingNumber)}`;

const trackingCode = (trackingNumber: string) => ({
  label: 'Numéro de suivi',
  value: trackingNumber,
  hint: 'Scannez le QR code avec votre téléphone pour ouvrir le suivi.',
  qr: true,
});

const receiptUrl = (shipment: ShipmentForMessage, recipient: ClientContact) =>
  `${SITE}/client/recu/${shipment.id}?tel=${encodeURIComponent(recipient.phone)}`;

/** Spécificité du reçu joint : mention explicite dans le corps du message. */
export const RECEIPT_ATTACHMENT_NOTE =
  'Le reçu de dépôt est joint à cet e-mail au format PDF : conservez-le, il fait foi de dépôt et sert à retirer le colis.';

export function shipmentEmail(
  shipment: ShipmentForMessage,
  recipient: ClientContact,
  owner: ReceiptOwner = {},
): Mail {
  return composeMail({
    subject: `Votre colis ${shipment.trackingNumber} est enregistré`,
    title: 'Votre colis est enregistré',
    to: recipient.fullName,
    paragraphs: [
      'Votre colis a bien été enregistré dans nos dépôts. Son avancement se suit à tout moment avec le numéro ci-dessous.',
    ],
    code: trackingCode(shipment.trackingNumber),
    rows: [
      { label: 'Expéditeur', value: shipment.senderName },
      {
        label: 'Trajet',
        value: `${shipment.originCity ?? '—'} → ${shipment.destinationCity ?? '—'}`,
      },
      { label: 'Contenu', value: shipment.description ?? `${shipment.quantity} colis` },
      { label: 'Livraison prévue', value: date(shipment.expectedAt) },
      {
        label: 'Montant',
        value: `${money(shipment.price, shipment.currency)} (${(
          PAYMENT_STATUS_LABELS[shipment.paymentStatus] ?? shipment.paymentStatus
        ).toLowerCase()})`,
        strong: true,
      },
    ],
    button: { label: 'Suivre le colis', href: trackingUrl(shipment.trackingNumber) },
    secondary: { label: 'Voir le reçu', href: receiptUrl(shipment, recipient) },
    footnote: owner.attachReceipt
      ? `${RECEIPT_ATTACHMENT_NOTE}\nReçu PDF joint : ${shipment.trackingNumber}-recu.pdf`
      : 'Conservez ce numéro : il suffit pour suivre votre colis.',
  });
}

export function shipmentSms(shipment: ShipmentForMessage, recipient: ClientContact) {
  return (
    `${brandName()}: bonjour ${firstName(recipient.fullName)}, ` +
    `votre colis ${shipment.trackingNumber} est enregistré ` +
    `(${shipment.originCity ?? '—'} → ${shipment.destinationCity ?? '—'}). ` +
    `Suivi: ${SITE}/suivi?numero=${encodeURIComponent(shipment.trackingNumber)}`
  );
}

export function statusEmail(
  shipment: ShipmentForMessage,
  recipient: ClientContact,
  statusLabel: string,
): Mail {
  return composeMail({
    subject: `Colis ${shipment.trackingNumber} : ${statusLabel}`,
    title: statusLabel,
    to: recipient.fullName,
    paragraphs: ['Le statut de votre colis vient d’être mis à jour.'],
    code: trackingCode(shipment.trackingNumber),
    rows: [
      { label: 'Nouveau statut', value: statusLabel, strong: true },
      {
        label: 'Trajet',
        value: `${shipment.originCity ?? '—'} → ${shipment.destinationCity ?? '—'}`,
      },
      { label: 'Livraison prévue', value: date(shipment.expectedAt) },
    ],
    button: { label: 'Suivre le colis', href: trackingUrl(shipment.trackingNumber) },
    secondary: { label: 'Voir le reçu', href: receiptUrl(shipment, recipient) },
  });
}

export function statusSms(
  shipment: ShipmentForMessage,
  recipient: ClientContact,
  statusLabel: string,
) {
  return `${brandName()}: votre colis ${shipment.trackingNumber} est maintenant « ${statusLabel} ». Suivi: ${SITE}/suivi?numero=${encodeURIComponent(shipment.trackingNumber)}`;
}

/** Étape de transit : le texte de la file, mis en page. */
export function eventEmail(entry: {
  subject: string | null;
  body: string | null;
  trackingNumber: string;
  label: string;
}): Mail {
  // Le corps commence par « Bonjour … » et finit par le lien et la signature,
  // que la mise en page apporte déjà.
  const [hello, ...lines] = (entry.body ?? '').split('\n').filter((line) => line.trim());
  return composeMail({
    subject: entry.subject ?? `Colis ${entry.trackingNumber}`,
    title: entry.label,
    to: hello?.replace(/^Bonjour\s*|,$/g, '') ?? '',
    paragraphs: lines.filter((line) => line !== brandName() && !/^Suivi\s*:/.test(line)),
    code: trackingCode(entry.trackingNumber),
    button: { label: 'Suivre le colis', href: trackingUrl(entry.trackingNumber) },
  });
}

// ─────────────────────────────────────────────────────────────── comptes

/** Compte client créé : confirmation et code de vérification. */
export function accountWelcomeEmail(options: {
  fullName: string;
  email: string;
  /** Code à saisir pour confirmer l'adresse (optionnel). */
  verificationCode?: string;
}): Mail {
  return composeMail({
    subject: `Votre compte ${brandShort()} est ouvert : vos identifiants`,
    title: `Bienvenue chez ${brandShort()}`,
    to: options.fullName,
    paragraphs: ['Votre compte client est créé. Vous y retrouvez vos colis, vos commandes et vos reçus.'],
    code: options.verificationCode
      ? {
          label: 'Code de vérification',
          value: options.verificationCode,
          hint: 'Valable 15 minutes. Saisissez-le dans votre espace pour confirmer votre adresse.',
        }
      : undefined,
    rows: [
      { label: 'Adresse e-mail', value: options.email },
      { label: 'Mot de passe', value: 'celui choisi à l’inscription' },
    ],
    button: { label: 'Ouvrir mon espace client', href: `${SITE}/login?espace=client` },
  });
}

/** Compte supprimé par son titulaire : confirmation, et alerte si ce n'est pas lui. */
export function accountDeletedEmail(): Mail {
  return composeMail({
    subject: `Votre compte ${brandShort()} est supprimé`,
    title: 'Compte supprimé',
    paragraphs: [
      'Votre compte client et vos coordonnées de connexion sont effacés.',
      'Les dossiers de vos colis et vos factures sont gardés le temps imposé par la loi.',
    ],
    footnote: 'Vous n’avez rien demandé ? Répondez vite à cet e-mail.',
  });
}

/** Membre d'équipe ajouté : coordonnées et identifiants initiaux. */
export function teamCredentialsEmail(options: {
  fullName: string;
  email: string;
  password: string;
}): Mail {
  return composeMail({
    subject: `Vos identifiants ${brandShort()} : accès équipe`,
    title: 'Votre accès équipe',
    to: options.fullName,
    paragraphs: ['Un compte équipe vient d’être ouvert pour vous. Voici vos identifiants.'],
    rows: [
      { label: 'Adresse e-mail', value: options.email },
      { label: 'Mot de passe initial', value: options.password },
    ],
    button: { label: 'Ouvrir mon espace', href: `${SITE}/login?espace=personnel` },
    footnote:
      'Gardez ce mot de passe pour vous et changez-le dès la première connexion, depuis votre profil.',
  });
}

/** Code de vérification d'adresse e-mail (renvoi manuel). */
export function emailVerificationCodeEmail(options: { fullName: string; code: string }): Mail {
  return composeMail({
    subject: 'Code de vérification de votre adresse e-mail',
    title: 'Vérifiez votre adresse e-mail',
    to: options.fullName,
    paragraphs: ['Saisissez ce code dans votre espace pour confirmer votre adresse e-mail.'],
    code: { label: 'Code de vérification', value: options.code, hint: 'Valable 15 minutes.' },
    button: { label: 'Ouvrir mon espace', href: `${SITE}/login?espace=client` },
    footnote: 'Vous n’avez rien demandé ? Ignorez ce message.',
  });
}

// ─────────────────────────────────────────────────────────────── boutiques

/** Nouvelle commande : ce que cette boutique, et elle seule, doit préparer. */
export function newOrderVendorEmail(options: {
  reference: string;
  vendorName: string;
  customerName: string;
  lines: { name: string; quantity: number; lineTotalCents: number }[];
  currency: string;
  /** `true` : déjà payée en ligne ; sinon à encaisser au retrait. */
  paid: boolean;
  note?: string | null;
}): Mail {
  const total = options.lines.reduce((sum, line) => sum + line.lineTotalCents, 0);
  return composeMail({
    subject: `Nouvelle commande ${options.reference} : ${options.vendorName}`,
    title: 'Nouvelle commande à préparer',
    paragraphs: [
      `${options.customerName} vient de commander dans votre boutique. ${
        options.paid ? 'Le paiement est reçu.' : 'Le client paie au retrait.'
      }`,
      'Préparez les articles, puis indiquez « Prête » dans vos commandes : l’équipe s’occupe de la remise au client.',
    ],
    rows: [
      ...options.lines.map((line) => ({
        label: `${line.quantity} × ${line.name}`,
        value: moneyCents(line.lineTotalCents, options.currency),
      })),
      { label: 'Total', value: moneyCents(total, options.currency), strong: true },
      ...(options.note ? [{ label: 'Précision du client', value: options.note }] : []),
    ],
    button: { label: 'Ouvrir mes commandes', href: `${SITE}/fournisseur/commandes` },
  });
}

/** Commande annulée : la boutique arrête la préparation. */
export function orderCancelledVendorEmail(options: { reference: string }): Mail {
  return composeMail({
    subject: `Commande ${options.reference} annulée`,
    title: 'Commande annulée',
    paragraphs: [
      `La commande ${options.reference} est annulée. Ne la préparez pas : le stock réservé vous est rendu.`,
    ],
    button: { label: 'Ouvrir mes commandes', href: `${SITE}/fournisseur/commandes` },
    tone: 'warning',
  });
}

/** Stock bas ou épuisé après une vente. */
export function lowStockEmail(options: { products: { name: string; stock: number }[] }): Mail {
  const out = options.products.some((product) => product.stock <= 0);
  return composeMail({
    subject: out ? 'Un article de votre boutique est épuisé' : 'Stock bas dans votre boutique',
    title: out ? 'Article épuisé' : 'Stock bas',
    paragraphs: [
      out
        ? 'Un article épuisé ne peut plus être commandé. Mettez le stock à jour dès le réassort.'
        : 'Pensez au réassort avant que ces articles ne soient plus en vente.',
    ],
    rows: options.products.map((product) => ({
      label: product.name,
      value: product.stock <= 0 ? 'épuisé' : `${product.stock} en stock`,
    })),
    button: { label: 'Mettre le stock à jour', href: `${SITE}/fournisseur/produits` },
    tone: 'warning',
  });
}

/** Accusé de réception à l'ouverture d'une boutique. */
export function shopReceivedEmail(options: { name: string; approved: boolean }): Mail {
  return composeMail({
    subject: options.approved
      ? `Votre boutique « ${options.name} » est ouverte`
      : `Votre boutique « ${options.name} » est bien enregistrée`,
    title: options.approved ? 'Votre boutique est ouverte' : 'Votre boutique est enregistrée',
    paragraphs: options.approved
      ? [`« ${options.name} » est ouverte. Ajoutez vos articles pour commencer à vendre.`]
      : [
          `Nous avons bien reçu « ${options.name} ». L’équipe la valide, puis vous l’annonce par e-mail.`,
          'Préparez vos articles dès maintenant : ils seront visibles après la validation.',
        ],
    button: { label: 'Ajouter mes articles', href: `${SITE}/fournisseur/produits` },
  });
}

/** Décision de la direction sur une boutique (validation ou suspension). */
export function shopReviewEmail(options: {
  name: string;
  approved: boolean;
  note?: string | null;
}): Mail {
  return composeMail({
    subject: options.approved
      ? `Votre boutique « ${options.name} » est validée`
      : `Votre boutique « ${options.name} » est suspendue`,
    title: options.approved ? 'Votre boutique est validée' : 'Votre boutique est suspendue',
    paragraphs: [
      options.approved
        ? `Bonne nouvelle : « ${options.name} » est validée et visible sur la place de marché.`
        : `« ${options.name} » est suspendue et n’est plus visible. Répondez à ce message pour en parler avec l’équipe.`,
    ],
    rows: options.note ? [{ label: 'Motif', value: options.note }] : [],
    button: options.approved
      ? { label: 'Voir la place de marché', href: `${SITE}/boutique` }
      : { label: 'Ouvrir mon espace', href: `${SITE}/fournisseur` },
    tone: options.approved ? 'normal' : 'warning',
  });
}

/** Résultat d'un paiement d'abonnement validé ou refusé par l'administration. */
export function subscriptionResultEmail(options: {
  shopName: string;
  approved: boolean;
  paidUntil?: string;
  amountCents: number;
  currency: string;
  reference?: string;
}): Mail {
  return composeMail({
    subject: options.approved ? 'Paiement d’abonnement validé' : 'Paiement d’abonnement refusé',
    title: options.approved ? 'Abonnement à jour' : 'Paiement refusé',
    paragraphs: [
      options.approved
        ? `Le paiement de « ${options.shopName} » est reçu. Merci !`
        : `Le paiement d’abonnement de « ${options.shopName} » a été refusé. Vous pouvez envoyer une nouvelle référence depuis vos réglages.`,
    ],
    rows: [
      ...(options.reference ? [{ label: 'Référence', value: options.reference }] : []),
      ...(options.approved && options.paidUntil
        ? [{ label: 'Valable jusqu’au', value: day(options.paidUntil) }]
        : []),
      { label: 'Montant', value: moneyCents(options.amountCents, options.currency), strong: true },
    ],
    button: { label: 'Ouvrir mes réglages', href: `${SITE}/fournisseur/reglages` },
    tone: options.approved ? 'normal' : 'warning',
  });
}

/** Rappel d'abonnement : bientôt dû, dû, ou vitrine fermée. */
export function subscriptionReminderEmail(options: {
  shopName: string;
  stage: 'soon' | 'due' | 'closed';
  dueOn: string;
  closesOn: string | null;
  amountCents: number;
  currency: string;
}): Mail {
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
  return composeMail({
    subject: title,
    paragraphs: [intro],
    rows: [
      { label: 'Montant', value: moneyCents(options.amountCents, options.currency), strong: true },
    ],
    button: { label: 'Payer mon abonnement', href: `${SITE}/fournisseur/reglages` },
    tone: options.stage === 'soon' ? 'normal' : 'warning',
  });
}

/** Invitation d'un membre d'équipe : code de première connexion. */
export function vendorInviteEmail(options: {
  fullName: string;
  vendorName: string;
  code: string;
  expiresAt: string;
}): Mail {
  return composeMail({
    subject: `Invitation à l’équipe « ${options.vendorName} » : votre code`,
    title: `Rejoignez l’équipe de ${options.vendorName}`,
    to: options.fullName,
    paragraphs: [
      `Vous êtes invité à rejoindre l’équipe de la boutique « ${options.vendorName} ».`,
      'Ouvrez le lien, saisissez votre adresse e-mail et ce code, puis choisissez votre mot de passe.',
    ],
    code: {
      label: 'Votre code d’accès',
      value: options.code,
      hint: `Valable jusqu’au ${day(options.expiresAt)}, une seule fois.`,
    },
    button: { label: 'Activer mon accès', href: `${SITE}/acces-boutique` },
  });
}

type PayoutMail = { amount: number; currency: string; target: string };

const payoutRows = (options: PayoutMail) => [
  { label: 'Versé sur', value: options.target },
  { label: 'Montant', value: money(options.amount, options.currency), strong: true },
];

/** Avancement d'un retrait, pour la boutique qui l'a demandé. */
export function payoutVendorEmail(
  options: PayoutMail & {
    status: 'REQUESTED' | 'PAID' | 'FAILED' | 'REFUSED';
    reference?: string | null;
    note?: string | null;
    /** Espace du titulaire ; par défaut celui de la boutique. */
    path?: string;
  },
): Mail {
  const amount = money(options.amount, options.currency);
  const [subject, intro] = {
    REQUESTED: [
      `Demande de retrait reçue : ${amount}`,
      'Votre demande est enregistrée. L’équipe la vérifie, puis vous prévient dès le versement.',
    ],
    PAID: [`Retrait versé : ${amount}`, 'Votre argent est parti vers le compte indiqué.'],
    FAILED: [
      `Retrait non abouti : ${amount}`,
      'Le versement n’a pas pu se faire. Le montant est revenu dans votre solde : vérifiez le numéro, puis refaites la demande.',
    ],
    REFUSED: [
      `Demande de retrait refusée : ${amount}`,
      'L’équipe n’a pas validé cette demande. Le montant est revenu dans votre solde.',
    ],
  }[options.status];
  return composeMail({
    subject,
    paragraphs: [intro],
    rows: [
      ...payoutRows(options),
      ...(options.reference ? [{ label: 'Référence', value: options.reference }] : []),
      ...(options.note ? [{ label: 'Motif', value: options.note }] : []),
    ],
    button: { label: 'Voir mon portefeuille', href: `${SITE}${options.path ?? '/fournisseur/portefeuille'}` },
    tone: options.status === 'FAILED' || options.status === 'REFUSED' ? 'warning' : 'normal',
  });
}

// ──────────────────────────────────────────────────────────────── équipe

/** Boutique à valider. */
export function shopToReviewEmail(options: {
  name: string;
  contactName: string;
  phone: string;
  city: string;
}): Mail {
  return composeMail({
    subject: `Boutique à valider : ${options.name}`,
    title: 'Une boutique attend votre validation',
    paragraphs: ['Elle reste invisible des clients tant que vous ne l’avez pas validée.'],
    rows: [
      { label: 'Boutique', value: options.name, strong: true },
      ...(options.contactName ? [{ label: 'Responsable', value: options.contactName }] : []),
      ...(options.phone ? [{ label: 'Téléphone', value: options.phone }] : []),
      ...(options.city ? [{ label: 'Ville', value: options.city }] : []),
    ],
    button: { label: 'Examiner la boutique', href: `${SITE}/admin/boutiques` },
  });
}

/** Retrait demandé par une boutique, à verser. */
export function payoutToReviewEmail(options: PayoutMail & { vendorName: string }): Mail {
  return composeMail({
    subject: `Retrait à traiter : ${options.vendorName}, ${money(options.amount, options.currency)}`,
    title: 'Un retrait est demandé',
    paragraphs: [`${options.vendorName} attend votre décision.`],
    rows: payoutRows(options),
    button: { label: 'Traiter le retrait', href: `${SITE}/admin/decaissements` },
  });
}

/** Commande reçue, ou prête dans toutes les boutiques. */
export function orderTeamEmail(options: {
  reference: string;
  event: 'new' | 'ready';
  customerName: string;
  phone: string;
  totalCents: number;
  currency: string;
}): Mail {
  return composeMail({
    subject:
      options.event === 'new'
        ? `Nouvelle commande ${options.reference}`
        : `Commande ${options.reference} prête à remettre`,
    paragraphs: [
      options.event === 'new'
        ? 'Une commande vient d’arriver dans la boutique.'
        : 'Toutes les boutiques ont fini de préparer cette commande. Passez-la à « Prête » : le client sera prévenu par e-mail.',
    ],
    rows: [
      { label: 'Client', value: options.customerName },
      { label: 'Téléphone', value: options.phone },
      { label: 'Total', value: moneyCents(options.totalCents, options.currency), strong: true },
    ],
    button: { label: 'Ouvrir la commande', href: `${SITE}/admin/boutique` },
  });
}
