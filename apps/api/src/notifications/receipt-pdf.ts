/**
 * Reçu de dépôt au format PDF, généré sans dépendance.
 *
 * Un vrai PDF est nécessaire pour que le client puisse archiver et imprimer le
 * reçu joint à l'e-mail. Plutôt que d'ajouter une bibliothèque de rendu (lourde
 * en environnement serverless), on écrit directement un PDF 1.4 minimal :
 * une page A4, des lignes de texte, un cadre et le numéro de suivi en évidence.
 *
 * Les caractères sont limités au jeu Latin-1 (WinAnsi) : les accents du
 * français passent, les emoji et caractères exotiques sont remplacés.
 */

import { encodeQr } from './qr.js';
import { brandName } from '../common/brand.js';

export type ReceiptData = {
  trackingNumber: string;
  createdAt: Date;
  status: string;
  description: string | null;
  quantity: number;
  weightKg: number | null;
  price: number | null;
  currency: string;
  paymentStatus: string;
  senderName: string;
  senderPhone: string;
  recipientName: string;
  recipientPhone: string;
  originCity: string | null;
  destinationCity: string | null;
  expectedAt: Date | null;
  /** Site public, pour le lien de suivi et le QR code. */
  siteUrl?: string | null;
  /** Coordonnées de l'expéditeur du message (Réglages → Informations du site). */
  contactEmail?: string | null;
  contactPhone?: string | null;
  contactAddress?: string | null;
};

const TAGLINE = 'Stockage, préparation, livraison et distribution';

/**
 * Caractères Latin-1 indisponibles dans la police Type1 standard.
 *
 * Helvetica encode en WinAnsi : les lettres accentuées ont un code sur un octet,
 * mais l'espace insécable, l'espace fine et les guillemets français n'en ont
 * pas. On les remplace par leurs équivalents ASCII plutôt que de les perdre.
 */
const LATIN1_SUBSTITUTES: Record<string, string> = {
  '\u00a0': ' ',
  '\u202f': ' ',
  '\u2009': ' ',
  '\u2018': "'",
  '\u2019': "'",
  '\u201c': '"',
  '\u201d': '"',
  '\u2013': '-',
  '\u2014': '-',
  '\u00ab': '"',
  '\u00bb': '"',
  '\u20ac': 'EUR',
};

/**
 * Échappe une chaîne pour une chaîne littérale PDF (`(...)`).
 *
 * Les accents restent en Latin-1 (WinAnsi) : « REÇU DE DÉPÔT » s'imprime
 * correctement. Seuls les caractères hors Latin-1 (emoji, écritures non
 * latines) sont neutralisés, sinon le document entier deviendrait illisible.
 */
function escapeText(value: string): string {
  return value
    .replace(/[\u00a0\u202f\u2009\u2018\u2019\u201c\u201d\u2013\u2014\u00ab\u00bb\u20ac]/g, (char) => LATIN1_SUBSTITUTES[char] ?? char)
    .replace(/[^\x20-\x7E\x80-\xFF]/g, '-')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

const STATUS_LABELS: Record<string, string> = {
  PENDING: 'Enregistré',
  CONFIRMED: 'Confirmé',
  PICKED_UP: 'Récupéré',
  IN_TRANSIT: 'En transit',
  OUT_FOR_DELIVERY: 'En cours de livraison',
  DELIVERED: 'Livré',
  RETURNED: 'Retourné',
  CANCELLED: 'Annulé',
};

const PAYMENT_LABELS: Record<string, string> = {
  UNPAID: 'Non payé',
  PARTIALLY_PAID: 'Partiellement payé',
  PAID: 'Payé',
  REFUNDED: 'Remboursé',
};

const dateFr = (value: Date | null): string =>
  value
    ? new Intl.DateTimeFormat('fr-FR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      }).format(value)
    : '-';

const money = (amount: number | null, currency: string): string =>
  amount === null
    ? '-'
    : `${new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2 }).format(
        amount,
      )} ${currency}`;

type Line = {
  text: string;
  x: number;
  y: number;
  size?: number;
  bold?: boolean;
};

/**
 * Construit le PDF du reçu.
 *
 * @returns le fichier binaire, prêt à être joint à un e-mail.
 */
export function buildReceiptPdf(data: ReceiptData): Buffer {
  // Fondations du contenu : coordonnées expéditeur -> destinataire, colis,
  // paiement, conditions de retrait.
  const lines: Line[] = [
    // En-tête : marque et coordonnées réelles, alignées à droite de la barre.
    { text: brandName(), x: 66, y: 785, size: 17, bold: true },
    { text: TAGLINE, x: 66, y: 767, size: 8.5 },
    {
      text: data.contactAddress ?? 'Brazzaville & Pointe-Noire - Congo',
      x: 66,
      y: 752,
      size: 8.5,
    },
    {
      text: [data.contactPhone, data.contactEmail].filter(Boolean).join('  -  '),
      x: 66,
      y: 739,
      size: 8.5,
    },
    { text: 'REÇU DE DÉPÔT', x: 50, y: 700, size: 15, bold: true },
    { text: 'Numéro de suivi', x: 50, y: 676, size: 9 },
    { text: data.trackingNumber, x: 50, y: 652, size: 21, bold: true },
    { text: `Suivi en ligne : ${trackingUrl(data)}`, x: 50, y: 638, size: 7 },
    { text: `Dépot le : ${dateFr(data.createdAt)}`, x: 50, y: 620, size: 9 },
    { text: `Livraison prévue : ${dateFr(data.expectedAt)}`, x: 50, y: 606, size: 9 },

    { text: 'EXPÉDITEUR', x: 50, y: 572, size: 10, bold: true },
    { text: data.senderName, x: 50, y: 556, size: 10 },
    { text: `Tél. ${data.senderPhone}`, x: 50, y: 542, size: 9 },

    { text: 'DESTINATAIRE', x: 310, y: 572, size: 10, bold: true },
    { text: data.recipientName, x: 310, y: 556, size: 10 },
    { text: `Tél. ${data.recipientPhone}`, x: 310, y: 542, size: 9 },

    { text: 'TRAJET', x: 50, y: 508, size: 10, bold: true },
    {
      text: `${data.originCity ?? '-'} vers ${data.destinationCity ?? '-'}`,
      x: 50,
      y: 492,
      size: 10,
    },

    { text: 'COLIS', x: 50, y: 460, size: 10, bold: true },
    { text: data.description ?? 'Colis', x: 50, y: 444, size: 9 },
    {
      text: `Quantité : ${data.quantity}${
        data.weightKg !== null ? `  -  Poids : ${data.weightKg} kg` : ''
      }`,
      x: 50,
      y: 430,
      size: 9,
    },

    { text: 'PAIEMENT', x: 310, y: 460, size: 10, bold: true },
    { text: `Montant : ${money(data.price, data.currency)}`, x: 310, y: 444, size: 9 },
    {
      text: `Statut : ${PAYMENT_LABELS[data.paymentStatus] ?? data.paymentStatus}`,
      x: 310,
      y: 430,
      size: 9,
    },

    { text: 'STATUT DU COLIS', x: 50, y: 393, size: 10, bold: true },
    { text: STATUS_LABELS[data.status] ?? data.status, x: 50, y: 377, size: 9 },

    { text: 'CONDITIONS', x: 50, y: 333, size: 10, bold: true },
    {
      text: 'Ce reçu fait foi de dépôt. Conservez-le et présentez-le au retrait.',
      x: 50,
      y: 317,
      size: 8,
    },
    {
      text: 'Scannez le QR code pour ouvrir le suivi : étapes, agence et retrait.',
      x: 50,
      y: 305,
      size: 8,
    },
    {
      text: 'Signature du déposant : ______________________     Cachet du dépôt',
      x: 50,
      y: 263,
      size: 9,
    },
    {
      text: `Document généré automatiquement - ${brandName()} - ${data.contactEmail ?? ''}`,
      x: 50,
      y: 90,
      size: 7,
    },
  ];

  const qr = safeQr(trackingUrl(data));
  const qrOrigin = { x: 445, y: 690 };

  const content = [
    '0.024 0.282 0.035 rg',
    '50 733 3 78 re f',
    '0 0 0 rg',
    ...(qr
      ? [
          qr.modules
            .flatMap((row, y) =>
              row.map((dark, x) =>
                dark
                  ? `${qrOrigin.x + x * qr.scale} ${qrOrigin.y - (y + 1) * qr.scale} ${qr.scale} ${qr.scale} re f`
                  : '',
              ),
            )
            .filter(Boolean)
            .join('\n'),
        ]
      : []),
    ...lines.map((line) => {
      const font = line.bold ? '/F2' : '/F1';
      return `BT ${font} ${line.size ?? 9} Tf 1 0 0 1 ${line.x} ${line.y} Tm (${escapeText(line.text)}) Tj ET`;
    }),
    // Cadre du document
    '0.78 0.81 0.84 RG 0.8 w 40 60 515 745 re S',
  ].join('\n');

  const objects: string[] = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
    `<< /Length ${Buffer.byteLength(content, 'latin1')} >>\nstream\n${content}\nendstream`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];

  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(pdf, 'latin1'));
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });

  const xrefOffset = Buffer.byteLength(pdf, 'latin1');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) {
    pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return Buffer.from(pdf, 'latin1');
}

/** Lien public de suivi, base sur l'URL du site si elle est connue. */
function trackingUrl(data: ReceiptData): string {
  const site = (data.siteUrl ?? '').replace(/\/+$/, '');
  if (!site) return data.trackingNumber;
  return `${site}/suivi?numero=${encodeURIComponent(data.trackingNumber)}`;
}

/** Matrice QR mise à l'échelle du coin réservé (jamais d'exception bloquante). */
function safeQr(value: string): { modules: boolean[][]; scale: number } | null {
  try {
    const { modules } = encodeQr(value);
    // 105 points pour 21 à 41 modules : au moins 2 points par module.
    const scale = Math.max(2, Math.floor(105 / modules.length));
    return { modules, scale };
  } catch {
    return null;
  }
}
