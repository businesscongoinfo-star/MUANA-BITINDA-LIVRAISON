import type { ClientContact, ShipmentForMessage } from './notification-templates.js';
import { PAYMENT_STATUS_LABELS, SHIPMENT_STATUS_LABELS } from './labels.js';
import { publicSiteUrl } from '../common/public-site.js';
import { brandName } from '../common/brand.js';

/**
 * Messages client par **événement de transit**.
 *
 * Le cahier des charges de la vague 4 demande huit étapes (réception en
 * Chine, préparation, départ, arrivée pays, réception au bureau, prêt au
 * retrait, en livraison, livré) plus les événements financiers et les
 * incidents. Chaque événement a un objet d'e-mail, un corps texte et un SMS :
 * le client reçoit une phrase utile, pas un code technique.
 *
 * Les textes vivent ici — et non dans la file d'envoi — pour qu'un client
 * puisse recevoir **le même message** qu'il soit envoyé tout de suite ou
 * repris trois heures plus tard par le worker.
 */

const SITE = publicSiteUrl();

export type EventShipment = ShipmentForMessage & {
  /** Bureau où se trouve le colis au moment du message. */
  officeName?: string | null;
  /** Ville de ce bureau, reprise dans le SMS. */
  officeCity?: string | null;
  transportMode?: string | null;
  containerNumber?: string | null;
  /** Retard exprimé en jours (événement DIFFÉRÉ). */
  delayDays?: number | null;
  /** Montant restant dû, pour la relance de paiement. */
  amountDue?: number | null;
};

/** Texte libre complété par l'agent (incident, document manquant…). */
export type EventContext = {
  note?: string | null;
  /** Libellé court de l'événement, déjà traduit (journal, file). */
  label?: string | null;
};

type Template = {
  label: string;
  subject: (shipment: EventShipment) => string;
  text: (
    shipment: EventShipment,
    contact: ClientContact,
    context: EventContext,
  ) => string[];
  sms: (
    shipment: EventShipment,
    contact: ClientContact,
    context: EventContext,
  ) => string;
  /** Événement qui justifie une photo/QR dans l'e-mail. */
  withQr?: boolean;
  /** Ton du message : utile pour l'interface (bordure verte, orange…). */
  tone?: 'neutral' | 'success' | 'warning';
};

const firstName = (fullName: string): string =>
  fullName.trim().split(/\s+/)[0] ?? fullName;

const place = (shipment: EventShipment): string =>
  shipment.officeCity ??
  shipment.destinationCity ??
  shipment.destinationAgencyName ??
  'votre bureau de destination';

const trackingLink = (shipment: EventShipment): string =>
  `${SITE}/suivi?numero=${encodeURIComponent(shipment.trackingNumber)}`;

const money = (amount: number | null | undefined, currency: string): string =>
  amount === null || amount === undefined
    ? '—'
    : new Intl.NumberFormat('fr-FR', {
        style: 'currency',
        currency: /^[A-Z]{3}$/.test(currency) ? currency : 'USD',
        maximumFractionDigits: 2,
      }).format(amount);

const route = (shipment: EventShipment): string =>
  `${shipment.originCity ?? '—'} → ${shipment.destinationCity ?? '—'}`;

const extraLine = (context: EventContext): string[] =>
  context.note ? ['', `Précision : ${context.note}`] : [];

export const EVENT_TEMPLATES: Record<string, Template> = {
  RECEIVED_AT_WAREHOUSE: {
    label: 'Colis reçu à l’entrepôt',
    tone: 'neutral',
    subject: (s) => `Colis ${s.trackingNumber} reçu à notre entrepôt de ${s.originCity ?? 'départ'}`,
    text: (s, c, ctx) => [
      `Bonjour ${firstName(c.fullName)},`,
      '',
      `Nous avons bien reçu votre colis ${s.trackingNumber} à notre entrepôt de ${s.originCity ?? 'départ'}.`,
      `Il est pesé, photographié et enregistré sous ce numéro de suivi unique.`,
      '',
      `Trajet prévu : ${route(s)}`,
      `Suivi : ${trackingLink(s)}`,
      ...extraLine(ctx),
      '',
      brandName(),
    ],
    sms: (s) =>
      `${brandName()}: votre colis ${s.trackingNumber} est bien arrivé à notre entrepôt de ${s.originCity ?? 'départ'}. Suivi: ${trackingLink(s)}`,
    withQr: true,
  },

  PREPARING: {
    label: 'Colis en préparation',
    tone: 'neutral',
    subject: (s) => `Colis ${s.trackingNumber} en préparation`,
    text: (s, c, ctx) => [
      `Bonjour ${firstName(c.fullName)},`,
      '',
      `Votre colis ${s.trackingNumber} est en cours de préparation dans notre bureau de ${place(s)}.`,
      'Il est regroupé avec les autres marchandises de son envoi, puis remis au transporteur.',
      '',
      `Suivi : ${trackingLink(s)}`,
      ...extraLine(ctx),
      '',
      brandName(),
    ],
    sms: (s) =>
      `${brandName()}: votre colis ${s.trackingNumber} est en préparation (${place(s)}). Suivi: ${trackingLink(s)}`,
  },

  DEPARTED: {
    label: 'Colis parti',
    tone: 'neutral',
    subject: (s) =>
      `Colis ${s.trackingNumber} — départ de ${s.officeCity ?? s.originCity ?? 'l’entrepôt'}`,
    text: (s, c, ctx) => [
      `Bonjour ${firstName(c.fullName)},`,
      '',
      `Votre colis ${s.trackingNumber} a quitté notre bureau de ${s.officeCity ?? s.originCity ?? 'départ'}.`,
      s.transportMode ? `Mode de transport : ${transportLabel(s.transportMode)}.` : '',
      s.containerNumber ? `Conteneur / groupage : ${s.containerNumber}.` : '',
      `Arrivée prévue : ${dateLabel(s.expectedAt)}.`,
      '',
      `Suivi : ${trackingLink(s)}`,
      ...extraLine(ctx),
      '',
      brandName(),
    ].filter((line) => line !== ''),
    sms: (s) =>
      `${brandName()}: votre colis ${s.trackingNumber} est parti de ${s.officeCity ?? s.originCity ?? 'notre entrepôt'}. Arrivée prévue: ${dateLabel(s.expectedAt)}. Suivi: ${trackingLink(s)}`,
  },

  ARRIVED_IN_COUNTRY: {
    label: 'Colis arrivé dans le pays',
    tone: 'neutral',
    subject: (s) => `Colis ${s.trackingNumber} arrivé à ${s.destinationCity ?? 'destination'}`,
    text: (s, c, ctx) => [
      `Bonjour ${firstName(c.fullName)},`,
      '',
      `Votre colis ${s.trackingNumber} est arrivé à ${s.destinationCity ?? 'destination'} et passe les formalités de dédouanement.`,
      'Nous vous prévenons dès qu’il est disponible dans votre bureau.',
      '',
      `Suivi : ${trackingLink(s)}`,
      ...extraLine(ctx),
      '',
      brandName(),
    ],
    sms: (s) =>
      `${brandName()}: votre colis ${s.trackingNumber} est arrivé à ${s.destinationCity ?? 'destination'}. Suivi: ${trackingLink(s)}`,
  },

  RECEIVED_AT_OFFICE: {
    label: 'Colis reçu au bureau',
    tone: 'success',
    subject: (s) => `Colis ${s.trackingNumber} reçu à notre bureau de ${place(s)}`,
    text: (s, c, ctx) => [
      `Bonjour ${firstName(c.fullName)},`,
      '',
      `Votre colis ${s.trackingNumber} est physiquement arrivé dans notre bureau de ${place(s)}, où il a été contrôlé et pesé.`,
      'Vous pouvez venir le retirer dès que vous recevez le message « prêt au retrait ».',
      '',
      `Suivi : ${trackingLink(s)}`,
      ...extraLine(ctx),
      '',
      brandName(),
    ],
    sms: (s) =>
      `${brandName()}: votre colis ${s.trackingNumber} est arrivé au bureau de ${place(s)}. Suivi: ${trackingLink(s)}`,
    withQr: true,
  },

  READY_FOR_PICKUP: {
    label: 'Colis prêt au retrait',
    tone: 'success',
    subject: (s) => `Colis ${s.trackingNumber} prêt à être retiré`,
    text: (s, c, ctx) => [
      `Bonjour ${firstName(c.fullName)},`,
      '',
      `Votre colis ${s.trackingNumber} est prêt et vous attend au bureau de ${place(s)}.`,
      'Présentez ce numéro de suivi et une pièce d’identité. Le QR code ci-joint accélère le retrait.',
      s.paymentStatus !== 'PAID' && s.price !== null
        ? `Solde à régler au retrait : ${money(s.price, s.currency)} (${PAYMENT_STATUS_LABELS[s.paymentStatus] ?? s.paymentStatus}).`
        : '',
      '',
      `Suivi : ${trackingLink(s)}`,
      ...extraLine(ctx),
      '',
      brandName(),
    ].filter((line) => line !== ''),
    sms: (s) =>
      `${brandName()}: votre colis ${s.trackingNumber} est prêt au retrait à ${place(s)}. Présentez le numéro et une pièce d'identité.`,
    withQr: true,
  },

  OUT_FOR_DELIVERY: {
    label: 'Colis en cours de livraison',
    tone: 'neutral',
    subject: (s) => `Colis ${s.trackingNumber} en cours de livraison`,
    text: (s, c, ctx) => [
      `Bonjour ${firstName(c.fullName)},`,
      '',
      `Votre colis ${s.trackingNumber} est en cours de livraison à ${s.destinationCity ?? 'votre adresse'}.`,
      'Merci de rester joignable au numéro communiqué au dépôt.',
      '',
      `Suivi : ${trackingLink(s)}`,
      ...extraLine(ctx),
      '',
      brandName(),
    ],
    sms: (s) =>
      `${brandName()}: votre colis ${s.trackingNumber} est en cours de livraison. Restez joignable.`,
  },

  DELIVERED: {
    label: 'Colis livré',
    tone: 'success',
    subject: (s) => `Colis ${s.trackingNumber} livré`,
    text: (s, c, ctx) => [
      `Bonjour ${firstName(c.fullName)},`,
      '',
      `Votre colis ${s.trackingNumber} vous a été remis le ${dateLabel(new Date())}.`,
      'Merci de votre confiance. Conservez ce message : il fait foi de la livraison.',
      '',
      `Suivi : ${trackingLink(s)}`,
      ...extraLine(ctx),
      '',
      brandName(),
    ],
    sms: (s) =>
      `${brandName()}: votre colis ${s.trackingNumber} a été livré. Merci de votre confiance. Suivi: ${trackingLink(s)}`,
    withQr: true,
  },

  PAYMENT_RECEIVED: {
    label: 'Paiement reçu',
    tone: 'success',
    subject: (s) => `Paiement reçu — colis ${s.trackingNumber}`,
    text: (s, c, ctx) => [
      `Bonjour ${firstName(c.fullName)},`,
      '',
      `Nous confirmons la réception de votre paiement pour le colis ${s.trackingNumber}.`,
      `Montant enregistré : ${money(s.price, s.currency)}.`,
      '',
      `Suivi : ${trackingLink(s)}`,
      ...extraLine(ctx),
      '',
      brandName(),
    ],
    sms: (s) =>
      `${brandName()}: paiement reçu pour votre colis ${s.trackingNumber}. Merci.`,
  },

  PAYMENT_DUE: {
    label: 'Solde restant à payer',
    tone: 'warning',
    subject: (s) => `Solde à régler — colis ${s.trackingNumber}`,
    text: (s, c, ctx) => [
      `Bonjour ${firstName(c.fullName)},`,
      '',
      `Il reste un solde à régler sur votre colis ${s.trackingNumber}.`,
      `Montant dû : ${money(s.amountDue ?? s.price, s.currency)}.`,
      'Le colis ne peut être remis qu’après règlement.',
      '',
      `Suivi : ${trackingLink(s)}`,
      ...extraLine(ctx),
      '',
      brandName(),
    ],
    sms: (s) =>
      `${brandName()}: solde à régler (${money(s.amountDue ?? s.price, s.currency)}) pour le colis ${s.trackingNumber}.`,
  },

  EXTRA_FEES: {
    label: 'Frais supplémentaires',
    tone: 'warning',
    subject: (s) => `Frais supplémentaires — colis ${s.trackingNumber}`,
    text: (s, c, ctx) => [
      `Bonjour ${firstName(c.fullName)},`,
      '',
      `Des frais supplémentaires s’appliquent au colis ${s.trackingNumber} (magasinage, dédouanement ou manutention).`,
      `Montant : ${money(s.amountDue ?? s.price, s.currency)}.`,
      '',
      `Suivi : ${trackingLink(s)}`,
      ...extraLine(ctx),
      '',
      brandName(),
    ],
    sms: (s) =>
      `${brandName()}: frais supplémentaires de ${money(s.amountDue ?? s.price, s.currency)} sur le colis ${s.trackingNumber}.`,
  },

  DELAYED: {
    label: 'Retard de transport',
    tone: 'warning',
    subject: (s) => `Retard de transport — colis ${s.trackingNumber}`,
    text: (s, c, ctx) => [
      `Bonjour ${firstName(c.fullName)},`,
      '',
      `Le transit de votre colis ${s.trackingNumber} prend du retard${s.delayDays ? ` (environ ${s.delayDays} jour(s))` : ''}.`,
      'Nous suivons l’envoi avec le transporteur et vous tiendrons informé à chaque étape.',
      '',
      `Suivi : ${trackingLink(s)}`,
      ...extraLine(ctx),
      '',
      brandName(),
    ],
    sms: (s) =>
      `${brandName()}: retard sur votre colis ${s.trackingNumber}. Nous vous informons dès que possible.`,
  },

  INCIDENT: {
    label: 'Incident signalé',
    tone: 'warning',
    subject: (s) => `Incident — colis ${s.trackingNumber}`,
    text: (s, c, ctx) => [
      `Bonjour ${firstName(c.fullName)},`,
      '',
      `Un incident a été signalé sur votre colis ${s.trackingNumber}.`,
      'Notre service client a été prévenu et vous contacte pour trouver une solution.',
      '',
      `Suivi : ${trackingLink(s)}`,
      ...extraLine(ctx),
      '',
      brandName(),
    ],
    sms: (s) =>
      `${brandName()}: incident signalé sur votre colis ${s.trackingNumber}. Notre service client vous contacte.`,
  },

  MISSING_DOCUMENT: {
    label: 'Document manquant',
    tone: 'warning',
    subject: (s) => `Document manquant — colis ${s.trackingNumber}`,
    text: (s, c, ctx) => [
      `Bonjour ${firstName(c.fullName)},`,
      '',
      `Le dédouanement du colis ${s.trackingNumber} est suspendu : un document manque (facture, attestation ou pièce d’identité).`,
      'Merci de le transmettre à votre bureau pour éviter des frais de magasinage.',
      '',
      `Suivi : ${trackingLink(s)}`,
      ...extraLine(ctx),
      '',
      brandName(),
    ],
    sms: (s) =>
      `${brandName()}: document manquant pour le colis ${s.trackingNumber}. Merci de contacter votre bureau.`,
  },

  DESTINATION_CHANGED: {
    label: 'Destination modifiée',
    tone: 'warning',
    subject: (s) => `Destination modifiée — colis ${s.trackingNumber}`,
    text: (s, c, ctx) => [
      `Bonjour ${firstName(c.fullName)},`,
      '',
      `La destination du colis ${s.trackingNumber} a été modifiée. Nouvelle destination : ${s.destinationCity ?? place(s)}.`,
      'Ce changement est tracé dans l’historique ; contactez-nous si vous n’êtes pas à l’origine de la demande.',
      '',
      `Suivi : ${trackingLink(s)}`,
      ...extraLine(ctx),
      '',
      brandName(),
    ],
    sms: (s) =>
      `${brandName()}: destination modifiée pour le colis ${s.trackingNumber} → ${s.destinationCity ?? 'nouveau bureau'}.`,
  },

  DELIVERY_FAILED: {
    label: 'Livraison échouée',
    tone: 'warning',
    subject: (s) => `Livraison non effectuée — colis ${s.trackingNumber}`,
    text: (s, c, ctx) => [
      `Bonjour ${firstName(c.fullName)},`,
      '',
      `La livraison du colis ${s.trackingNumber} n’a pas pu être effectuée (destinataire absent, adresse incomplète ou téléphone injoignable).`,
      'Le colis est conservé dans notre bureau et peut être retiré sur place, ou relivré sur rendez-vous.',
      s.paymentStatus !== 'PAID' && s.price !== null
        ? `Solde à régler : ${money(s.price, s.currency)}.`
        : '',
      '',
      `Suivi : ${trackingLink(s)}`,
      ...extraLine(ctx),
      '',
      brandName(),
    ].filter((line) => line !== ''),
    sms: (s) =>
      `${brandName()}: livraison non effectuée pour le colis ${s.trackingNumber}. Contactez votre bureau.`,
  },
};

function transportLabel(mode: string): string {
  return (
    { AIR: 'aérien', SEA: 'maritime', ROAD: 'routier', RAIL: 'ferroviaire' }[mode] ??
    mode
  );
}

function dateLabel(value: Date | null): string {
  return value
    ? new Intl.DateTimeFormat('fr-FR', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      }).format(value)
    : 'à confirmer';
}

export const EVENT_LABELS: Record<string, string> = Object.fromEntries(
  Object.entries(EVENT_TEMPLATES).map(([key, value]) => [key, value.label]),
);

/** Statut lisible d'un colis (réutilisé dans les e-mails d'événement). */
export const STATUS_LABEL = (status: string): string =>
  SHIPMENT_STATUS_LABELS[status] ?? status;

/**
 * Le gabarit existe-t-il ?
 *
 * Refuser un événement inconnu **avant** de l'ajouter à la file évite qu'un
 * message parte avec un corps vide ; l'appelant reçoit une erreur explicite.
 */
export function hasEventTemplate(event: string): boolean {
  return Boolean(EVENT_TEMPLATES[event]);
}

/** Événement → statut d'expédition correspondant (pour l'historique). */
export const EVENT_TO_STATUS: Record<string, string> = {
  RECEIVED_AT_WAREHOUSE: 'CONFIRMED',
  PREPARING: 'CONFIRMED',
  DEPARTED: 'IN_TRANSIT',
  ARRIVED_IN_COUNTRY: 'IN_TRANSIT',
  RECEIVED_AT_OFFICE: 'IN_TRANSIT',
  READY_FOR_PICKUP: 'IN_TRANSIT',
  OUT_FOR_DELIVERY: 'OUT_FOR_DELIVERY',
  DELIVERED: 'DELIVERED',
  DELIVERY_FAILED: 'OUT_FOR_DELIVERY',
};
