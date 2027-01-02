import { publicSiteUrl } from '../common/public-site.js';
import { brandName } from '../common/brand.js';

/**
 * Socle du canal WhatsApp : numéros, événements, gabarits de messages.
 *
 * Séparé du service pour rester **testable sans réseau ni base** : les règles
 * de numérotation, la liste des événements autorisés et les textes sont des
 * fonctions pures. Un message mal formé se voit donc en test, pas chez un
 * client.
 *
 * Règles WhatsApp Business respectées ici :
 *  - un message **non sollicité** doit partir avec un **modèle approuvé**
 *    (`type: 'template'`), dont les variables sont numérotées `{{1}}`, `{{2}}`…
 *    Ce sont les `parameters()` ci-dessous qui les remplissent, dans l'ordre.
 *  - un message **libre** n'est autorisé que dans la fenêtre de 24 h ouverte
 *    par le client. Le mode manuel l'utilise et le service explique le refus
 *    de Meta quand la fenêtre est fermée — il ne bascule jamais en silence.
 *  - le formatage WhatsApp (`*gras*`) reste simple et sans balise HTML.
 */

/** Statuts d'un message WhatsApp (point 7 du cahier des charges). */
export const WhatsappStatus = {
  PENDING: 'PENDING',
  SENDING: 'SENDING',
  /** Accepté par Meta : ce n'est **pas** encore un téléphone qui a sonné. */
  ACCEPTED: 'ACCEPTED',
  DELIVERED: 'DELIVERED',
  READ: 'READ',
  FAILED: 'FAILED',
  RETRY: 'RETRY',
  /** Aucun numéro exploitable, consentement refusé, canal éteint. */
  SKIPPED: 'SKIPPED',
} as const;

export type WhatsappStatus =
  (typeof WhatsappStatus)[keyof typeof WhatsappStatus];

export const WHATSAPP_STATUS_LABELS: Record<string, string> = {
  PENDING: 'En attente',
  SENDING: 'En cours d’envoi',
  ACCEPTED: 'Envoyé au fournisseur',
  DELIVERED: 'Distribué',
  READ: 'Lu',
  FAILED: 'Échec',
  RETRY: 'Nouvelle tentative programmée',
  SKIPPED: 'Non envoyé',
};

/**
 * Numéro au format international, ou `null`.
 *
 * `+242 06 000 00 01`, `06 000 00 01` (avec `WHATSAPP_DEFAULT_COUNTRY_CODE`)
 * et `242060000001` désignent la même ligne. Un numéro trop court, ou qui
 * commence par un zéro après l'indicatif, est refusé : WhatsApp n'envoie pas
 * vers un fixe et un envoi raté coûte un crédit.
 */
export function normalizeWhatsappNumber(
  raw: string | null | undefined,
  defaultCountryCode = process.env.WHATSAPP_DEFAULT_COUNTRY_CODE ?? '242',
): string | null {
  if (!raw) return null;
  const cleaned = raw.trim().replace(/[\s().-]/g, '');
  if (!/^\+?\d{6,20}$/.test(cleaned)) return null;

  const digits = cleaned.replace(/\D/g, '');
  let international: string;

  if (cleaned.startsWith('+')) {
    international = digits;
  } else if (digits.startsWith('00')) {
    international = digits.slice(2);
  } else {
    const code = defaultCountryCode.replace(/\D/g, '');
    // Un numéro national complet compte 9 ou 10 chiffres (`06 000 00 01`).
    // En dessous, c'est une saisie incomplète : mieux vaut la refuser ici que
    // faire partir un message vers une ligne inexistante.
    if (digits.length < 9) return null;
    // Au-delà de dix chiffres, l'indicatif est déjà là, sans son « + ».
    if (digits.length > 10) return digits.length > 15 ? null : `+${digits}`;
    // On garde le zéro du numéro national : au Congo comme au Cameroun, la
    // forme internationale s'écrit `+242 06 000 00 01`. Le retirer produirait
    // deux écritures du même client, et un message sur deux partirait d'une
    // ligne que WhatsApp ne connaît pas.
    international = `${code}${digits}`;
  }

  // E.164 : 8 à 15 chiffres, et l'ensemble ne peut pas commencer par zéro.
  if (international.length < 8 || international.length > 15) return null;
  if (international.startsWith('0')) return null;

  return `+${international}`;
}

/** Les deux numéros désignent-ils la même ligne (comparaison sur 9 chiffres) ? */
export function sameWhatsappNumber(
  a: string | null,
  b: string | null,
): boolean {
  if (!a || !b) return false;
  const strip = (value: string) => value.replace(/\D/g, '').slice(-9);
  return strip(a) === strip(b);
}

/** Ce dont un message a besoin — le strict nécessaire, pour rester découplé. */
export type WhatsappShipment = {
  id: string;
  trackingNumber: string;
  status: string;
  description?: string | null;
  weightKg?: number | null;
  /** Nature de la marchandise (« Médicaments », « Cosmétiques »…). */
  cargoCategory?: string | null;
  quantity?: number | null;
  price?: number | null;
  currency?: string;
  paymentStatus?: string;
  expectedAt?: Date | null;
  createdAt?: Date | null;
  originCity?: string | null;
  originCountry?: string | null;
  destinationCity?: string | null;
  destinationCountry?: string | null;
  originAgencyName?: string | null;
  destinationAgencyName?: string | null;
  /** Bureau qui parle au client (nom, ville, téléphone). */
  officeName?: string | null;
  officeCity?: string | null;
  officePhone?: string | null;
  officeAddress?: string | null;
  transportMode?: string | null;
  containerNumber?: string | null;
  delayDays?: number | null;
  amountDue?: number | null;
  /** Nom de l'entreprise, repris en signature. */
  brandName?: string | null;
  /**
   * Destinataire tel qu'il figure au dossier.
   *
   * Il sert de repli quand la fiche client n'est pas résolue (colis ancien,
   * client supprimé) : mieux vaut un message adressé à la bonne personne
   * qu'un « Client » anonyme.
   */
  recipientName?: string | null;
  recipientPhone?: string | null;
};

export type WhatsappContact = {
  fullName: string;
  phone: string;
};

const BRAND = (shipment: WhatsappShipment) =>
  shipment.brandName ?? brandName();

const SITE = publicSiteUrl();

const firstName = (fullName: string): string =>
  fullName.trim().split(/\s+/)[0] ?? fullName;

const town = (
  city: string | null | undefined,
  country: string | null | undefined,
): string => [city, country].filter(Boolean).join(', ') || '—';

const trackingLink = (shipment: WhatsappShipment): string =>
  `${SITE}/suivi?numero=${encodeURIComponent(shipment.trackingNumber)}`;

const money = (amount: number | null | undefined, currency = 'USD'): string =>
  amount === null || amount === undefined
    ? '—'
    : new Intl.NumberFormat('fr-FR', {
        style: 'currency',
        currency: /^[A-Z]{3}$/.test(currency) ? currency : 'USD',
        maximumFractionDigits: 2,
      }).format(amount);

const transportLabel = (mode: string | null | undefined): string =>
  ({ AIR: 'Aérien', SEA: 'Maritime', ROAD: 'Routier', RAIL: 'Ferroviaire' })[
    mode ?? ''
  ] ?? 'À confirmer';

/** Un gabarit WhatsApp : texte lisible + variables du modèle approuvé. */
export type WhatsappTemplate = {
  /** Libellé français (écran, centre de notifications). */
  label: string;
  /** Ton du message (couleur de bordure dans l'interface). */
  tone: 'neutral' | 'success' | 'warning';
  /** Texte libre : utilisé si aucun modèle n'est approuvé, et pour l'aperçu. */
  body: (shipment: WhatsappShipment, contact: WhatsappContact) => string;
  /**
   * Variables `{{1}}…{{n}}` du modèle approuvé, **dans l'ordre**.
   *
   * Elles doivent rester alignées sur le modèle soumis à Meta : Meta refuse un
   * message dont le nombre de paramètres diffère. Un changement ici impose un
   * nouveau modèle, c'est pourquoi la liste est explicite plutôt que déduite.
   */
  parameters: (
    shipment: WhatsappShipment,
    contact: WhatsappContact,
  ) => string[];
};

const signature = (shipment: WhatsappShipment): string =>
  `Merci de faire confiance à *${BRAND(shipment)}*.`;

export const WHATSAPP_TEMPLATES: Record<string, WhatsappTemplate> = {
  RECEIVED_AT_WAREHOUSE: {
    label: 'Colis enregistré dans l’entrepôt',
    tone: 'neutral',
    body: (s, c) =>
      [
        `Bonjour *${firstName(c.fullName)}* 👋`,
        '',
        `Nous vous confirmons la réception de votre colis dans notre entrepôt de *${town(s.originCity, s.originCountry)}*.`,
        '',
        `📦 Numéro de suivi : *${s.trackingNumber}*`,
        `🌍 Destination : ${town(s.destinationCity, s.destinationCountry)}`,
        s.weightKg ? `⚖️ Poids : ${s.weightKg} kg` : null,
        '',
        'Votre colis est maintenant enregistré dans notre système.',
        '',
        signature(s),
      ]
        .filter((line) => line !== null)
        .join('\n'),
    parameters: (s, c) => [
      firstName(c.fullName),
      s.trackingNumber,
      town(s.originCity, s.originCountry),
      town(s.destinationCity, s.destinationCountry),
    ],
  },

  WEIGHED: {
    label: 'Colis pesé et mesuré',
    tone: 'neutral',
    body: (s, c) =>
      [
        `Bonjour *${firstName(c.fullName)}* 👋`,
        '',
        `Votre colis *${s.trackingNumber}* a été pesé et mesuré dans notre entrepôt de *${town(s.originCity, s.originCountry)}*.`,
        '',
        s.weightKg ? `⚖️ Poids relevé : ${s.weightKg} kg` : null,
        s.price
          ? `💵 Montant du transport : ${money(s.price, s.currency)}`
          : null,
        '',
        'Ces informations servent au calcul du fret et à la préparation du départ.',
        '',
        signature(s),
      ]
        .filter((line) => line !== null)
        .join('\n'),
    parameters: (s, c) => [
      firstName(c.fullName),
      s.trackingNumber,
      s.weightKg ? `${s.weightKg} kg` : 'à confirmer',
    ],
  },

  PREPARING: {
    label: 'Colis en préparation',
    tone: 'neutral',
    body: (s, c) =>
      [
        `Bonjour *${firstName(c.fullName)}* 👋`,
        '',
        `Votre colis *${s.trackingNumber}* est en préparation dans notre bureau de *${town(s.officeCity, null)}*.`,
        'Il est regroupé avec les autres marchandises de son envoi.',
        '',
        signature(s),
      ].join('\n'),
    parameters: (s, c) => [firstName(c.fullName), s.trackingNumber],
  },

  AWAITING_GROUPAGE: {
    label: 'Colis en attente de groupage',
    tone: 'neutral',
    body: (s, c) =>
      [
        `Bonjour *${firstName(c.fullName)}* 👋`,
        '',
        `Votre colis *${s.trackingNumber}* est en attente de groupage dans notre entrepôt.`,
        'Il partira avec le prochain chargement vers ' +
          `${town(s.destinationCity, s.destinationCountry)}.`,
        '',
        signature(s),
      ].join('\n'),
    parameters: (s, c) => [
      firstName(c.fullName),
      s.trackingNumber,
      town(s.destinationCity, s.destinationCountry),
    ],
  },

  GROUPAGE_COMPLETED: {
    label: 'Groupage terminé',
    tone: 'success',
    body: (s, c) =>
      [
        `Bonjour *${firstName(c.fullName)}* 👋`,
        '',
        `Le groupage de votre colis *${s.trackingNumber}* est terminé.`,
        s.containerNumber ? `📦 Conteneur : *${s.containerNumber}*` : null,
        'Votre marchandise est prête à quitter l’entrepôt.',
        '',
        signature(s),
      ]
        .filter((line) => line !== null)
        .join('\n'),
    parameters: (s, c) => [
      firstName(c.fullName),
      s.trackingNumber,
      s.containerNumber ?? 'non communiqué',
    ],
  },

  SHIPMENT_CONFIRMED: {
    label: 'Expédition confirmée',
    tone: 'success',
    body: (s, c) =>
      [
        `Bonjour *${firstName(c.fullName)}* 👋`,
        '',
        `Votre expédition *${s.trackingNumber}* est confirmée.`,
        `Trajet : ${town(s.originCity, s.originCountry)} → ${town(s.destinationCity, s.destinationCountry)}`,
        `Mode de transport : ${transportLabel(s.transportMode)}`,
        s.expectedAt
          ? `Arrivée prévue : ${new Intl.DateTimeFormat('fr-FR').format(s.expectedAt)}`
          : null,
        '',
        signature(s),
      ]
        .filter((line) => line !== null)
        .join('\n'),
    parameters: (s, c) => [
      firstName(c.fullName),
      s.trackingNumber,
      transportLabel(s.transportMode),
    ],
  },

  DEPARTED: {
    label: 'Départ de l’entrepôt',
    tone: 'neutral',
    body: (s, c) =>
      [
        `Bonjour *${firstName(c.fullName)}* !`,
        '',
        `Bonne nouvelle ! Votre colis *${s.trackingNumber}* a quitté notre entrepôt de *${town(s.originCity, s.originCountry)}*.`,
        '',
        `📍 Destination : ${town(s.destinationCity, s.destinationCountry)}`,
        `🚢 Mode de transport : ${transportLabel(s.transportMode)}`,
        '📦 Statut : En transit.',
        '',
        'Nous vous informerons de sa prochaine étape.',
      ].join('\n'),
    parameters: (s, c) => [
      firstName(c.fullName),
      s.trackingNumber,
      town(s.originCity, s.originCountry),
    ],
  },

  VESSEL_DEPARTED: {
    label: 'Départ du navire ou de l’avion',
    tone: 'neutral',
    body: (s, c) =>
      [
        `Bonjour *${firstName(c.fullName)}* !`,
        '',
        s.transportMode === 'SEA'
          ? `Le navire transportant votre colis *${s.trackingNumber}* a quitté le port.`
          : `L’avion transportant votre colis *${s.trackingNumber}* a décollé.`,
        s.containerNumber ? `📦 Conteneur : *${s.containerNumber}*` : null,
        `📍 Destination : ${town(s.destinationCity, s.destinationCountry)}`,
        '',
        'Vous serez informé dès son arrivée.',
      ]
        .filter((line) => line !== null)
        .join('\n'),
    parameters: (s, c) => [
      firstName(c.fullName),
      s.trackingNumber,
      town(s.destinationCity, s.destinationCountry),
    ],
  },

  IN_TRANSIT: {
    label: 'Colis en transit',
    tone: 'neutral',
    body: (s, c) =>
      [
        `Bonjour *${firstName(c.fullName)}* 👋`,
        '',
        `Votre colis *${s.trackingNumber}* poursuit son trajet vers ${town(s.destinationCity, s.destinationCountry)}.`,
        '',
        `🔎 Suivi en direct : ${trackingLink(s)}`,
        '',
        signature(s),
      ].join('\n'),
    parameters: (s, c) => [
      firstName(c.fullName),
      s.trackingNumber,
      town(s.destinationCity, s.destinationCountry),
    ],
  },

  ARRIVED_IN_COUNTRY: {
    label: 'Arrivée dans le pays de destination',
    tone: 'success',
    body: (s, c) =>
      [
        `Bonjour *${firstName(c.fullName)}* !`,
        '',
        `Votre colis *${s.trackingNumber}* est arrivé à destination : *${town(s.destinationCity, s.destinationCountry)}*`,
        '',
        s.officeName ? `📍 Bureau de destination : ${s.officeName}` : null,
        'Notre équipe procède actuellement aux opérations de réception.',
        '',
        'Vous serez informé dès que votre colis sera disponible.',
      ]
        .filter((line) => line !== null)
        .join('\n'),
    parameters: (s, c) => [
      firstName(c.fullName),
      s.trackingNumber,
      town(s.destinationCity, s.destinationCountry),
    ],
  },

  CUSTOMS_PENDING: {
    label: 'En attente de dédouanement',
    tone: 'warning',
    body: (s, c) =>
      [
        `Bonjour *${firstName(c.fullName)}* 👋`,
        '',
        `Votre colis *${s.trackingNumber}* est en cours de dédouanement à ${town(s.destinationCity, s.destinationCountry)}.`,
        '',
        'Cette étape dépend de l’administration douanière : nous vous préviendrons dès sa libération.',
        'Si un document manque, notre équipe vous contactera.',
        '',
        signature(s),
      ].join('\n'),
    parameters: (s, c) => [
      firstName(c.fullName),
      s.trackingNumber,
      town(s.destinationCity, s.destinationCountry),
    ],
  },

  RECEIVED_AT_OFFICE: {
    label: 'Colis reçu au bureau destinataire',
    tone: 'success',
    body: (s, c) =>
      [
        `Bonjour *${firstName(c.fullName)}* 👋`,
        '',
        `Votre colis *${s.trackingNumber}* a été réceptionné dans notre bureau de *${town(s.officeCity, null)}*.`,
        '',
        'Nous préparons sa mise à disposition.',
        '',
        signature(s),
      ].join('\n'),
    parameters: (s, c) => [
      firstName(c.fullName),
      s.trackingNumber,
      town(s.officeCity, null),
    ],
  },

  READY_FOR_PICKUP: {
    label: 'Colis disponible au retrait',
    tone: 'success',
    body: (s, c) =>
      [
        `Bonjour *${firstName(c.fullName)}* !`,
        '',
        `Votre colis est maintenant disponible chez *${brandName()}*.`,
        '',
        `📦 Référence : *${s.trackingNumber}*`,
        `📍 Agence : ${s.officeName ?? town(s.officeCity, null)}${s.officeAddress ? ` (${s.officeAddress})` : ''}`,
        s.officePhone ? `📞 Contact : ${s.officePhone}` : null,
        '',
        'Vous pouvez contacter notre équipe pour organiser le retrait ou la livraison.',
      ]
        .filter((line) => line !== null)
        .join('\n'),
    parameters: (s, c) => [
      firstName(c.fullName),
      s.trackingNumber,
      s.officeName ?? town(s.officeCity, null),
      s.officePhone ?? '—',
    ],
  },

  COURIER_ASSIGNED: {
    label: 'Colis affecté à un livreur',
    tone: 'neutral',
    body: (s, c) =>
      [
        `Bonjour *${firstName(c.fullName)}* 👋`,
        '',
        `Votre colis *${s.trackingNumber}* vient d’être confié à notre livreur pour la livraison à ${town(s.destinationCity, s.destinationCountry)}.`,
        '',
        'Merci de rester joignable sur ce numéro.',
        '',
        signature(s),
      ].join('\n'),
    parameters: (s, c) => [
      firstName(c.fullName),
      s.trackingNumber,
      town(s.destinationCity, s.destinationCountry),
    ],
  },

  OUT_FOR_DELIVERY: {
    label: 'Colis en cours de livraison',
    tone: 'neutral',
    body: (s, c) =>
      [
        `Bonjour *${firstName(c.fullName)}* 👋`,
        '',
        `Votre colis *${s.trackingNumber}* est en cours de livraison.`,
        '',
        'Merci de rester joignable. En cas d’absence, le livreur vous rappellera.',
        '',
        signature(s),
      ].join('\n'),
    parameters: (s, c) => [firstName(c.fullName), s.trackingNumber],
  },

  DELIVERED: {
    label: 'Colis livré',
    tone: 'success',
    body: (s, c) =>
      [
        `Bonjour *${firstName(c.fullName)}* !`,
        '',
        `Nous vous confirmons que votre colis *${s.trackingNumber}* a été livré avec succès. ✅`,
        '',
        signature(s),
        '',
        'À très bientôt ! 🚚',
      ].join('\n'),
    parameters: (s, c) => [firstName(c.fullName), s.trackingNumber],
  },

  DELIVERY_FAILED: {
    label: 'Livraison échouée',
    tone: 'warning',
    body: (s, c) =>
      [
        `Bonjour *${firstName(c.fullName)}* 👋`,
        '',
        `La livraison de votre colis *${s.trackingNumber}* n’a pas pu être effectuée.`,
        '',
        `📍 Bureau : ${s.officeName ?? town(s.officeCity, null)}`,
        s.officePhone ? `📞 Contact : ${s.officePhone}` : null,
        '',
        'Votre colis reste en sécurité chez nous. Contactez-nous pour convenir d’un nouveau créneau.',
      ]
        .filter((line) => line !== null)
        .join('\n'),
    parameters: (s, c) => [
      firstName(c.fullName),
      s.trackingNumber,
      s.officeName ?? town(s.officeCity, null),
    ],
  },

  RETURNED: {
    label: 'Colis retourné',
    tone: 'warning',
    body: (s, c) =>
      [
        `Bonjour *${firstName(c.fullName)}* 👋`,
        '',
        `Votre colis *${s.trackingNumber}* a été marqué « retourné ».`,
        '',
        'Contactez votre bureau pour connaître la suite à donner (nouvelle destination, retrait ou remboursement des frais).',
        '',
        signature(s),
      ].join('\n'),
    parameters: (s, c) => [firstName(c.fullName), s.trackingNumber],
  },

  PAYMENT_RECEIVED: {
    label: 'Paiement reçu',
    tone: 'success',
    body: (s, c) =>
      [
        `Bonjour *${firstName(c.fullName)}* 👋`,
        '',
        `Nous confirmons la réception de votre paiement pour le colis *${s.trackingNumber}*.`,
        s.price ? `💵 Montant réglé : ${money(s.price, s.currency)}` : null,
        '',
        'Merci. Votre dossier est à jour.',
        '',
        signature(s),
      ]
        .filter((line) => line !== null)
        .join('\n'),
    parameters: (s, c) => [
      firstName(c.fullName),
      s.trackingNumber,
      money(s.price, s.currency),
    ],
  },

  PAYMENT_DUE: {
    label: 'Solde restant à payer',
    tone: 'warning',
    body: (s, c) =>
      [
        `Bonjour *${firstName(c.fullName)}* 👋`,
        '',
        `Il reste un solde à régler pour votre colis *${s.trackingNumber}*.`,
        '',
        `💵 Montant dû : *${money(s.amountDue ?? s.price, s.currency)}*`,
        s.officeName ? `📍 Bureau : ${s.officeName}` : null,
        '',
        'Le colis pourra être remis dès règlement. Merci de votre compréhension.',
      ]
        .filter((line) => line !== null)
        .join('\n'),
    parameters: (s, c) => [
      firstName(c.fullName),
      s.trackingNumber,
      money(s.amountDue ?? s.price, s.currency),
    ],
  },

  EXTRA_FEES: {
    label: 'Frais supplémentaires',
    tone: 'warning',
    body: (s, c) =>
      [
        `Bonjour *${firstName(c.fullName)}* 👋`,
        '',
        `Des frais supplémentaires s’appliquent à votre colis *${s.trackingNumber}*.`,
        s.amountDue ? `💵 Montant : *${money(s.amountDue, s.currency)}*` : null,
        '',
        'Notre équipe reste disponible pour vous en expliquer le détail.',
        '',
        signature(s),
      ]
        .filter((line) => line !== null)
        .join('\n'),
    parameters: (s, c) => [
      firstName(c.fullName),
      s.trackingNumber,
      money(s.amountDue, s.currency),
    ],
  },

  DELAYED: {
    label: 'Retard de livraison',
    tone: 'warning',
    body: (s, c) =>
      [
        `Bonjour *${firstName(c.fullName)}* 👋`,
        '',
        `Nous vous informons d’un retard sur votre colis *${s.trackingNumber}*.`,
        s.delayDays ? `⏳ Retard estimé : ${s.delayDays} jour(s).` : null,
        '',
        'Nos équipes font le nécessaire pour réduire ce délai. Merci de votre patience.',
        '',
        signature(s),
      ]
        .filter((line) => line !== null)
        .join('\n'),
    parameters: (s, c) => [
      firstName(c.fullName),
      s.trackingNumber,
      s.delayDays ? `${s.delayDays} jour(s)` : 'en cours d’évaluation',
    ],
  },

  INCIDENT: {
    label: 'Incident sur le colis',
    tone: 'warning',
    body: (s, c) =>
      [
        `Bonjour *${firstName(c.fullName)}* 👋`,
        '',
        `Un incident a été enregistré sur votre colis *${s.trackingNumber}*.`,
        '',
        'Notre service client vous contacte pour en faire le point et vous proposer une solution.',
        s.officePhone ? `📞 Contact : ${s.officePhone}` : null,
        '',
        signature(s),
      ]
        .filter((line) => line !== null)
        .join('\n'),
    parameters: (s, c) => [firstName(c.fullName), s.trackingNumber],
  },

  MISSING_DOCUMENT: {
    label: 'Document manquant',
    tone: 'warning',
    body: (s, c) =>
      [
        `Bonjour *${firstName(c.fullName)}* 👋`,
        '',
        `Il manque un document pour traiter votre colis *${s.trackingNumber}*.`,
        '',
        'Merci de nous transmettre la pièce demandée (facture, pièce d’identité, autorisation) pour éviter tout retard.',
        '',
        signature(s),
      ].join('\n'),
    parameters: (s, c) => [firstName(c.fullName), s.trackingNumber],
  },

  DESTINATION_CHANGED: {
    label: 'Destination modifiée',
    tone: 'neutral',
    body: (s, c) =>
      [
        `Bonjour *${firstName(c.fullName)}* 👋`,
        '',
        `La destination de votre colis *${s.trackingNumber}* a été modifiée.`,
        '',
        `📍 Nouvelle destination : ${town(s.destinationCity, s.destinationCountry)}`,
        '',
        'Si cette modification ne vient pas de vous, contactez immédiatement votre bureau.',
        '',
        signature(s),
      ].join('\n'),
    parameters: (s, c) => [
      firstName(c.fullName),
      s.trackingNumber,
      town(s.destinationCity, s.destinationCountry),
    ],
  },
};

export const WHATSAPP_EVENTS: { value: string; label: string }[] =
  Object.entries(WHATSAPP_TEMPLATES).map(([value, template]) => ({
    value,
    label: template.label,
  }));

export function hasWhatsappTemplate(event: string): boolean {
  return Boolean(WHATSAPP_TEMPLATES[event]);
}

/**
 * Message libre pour l'envoi manuel, quand l'agent n'a rien saisi.
 *
 * Il reprend les cinq informations du dossier (nom, suivi, statut, origine,
 * destination) pour que l'agent n'ait jamais à les recopier — exigence du
 * point 2 du cahier des charges.
 */
export function manualDefaultBody(
  shipment: WhatsappShipment,
  contact: WhatsappContact,
): string {
  const status =
    (
      {
        PENDING: 'en cours d’enregistrement',
        CONFIRMED: 'confirmé dans notre entrepôt',
        PICKED_UP: 'pris en charge',
        IN_TRANSIT: 'en transit',
        OUT_FOR_DELIVERY: 'en cours de livraison',
        DELIVERED: 'livré',
        RETURNED: 'retourné',
        CANCELLED: 'annulé',
      } as Record<string, string>
    )[shipment.status] ?? 'suivi par nos équipes';

  return [
    `Bonjour *${firstName(contact.fullName)}* 👋`,
    '',
    `Voici des nouvelles de votre colis *${shipment.trackingNumber}*, ${status}.`,
    '',
    `🌍 Trajet : ${town(shipment.originCity, shipment.originCountry)} → ${town(shipment.destinationCity, shipment.destinationCountry)}`,
    shipment.officeName ? `📍 Bureau : ${shipment.officeName}` : null,
    '',
    shipment.officePhone ? `📞 Notre équipe : ${shipment.officePhone}` : null,
    signature(shipment),
  ]
    .filter((line) => line !== null)
    .join('\n');
}

/** Longueur maximale d'un message libre WhatsApp (limite plateforme). */
export const WHATSAPP_TEXT_MAX = 4096;

/** Le corps d'un message tient-il dans la limite WhatsApp ? */
export function validWhatsappText(body: string): boolean {
  const trimmed = body.trim();
  return trimmed.length > 0 && trimmed.length <= WHATSAPP_TEXT_MAX;
}

/** Mots-clés de désinscription reconnus sur un message entrant. */
const OPT_OUT_KEYWORDS = [
  'stop',
  'arret',
  'arrêt',
  'desinscription',
  'désinscription',
  'unsubscribe',
];
/** Mots-clés de réinscription. */
const OPT_IN_KEYWORDS = ['start', 'activer', 'reprendre', 'subscribe'];

export function consentKeyword(body: string): 'opt_out' | 'opt_in' | null {
  const normalized = body
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  const first = normalized.split(/\s+/)[0] ?? '';
  if (OPT_OUT_KEYWORDS.some((word) => word === first || word === normalized)) {
    return 'opt_out';
  }
  if (OPT_IN_KEYWORDS.some((word) => word === first || word === normalized)) {
    return 'opt_in';
  }
  return null;
}
