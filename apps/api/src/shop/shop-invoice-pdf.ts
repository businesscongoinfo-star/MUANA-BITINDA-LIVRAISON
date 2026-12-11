/**
 * Facture de commande boutique, au format PDF, générée sans dépendance.
 *
 * Même parti pris que le reçu de dépôt (`receipt-pdf.ts`) : un PDF 1.4 minimal
 * écrit à la main, plutôt qu'une bibliothèque de rendu lourde en environnement
 * serverless. La page est A4, en Latin-1 (WinAnsi) : les accents passent, les
 * emoji sont neutralisés.
 *
 * Ce que la facture doit permettre : un vendeur qui imprime ou envoie un
 * justificatif à son client, avec le détail des lignes, les totaux et la
 * référence de commande. Elle porte le nom de la boutique, pas la marque de la
 * plateforme — c'est la vente du vendeur.
 */

export type InvoiceLine = {
  name: string;
  quantity: number;
  unitPriceCents: number;
  lineTotalCents: number;
};

export type InvoiceData = {
  /** Numéro de facture stable : `FAC-` + référence de commande. */
  number: string;
  /** Référence de la commande d'origine (affichée aussi). */
  reference: string;
  createdAt: Date;
  /** Nom de la boutique émettrice. */
  vendorName: string;
  vendorCity?: string | null;
  vendorPhone?: string | null;
  vendorEmail?: string | null;
  /** Coordonnées du client, quand le vendeur y a droit. */
  customerName?: string | null;
  customerPhone?: string | null;
  customerCity?: string | null;
  customerAddress?: string | null;
  lines: InvoiceLine[];
  /** Sous-total, frais de livraison et total, en centimes. */
  subtotalCents: number;
  deliveryCents?: number;
  totalCents: number;
  currency: string;
  /** Statut de la commande, tel qu'affiché au client. */
  status: string;
  note?: string | null;
  contactEmail?: string | null;
};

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

function escapeText(value: string): string {
  return value
    .replace(
      /[\u00a0\u202f\u2009\u2018\u2019\u201c\u201d\u2013\u2014\u00ab\u00bb\u20ac]/g,
      (char) => LATIN1_SUBSTITUTES[char] ?? char,
    )
    .replace(/[^\x20-\x7E\x80-\xFF]/g, '-')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

const STATUS_LABELS: Record<string, string> = {
  NEW: 'Nouvelle',
  CONFIRMED: 'Confirmée',
  PREPARING: 'En préparation',
  READY: 'Prête',
  DELIVERED: 'Livrée',
  CANCELLED: 'Annulée',
};

const dateFr = (value: Date): string =>
  new Intl.DateTimeFormat('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(value);

const money = (cents: number, currency: string): string =>
  `${new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2 }).format(
    cents / 100,
  )} ${currency}`;

type Line = { text: string; x: number; y: number; size?: number; bold?: boolean };

/** Tronque un libellé trop long : au-delà, il sortirait du cadre. */
function clip(value: string, max: number): string {
  return value.length <= max ? value : `${value.slice(0, max - 1)}\u2026`;
}

export function buildInvoicePdf(data: InvoiceData): Buffer {
  const lines: Line[] = [
    { text: clip(data.vendorName.toUpperCase(), 40), x: 50, y: 786, size: 16, bold: true },
    {
      text: [data.vendorCity, data.vendorPhone, data.vendorEmail]
        .filter(Boolean)
        .join('  -  ')
        .slice(0, 90),
      x: 50,
      y: 768,
      size: 8.5,
    },
    { text: 'FACTURE', x: 50, y: 726, size: 15, bold: true },
    { text: `Numéro : ${data.number}`, x: 50, y: 704, size: 10, bold: true },
    { text: `Commande : ${data.reference}`, x: 50, y: 690, size: 9 },
    { text: `Date : ${dateFr(data.createdAt)}`, x: 50, y: 676, size: 9 },
    {
      text: `Statut : ${STATUS_LABELS[data.status] ?? data.status}`,
      x: 50,
      y: 662,
      size: 9,
    },

    { text: 'CLIENT', x: 330, y: 704, size: 10, bold: true },
    { text: clip(data.customerName ?? '-', 38), x: 330, y: 690, size: 10 },
    {
      text: clip(
        [data.customerPhone, data.customerCity].filter(Boolean).join('  -  ') || '-',
        44,
      ),
      x: 330,
      y: 676,
      size: 9,
    },
    {
      text: clip(data.customerAddress ?? '', 44),
      x: 330,
      y: 662,
      size: 8.5,
    },
  ];

  // En-tête du tableau puis une ligne par article.
  let y = 610;
  lines.push({ text: 'ARTICLE', x: 50, y, size: 9, bold: true });
  lines.push({ text: 'QTE', x: 320, y, size: 9, bold: true });
  lines.push({ text: 'PRIX UNITAIRE', x: 365, y, size: 9, bold: true });
  lines.push({ text: 'TOTAL', x: 470, y, size: 9, bold: true });
  lines.push({ text: '____________________________________________________________', x: 50, y: y - 4, size: 9 });

  y -= 22;
  for (const line of data.lines.slice(0, 14)) {
    lines.push({ text: clip(line.name, 46), x: 50, y, size: 9 });
    lines.push({ text: String(line.quantity), x: 320, y, size: 9 });
    lines.push({ text: money(line.unitPriceCents, data.currency), x: 365, y, size: 9 });
    lines.push({ text: money(line.lineTotalCents, data.currency), x: 470, y, size: 9 });
    y -= 18;
  }
  if (data.lines.length > 14) {
    lines.push({
      text: `... et ${data.lines.length - 14} autre(s) article(s)`,
      x: 50,
      y,
      size: 8,
    });
    y -= 18;
  }

  y -= 10;
  lines.push({ text: 'Sous-total', x: 365, y, size: 9, bold: true });
  lines.push({ text: money(data.subtotalCents, data.currency), x: 470, y, size: 9 });
  y -= 16;
  if (data.deliveryCents) {
    lines.push({ text: 'Livraison', x: 365, y, size: 9 });
    lines.push({ text: money(data.deliveryCents, data.currency), x: 470, y, size: 9 });
    y -= 16;
  }
  lines.push({ text: 'TOTAL', x: 365, y, size: 11, bold: true });
  lines.push({ text: money(data.totalCents, data.currency), x: 470, y, size: 11, bold: true });

  const noteY = Math.max(150, y - 40);
  if (data.note) {
    lines.push({ text: 'NOTE', x: 50, y: noteY, size: 9, bold: true });
    lines.push({ text: clip(data.note, 92), x: 50, y: noteY - 14, size: 8.5 });
  }

  lines.push({
    text: 'Facture générée automatiquement par la boutique. Aucun paiement en ligne n’est encaissé par ce document.',
    x: 50,
    y: 100,
    size: 7.5,
  });
  lines.push({
    text: `Document - ${data.vendorName}${data.contactEmail ? ` - ${data.contactEmail}` : ''}`,
    x: 50,
    y: 86,
    size: 7,
  });

  const content = [
    '0.024 0.282 0.035 rg',
    '50 744 3 58 re f',
    '0 0 0 rg',
    ...lines.map((line) => {
      const font = line.bold ? '/F2' : '/F1';
      return `BT ${font} ${line.size ?? 9} Tf 1 0 0 1 ${line.x} ${line.y} Tm (${escapeText(line.text)}) Tj ET`;
    }),
    '0.78 0.81 0.84 RG 0.8 w 40 70 515 735 re S',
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

/** Numéro de facture lisible et stable, dérivé de la commande. */
export function invoiceNumber(reference: string): string {
  return `FAC-${reference.replace(/^CMD-?/i, '').trim() || reference}`;
}
