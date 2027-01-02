import "server-only";
import type { ReportDoc } from "./types";

const headers = (type: string, file: string, inline: boolean) => ({
  "content-type": type,
  "content-disposition": `${inline ? "inline" : "attachment"}; filename="${file.replace(/[^\w.-]+/g, "-")}"`,
  "cache-control": "private, no-store",
});

export const pdfResponse = (bytes: Uint8Array, file: string, inline = false) =>
  new Response(bytes as Uint8Array<ArrayBuffer>, {
    headers: headers("application/pdf", `${file}.pdf`, inline),
  });

/** Tableur : séparateur « ; » et marque UTF-8, qu'Excel en français attend. */
export function csvResponse(doc: ReportDoc): Response {
  const cell = (value: string) => {
    const text = value.replace(/[\u00a0\u202f]/g, " ");
    // Une cellule qui commence par = + - @ serait exécutée comme une formule.
    const safe = /^[=+\-@\t]/.test(text) && !/^[+-]?[\d ]+([.,]\d+)?$/.test(text) ? `'${text}` : text;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const lines = doc.tables.flatMap((table) => [
    ...(table.title ? [[table.title]] : []),
    table.columns.map((column) => column.label),
    ...table.rows,
    ...(table.total ? [table.total] : []),
    [],
  ]);
  return new Response(`\ufeff${lines.map((line) => line.map(cell).join(";")).join("\r\n")}`, {
    headers: headers("text/csv; charset=utf-8", `${doc.file}.csv`, false),
  });
}
