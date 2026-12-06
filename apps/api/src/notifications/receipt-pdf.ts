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
};

const BRAND = 'MUANA BITINDA LOGISTIQUE';
const TAGLINE = 'Stockage, preparation, livraison et distribution';

/** Échappe une chaîne pour une chaîne littérale PDF (`(...)`). */
function escapeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, (mark) =>
      // Quelques accents conservés en Latin-1 dans le PDF.
      ({ a: 'a', e: 'e', i: 'i', o: 'o', u: 'u', c: 'c' })[
        mark as 'a' | 'e' | 'i' | 'o' | 'u' | 'c'
      ] ?? '',
    )
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
    // Emoji et symboles non imprimables.
    .replace(/[^\x20-\x7E]/g, '-');
}

const STATUS_LABELS: Record<string, string> = {
  PENDING: 'Enregistre',
  CONFIRMED: 'Confirme',
  PICKED_UP: 'Recupere',
  IN_TRANSIT: 'En transit',
  OUT_FOR_DELIVERY: 'En cours de livraison',
  DELIVERED: 'Livre',
  RETURNED: 'Retourne',
  CANCELLED: 'Annule',
};

const PAYMENT_LABELS: Record<string, string> = {
  UNPAID: 'Non paye',
  PARTIALLY_PAID: 'Partiellement paye',
  PAID: 'Paye',
  REFUNDED: 'Rembourse',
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
    { text: BRAND, x: 50, y: 785, size: 17, bold: true },
    { text: TAGLINE, x: 50, y: 768, size: 9 },
    { text: 'Brazzaville & Pointe-Noire - Congo', x: 50, y: 755, size: 9 },
    { text: 'RECU DE DEPOT', x: 50, y: 715, size: 15, bold: true },
    { text: 'Numero de suivi', x: 50, y: 690, size: 9 },
    { text: data.trackingNumber, x: 50, y: 672, size: 21, bold: true },
    { text: `Date du depot : ${dateFr(data.createdAt)}`, x: 50, y: 648, size: 9 },
    { text: `Livraison prevue : ${dateFr(data.expectedAt)}`, x: 50, y: 634, size: 9 },

    { text: 'EXPEDITEUR', x: 50, y: 600, size: 10, bold: true },
    { text: data.senderName, x: 50, y: 584, size: 10 },
    { text: `Tel. ${data.senderPhone}`, x: 50, y: 570, size: 9 },

    { text: 'DESTINATAIRE', x: 310, y: 600, size: 10, bold: true },
    { text: data.recipientName, x: 310, y: 584, size: 10 },
    { text: `Tel. ${data.recipientPhone}`, x: 310, y: 570, size: 9 },

    { text: 'TRAJET', x: 50, y: 535, size: 10, bold: true },
    {
      text: `${data.originCity ?? '-'} vers ${data.destinationCity ?? '-'}`,
      x: 50,
      y: 519,
      size: 10,
    },

    { text: 'COLIS', x: 50, y: 487, size: 10, bold: true },
    { text: data.description ?? 'Colis', x: 50, y: 471, size: 9 },
    {
      text: `Quantite : ${data.quantity}${
        data.weightKg !== null ? `  -  Poids : ${data.weightKg} kg` : ''
      }`,
      x: 50,
      y: 457,
      size: 9,
    },

    { text: 'PAIEMENT', x: 310, y: 487, size: 10, bold: true },
    { text: `Montant : ${money(data.price, data.currency)}`, x: 310, y: 471, size: 9 },
    {
      text: `Statut : ${PAYMENT_LABELS[data.paymentStatus] ?? data.paymentStatus}`,
      x: 310,
      y: 457,
      size: 9,
    },

    { text: 'STATUT DU COLIS', x: 50, y: 420, size: 10, bold: true },
    { text: STATUS_LABELS[data.status] ?? data.status, x: 50, y: 404, size: 9 },

    { text: 'CONDITIONS', x: 50, y: 360, size: 10, bold: true },
    {
      text: 'Ce recu fait foi de depot. Conservez-le et presentez-le au retrait.',
      x: 50,
      y: 344,
      size: 8,
    },
    {
      text: 'Le suivi est accessible a tout moment avec le numero ci-dessus.',
      x: 50,
      y: 332,
      size: 8,
    },
    {
      text: 'Signature du deposant : ______________________     Cachet du depot',
      x: 50,
      y: 290,
      size: 9,
    },
    {
      text: 'Document genere automatiquement - Muana Bitinda Logistique',
      x: 50,
      y: 90,
      size: 7,
    },
  ];

  const content = [
    '0.024 0.282 0.035 rg',
    '60 720 3 110 re f',
    '0 0 0 rg',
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
