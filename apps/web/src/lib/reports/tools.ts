import "server-only";
import type { Locale } from "@mb/shared";
import type { Shipment } from "@/lib/api";
import { dictionary } from "@/lib/i18n";
import { adminText, type AdminTranslator, type ScreenKey } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";
import { localeTag, shopMoney } from "@/lib/shop-format";
import type { ReportDoc } from "./types";

export type Query = URLSearchParams;

/** Lignes imprimées au plus : au-delà, le document le dit. */
export const MAX_ROWS = 500;

export const fillIn = (pattern: string, values: Record<string, string | number>) =>
  Object.entries(values).reduce((text, [key, value]) => text.replaceAll(`{${key}}`, String(value)), pattern);

export async function reportTools() {
  const locale: Locale = await currentLocale();
  const text: AdminTranslator = adminText(locale);
  const tag = localeTag(locale);
  // Le serveur vit en temps universel ; l'entreprise, à Brazzaville.
  const timeZone = "Africa/Brazzaville";
  const format = (value: string | null | undefined, options: Intl.DateTimeFormatOptions) => {
    const date = new Date(value ?? "");
    return Number.isNaN(date.getTime())
      ? "—"
      : new Intl.DateTimeFormat(tag, { timeZone, ...options }).format(date);
  };
  return {
    locale,
    text,
    /** `t("date")` : texte de la zone « impression ». */
    t: (key: string, values: Record<string, string | number> = {}) =>
      fillIn(text(`impression/${key}` as ScreenKey), values),
    words: dictionary(locale),
    day: (value: string | null | undefined) => format(value, { day: "2-digit", month: "2-digit", year: "numeric" }),
    moment: (value: string | null | undefined) =>
      format(value, { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }),
    month: (key: string) => format(`${key}-15T12:00:00Z`, { month: "long", year: "numeric" }),
    /** Montant en unités entières de sa devise. */
    money: (amount: number | null | undefined, currency: string) =>
      typeof amount === "number" ? shopMoney(Math.round(amount * 100), currency, locale) : "—",
    /** Montant en centimes (boutique). */
    cents: (amount: number, currency: string) => shopMoney(amount, currency, locale),
  };
}
export type Tools = Awaited<ReturnType<typeof reportTools>>;

/** Totaux par devise : deux devises ne s'additionnent jamais. */
export function sumBy<T>(rows: T[], currency: (row: T) => string, amount: (row: T) => number) {
  const totals = new Map<string, number>();
  for (const row of rows) totals.set(currency(row), (totals.get(currency(row)) ?? 0) + amount(row));
  return [...totals].sort((a, b) => b[1] - a[1]);
}

export const route = ({ t }: Tools, shipment: Shipment) =>
  t("vers", {
    de: shipment.originAgency?.city ?? shipment.originCity ?? shipment.originCountry,
    a: shipment.destinationAgency?.city ?? shipment.destinationCity ?? shipment.destinationCountry,
  });

/** Toutes les pages d'une liste, jusqu'à la limite d'impression. */
export async function allPages<T>(
  load: (page: number, pageSize: number) => Promise<{ data: T[]; meta: { total: number } }>,
): Promise<{ rows: T[]; total: number }> {
  const rows: T[] = [];
  let total = 0;
  for (let page = 1; rows.length < MAX_ROWS; page += 1) {
    const result = await load(page, 100);
    total = result.meta.total;
    rows.push(...result.data);
    if (result.data.length < 100 || rows.length >= total) break;
  }
  return { rows, total };
}

/** Tableau d'expéditions, commun à la liste, aux arrivages et au manifeste. */
export function shipmentTable(tools: Tools, rows: Shipment[], total: number): Pick<ReportDoc, "facts" | "tables" | "note"> {
  const { t, words, day, money } = tools;
  const weight = rows.reduce((sum, row) => sum + (row.weightKg ?? 0), 0);
  const packages = rows.reduce((sum, row) => sum + (row.quantity ?? 0), 0);
  const amounts = sumBy(rows, (row) => row.currency, (row) => row.price ?? 0);
  return {
    facts: [
      [t("nombre-colis"), String(rows.length)],
      [t("cartons"), String(packages)],
      [t("poids-total"), `${Math.round(weight * 100) / 100} kg`],
      [t("montant-total"), amounts.map(([currency, sum]) => money(sum, currency)).join(", ") || "—"],
    ],
    tables: [
      {
        columns: [
          { label: t("date"), width: 1.1 },
          { label: t("numero"), width: 1.7 },
          { label: t("expediteur"), width: 1.7 },
          { label: t("destinataire"), width: 1.9 },
          { label: t("trajet"), width: 2 },
          { label: t("cartons"), align: "right", width: 0.8 },
          { label: t("poids"), align: "right", width: 0.8 },
          { label: t("prix"), align: "right", width: 1.3 },
          { label: t("paiement"), width: 1 },
          { label: t("statut"), width: 1.1 },
        ],
        rows: rows.map((row) => [
          day(row.createdAt),
          row.trackingNumber,
          row.sender?.fullName ?? "—",
          [row.recipient?.fullName ?? "—", row.recipient?.phone].filter(Boolean).join(" "),
          route(tools, row),
          String(row.quantity ?? "—"),
          row.weightKg ? `${row.weightKg} kg` : "—",
          money(row.price, row.currency),
          words.payment[row.paymentStatus] ?? row.paymentStatus,
          words.status[row.status] ?? row.status,
        ]),
      },
    ],
    note: total > rows.length ? t("limite", { n: rows.length, total }) : undefined,
  };
}
