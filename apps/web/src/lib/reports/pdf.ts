import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  PDFDocument,
  rgb,
  StandardFonts,
  type PDFFont,
  type PDFImage,
  type PDFPage,
} from "pdf-lib";
import qrcode from "qrcode-generator";
import { API_URL, type Shipment } from "@/lib/api";
import { brand, brandRest } from "@/lib/brand";
import type { ReportDoc, ReportTable } from "./types";

/**
 * PDF fabriqués sur le serveur.
 *
 * Ils servent quand la fenêtre ne sait pas imprimer (application installée,
 * navigateur intégré à WhatsApp ou Facebook) et pour archiver. Les polices
 * standard du format suffisent : aucun fichier de police à transporter.
 */
const INK = rgb(0.06, 0.08, 0.1);
const MUTED = rgb(0.34, 0.38, 0.36);
const LINE = rgb(0.82, 0.85, 0.83);
const GREEN = rgb(0.04, 0.16, 0.12);
const WHITE = rgb(1, 1, 1);
const MM = 72 / 25.4;

type Fonts = { regular: PDFFont; bold: PDFFont };

const charsets = new WeakMap<PDFFont, Set<number>>();

/** Retire ce que la police ne sait pas écrire ; une seule lettre inconnue ferait échouer tout le PDF. */
function clean(text: string, font: PDFFont): string {
  let known = charsets.get(font);
  if (!known) charsets.set(font, (known = new Set(font.getCharacterSet())));
  let out = "";
  for (const char of text
    .replace(/[\u00a0\u202f\u2009\n\r\t]/g, " ")
    .replace(/→/g, "-")
    .replace(/\u2212/g, "-")) {
    if (known.has(char.codePointAt(0)!)) out += char;
    else {
      const plain = char.normalize("NFD").replace(/\p{M}/gu, "");
      out += plain && [...plain].every((part) => known.has(part.codePointAt(0)!)) ? plain : "";
    }
  }
  return out;
}

/** Coupe un texte en lignes ; un mot plus large que la colonne est coupé aussi. */
function wrap(text: string, font: PDFFont, size: number, width: number, max = 3): string[] {
  const lines: string[] = [];
  let line = "";
  const fits = (value: string) => font.widthOfTextAtSize(value, size) <= width;
  for (let word of clean(text, font).split(" ").filter(Boolean)) {
    if (fits(line ? `${line} ${word}` : word)) {
      line = line ? `${line} ${word}` : word;
      continue;
    }
    if (line) lines.push(line);
    while (!fits(word) && word.length > 1) {
      let cut = word.length - 1;
      while (cut > 1 && !fits(word.slice(0, cut))) cut -= 1;
      lines.push(word.slice(0, cut));
      word = word.slice(cut);
    }
    line = word;
  }
  if (line) lines.push(line);
  if (lines.length <= max) return lines.length ? lines : [""];
  let last = lines[max - 1];
  while (last && !fits(`${last}…`)) last = last.slice(0, -1);
  return [...lines.slice(0, max - 1), `${last}…`];
}

/** Logo de la plateforme ; un format que le PDF ne sait pas lire est simplement omis. */
async function embedLogo(pdf: PDFDocument): Promise<PDFImage | null> {
  try {
    if (brand().logoVersion) {
      const response = await fetch(`${API_URL}/site/logo`, { signal: AbortSignal.timeout(5_000) });
      const bytes = await response.arrayBuffer();
      const type = response.headers.get("content-type");
      if (type === "image/png") return await pdf.embedPng(bytes);
      if (type === "image/jpeg") return await pdf.embedJpg(bytes);
      return null;
    }
    return await pdf.embedPng(
      await readFile(path.join(process.cwd(), "public", "brand", "logo.png")),
    );
  } catch {
    return null;
  }
}

async function start(title: string) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(title);
  pdf.setAuthor(brand().name);
  pdf.setProducer(brand().short);
  const fonts: Fonts = {
    regular: await pdf.embedFont(StandardFonts.Helvetica),
    bold: await pdf.embedFont(StandardFonts.HelveticaBold),
  };
  return { pdf, fonts, logo: await embedLogo(pdf) };
}

function drawLogo(page: PDFPage, logo: PDFImage | null, x: number, top: number, side: number) {
  if (!logo) return 0;
  const size = logo.scaleToFit(side, side);
  page.drawImage(logo, { x, y: top - size.height, ...size });
  return size.width + side * 0.25;
}

/** Rapport, bordereau ou bon de commande : en-tête, repères, tableaux, pied. */
export async function reportPdf(doc: ReportDoc, printed: string): Promise<Uint8Array> {
  const { pdf, fonts, logo } = await start(doc.title);
  const size: [number, number] = doc.landscape ? [841.89, 595.28] : [595.28, 841.89];
  const margin = 36;
  const width = size[0] - margin * 2;
  const floor = margin + 22;
  let page = pdf.addPage(size);
  let y = size[1] - margin;

  const put = (
    text: string,
    x: number,
    top: number,
    fontSize: number,
    { bold = false, color = INK, right = 0 }: { bold?: boolean; color?: typeof INK; right?: number } = {},
  ) => {
    const font = bold ? fonts.bold : fonts.regular;
    const value = clean(text, font);
    page.drawText(value, {
      x: right ? right - font.widthOfTextAtSize(value, fontSize) : x,
      y: top - fontSize,
      size: fontSize,
      font,
      color,
    });
  };
  const next = () => {
    page = pdf.addPage(size);
    y = size[1] - margin;
  };

  const shift = drawLogo(page, logo, margin, y, 40);
  put(brand().name, margin + shift, y - 6, 12, { bold: true });
  put(printed, margin + shift, y - 23, 8.5, { color: MUTED });
  y -= 58;
  put(doc.title, margin, y, 19, { bold: true });
  y -= 25;
  if (doc.subtitle) {
    put(doc.subtitle, margin, y, 10, { color: MUTED });
    y -= 16;
  }
  y -= 6;

  const perRow = doc.landscape ? 5 : 3;
  for (let i = 0; i < doc.facts.length; i += perRow) {
    const slice = doc.facts.slice(i, i + perRow);
    const cell = width / perRow;
    const values = slice.map(([, value]) => wrap(value, fonts.bold, 11, cell - 10, 2));
    slice.forEach(([label], index) => {
      const x = margin + cell * index;
      put(label, x, y, 8.5, { color: MUTED });
      values[index].forEach((line, row) => put(line, x, y - 12 - row * 13, 11, { bold: true }));
    });
    y -= 22 + Math.max(...values.map((lines) => lines.length)) * 13;
  }

  const drawTable = (table: ReportTable) => {
    const fontSize = doc.landscape || table.columns.length > 5 ? 8.5 : 9.5;
    const leading = fontSize + 2.5;
    const sum = table.columns.reduce((total, column) => total + (column.width ?? 1), 0);
    const widths = table.columns.map((column) => ((column.width ?? 1) / sum) * width);
    const offsets = widths.map((_, i) => margin + widths.slice(0, i).reduce((a, b) => a + b, 0));

    const header = () => {
      const labels = table.columns.map((column, i) =>
        wrap(column.label, fonts.bold, fontSize, widths[i] - 10, 2),
      );
      const height = Math.max(...labels.map((lines) => lines.length)) * leading + 8;
      page.drawRectangle({ x: margin, y: y - height, width, height, color: GREEN });
      labels.forEach((lines, i) =>
        lines.forEach((line, row) =>
          put(line, offsets[i] + 5, y - 5 - row * leading, fontSize, {
            bold: true,
            color: WHITE,
            right: table.columns[i].align === "right" ? offsets[i] + widths[i] - 5 : 0,
          }),
        ),
      );
      y -= height;
    };
    const row = (cells: string[], bold = false) => {
      const font = bold ? fonts.bold : fonts.regular;
      const lines = cells.map((cell, i) => wrap(cell, font, fontSize, widths[i] - 10));
      const height = Math.max(...lines.map((cell) => cell.length)) * leading + 7;
      if (y - height < floor) {
        next();
        header();
      }
      lines.forEach((cell, i) =>
        cell.forEach((line, index) =>
          put(line, offsets[i] + 5, y - 4 - index * leading, fontSize, {
            bold,
            right: table.columns[i].align === "right" ? offsets[i] + widths[i] - 5 : 0,
          }),
        ),
      );
      y -= height;
      page.drawLine({
        start: { x: margin, y },
        end: { x: margin + width, y },
        thickness: bold ? 1 : 0.5,
        color: bold ? INK : LINE,
      });
    };

    y -= 8;
    if (y - 70 < floor) next();
    if (table.title) {
      put(table.title, margin, y, 12, { bold: true });
      y -= 20;
    }
    header();
    table.rows.forEach((cells) => row(cells));
    if (table.total) row(table.total, true);
    y -= 10;
  };
  doc.tables.forEach(drawTable);

  if (doc.note) {
    for (const line of wrap(doc.note, fonts.regular, 9, width, 8)) {
      if (y - 12 < floor) next();
      put(line, margin, y, 9, { color: MUTED });
      y -= 12;
    }
  }

  const pages = pdf.getPages();
  pages.forEach((sheet, index) => {
    page = sheet;
    put(brand().name, margin, margin + 6, 8, { color: MUTED });
    put(`${index + 1} / ${pages.length}`, 0, margin + 6, 8, { color: MUTED, right: margin + width });
  });
  return pdf.save();
}

export type LabelText = {
  carton: string;
  tracking: string;
  from: string;
  to: string;
  phone: string;
  parcels: string;
  scan: string;
};

/** Talons : un par carton, en rouleau 100 × 150 mm ou quatre par feuille A4. */
export async function labelsPdf(
  shipment: Shipment,
  { format, copies, link, text }: { format: "label" | "a4"; copies: number; link: string; text: LabelText },
): Promise<Uint8Array> {
  const { pdf, fonts, logo } = await start(shipment.trackingNumber);
  const roll: [number, number] = [100 * MM, 150 * MM];
  const a4: [number, number] = [595.28, 841.89];
  const width = format === "label" ? roll[0] : (a4[0] - 24 * MM) / 2;
  const height = format === "label" ? roll[1] : (a4[1] - 24 * MM) / 2;

  const qr = qrcode(0, "M");
  qr.addData(link);
  qr.make();
  const modules = qr.getModuleCount();

  let page!: PDFPage;
  for (let copy = 0; copy < copies; copy += 1) {
    const slot = format === "label" ? 0 : copy % 4;
    if (slot === 0) page = pdf.addPage(format === "label" ? roll : a4);
    const left = format === "label" ? 0 : 8 * MM + (slot % 2) * (width + 8 * MM);
    const top = format === "label" ? height : a4[1] - 8 * MM - Math.floor(slot / 2) * (height + 8 * MM);
    if (format === "a4") {
      page.drawRectangle({
        x: left,
        y: top - height,
        width,
        height,
        borderColor: INK,
        borderWidth: 1,
      });
    }
    const pad = 5 * MM;
    const x = left + pad;
    const inner = width - pad * 2;
    /** Écrit sous `from` et rend la hauteur de la ligne suivante. */
    const put = (
      value: string,
      px: number,
      from: number,
      size: number,
      { bold = false, max = inner, lines = 1 }: { bold?: boolean; max?: number; lines?: number } = {},
    ): number => {
      const font = bold ? fonts.bold : fonts.regular;
      const rows = wrap(value, font, size, max, lines);
      rows.forEach((line, i) =>
        page.drawText(line, { x: px, y: from - size - i * (size + 2), size, font, color: rgb(0, 0, 0) }),
      );
      return from - rows.length * (size + 2);
    };
    const rule = (at: number) =>
      page.drawLine({ start: { x, y: at }, end: { x: x + inner, y: at }, thickness: 0.7, color: INK });

    const head = top - pad;
    const shift = drawLogo(page, logo, x, head, 30);
    const name = put(brand().short, x + shift, head, 10, { bold: true, max: inner * 0.5 });
    put(brandRest(), x + shift, name, 8, { max: inner * 0.5 });
    const side = [
      ...(copies > 1 ? [`${text.carton} ${copy + 1} / ${copies}`] : []),
      shipment.priority === "EXPRESS" ? "EXPRESS" : "STANDARD",
    ];
    side.forEach((line, i) => {
      const font = i === 0 ? fonts.bold : fonts.regular;
      page.drawText(line, {
        x: x + inner - font.widthOfTextAtSize(line, 9),
        y: head - 10 - i * 12,
        size: 9,
        font,
      });
    });
    rule(head - 36);

    const label = put(text.tracking, x, head - 44, 8) - 2;
    // Lu de loin sur un carton empilé : aussi grand que la largeur le permet.
    const big = Math.min(26, (inner / fonts.bold.widthOfTextAtSize(shipment.trackingNumber, 10)) * 10);
    page.drawText(shipment.trackingNumber, { x, y: label - big, size: big, font: fonts.bold });

    const half = inner / 2 - 6;
    const person = (px: number, title: string, who: string, place: string) => {
      const afterTitle = put(title, px, label - big - 12, 8, { max: half });
      const afterName = put(who, px, afterTitle, 10.5, { bold: true, max: half, lines: 2 });
      return put(place, px, afterName, 9.5, { max: half, lines: 2 });
    };
    const people = Math.min(
      person(
        x,
        text.from,
        shipment.sender?.fullName ?? "-",
        shipment.originAgency?.name ?? shipment.originCity ?? shipment.originCountry,
      ),
      person(
        x + half + 12,
        text.to,
        shipment.recipient?.fullName ?? "-",
        shipment.destinationAgency?.name ?? shipment.destinationCity ?? shipment.destinationCountry,
      ),
    );
    const details = put(
      [
        [shipment.originCity ?? shipment.originCountry, shipment.destinationCity ?? shipment.destinationCountry].join(" - "),
        shipment.weightKg ? `${shipment.weightKg} kg` : "",
        `${shipment.quantity} ${text.parcels}`,
      ]
        .filter(Boolean)
        .join(", "),
      x,
      people - 6,
      9.5,
      { lines: 2 },
    );
    const phone = put(`${text.phone} ${shipment.recipient?.phone ?? "-"}`, x, details, 11, { bold: true }) - 4;
    rule(phone);
    const y = phone - 8;

    // Le code occupe la place qui reste, marge blanche comprise.
    const code = Math.min(56 * MM, y - (top - height) - pad);
    const unit = code / (modules + 4);
    for (let row = 0; row < modules; row += 1) {
      for (let column = 0; column < modules; ) {
        let run = 0;
        while (column + run < modules && qr.isDark(row, column + run)) run += 1;
        if (run) {
          page.drawRectangle({
            x: x + (column + 2) * unit,
            y: y - (row + 3) * unit,
            width: run * unit,
            height: unit,
            color: rgb(0, 0, 0),
          });
        }
        column += run || 1;
      }
    }
    put(text.scan, x + code + 4, y - code * 0.35, 9.5, { max: inner - code - 4, lines: 5 });
  }
  return pdf.save();
}
