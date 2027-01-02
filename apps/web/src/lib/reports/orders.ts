import "server-only";
import type { ShopOrderStatus, ShopPaymentStatus } from "@/lib/api";
import type { ScreenKey } from "@/lib/i18n/screens";
import { sumBy, type Tools } from "./tools";
import type { ReportDoc } from "./types";

const STATUS: Record<ShopOrderStatus, ScreenKey> = {
  NEW: "fournisseur/commande-nouvelle",
  CONFIRMED: "fournisseur/commande-confirmee",
  PREPARING: "fournisseur/en-preparation",
  READY: "fournisseur/prete",
  DELIVERED: "fournisseur/commande-livree",
  CANCELLED: "fournisseur/commande-annulee",
};

export const orderStatus = ({ text }: Tools, status: ShopOrderStatus) => text(STATUS[status] ?? STATUS.NEW);
const payment = ({ text }: Tools, status?: ShopPaymentStatus) =>
  text(`boutique/pay-${status ?? "COD"}` as ScreenKey);

type OrderRow = {
  reference: string;
  createdAt: string;
  status: ShopOrderStatus;
  paymentStatus?: ShopPaymentStatus;
  customerName: string;
  customerPhone: string;
  city: string | null;
  lines: { name: string; quantity: number }[];
  currency: string;
  totalCents: number;
};

export function ordersTable(tools: Tools, rows: OrderRow[]): Pick<ReportDoc, "facts" | "tables"> {
  const { t, day, cents } = tools;
  // Une commande annulée reste dans la liste, pas dans le total.
  const totals = sumBy(
    rows.filter((row) => row.status !== "CANCELLED"),
    (row) => row.currency,
    (row) => row.totalCents,
  );
  return {
    facts: [
      [t("commandes-n"), String(rows.length)],
      [t("montant-total"), totals.map(([currency, sum]) => cents(sum, currency)).join(", ") || "—"],
    ],
    tables: [
      {
        columns: [
          { label: t("date") },
          { label: t("reference"), width: 1.5 },
          { label: t("client"), width: 1.6 },
          { label: t("telephone"), width: 1.4 },
          { label: t("articles"), width: 2.8 },
          { label: t("montant"), align: "right", width: 1.3 },
          { label: t("paiement"), width: 1.6 },
          { label: t("statut"), width: 1.1 },
        ],
        rows: rows.map((row) => [
          day(row.createdAt),
          row.reference,
          row.customerName,
          row.customerPhone,
          row.lines.map((line) => `${line.quantity} × ${line.name}`).join(", "),
          cents(row.totalCents, row.currency),
          payment(tools, row.paymentStatus),
          orderStatus(tools, row.status),
        ]),
      },
    ],
  };
}

/** Bon d'une commande : il accompagne la préparation puis la remise. */
export function orderDoc(
  tools: Tools,
  order: {
    reference: string;
    createdAt: string;
    status: ShopOrderStatus;
    paymentStatus?: ShopPaymentStatus;
    currency: string;
    note: string | null;
    deliveryCents: number;
    totalCents: number;
    lines: { name: string; quantity: number; unitPriceCents: number; lineTotalCents: number }[];
    customer: {
      fullName: string;
      phone: string;
      address: string | null;
      city: string | null;
      country: string | null;
    };
  },
): ReportDoc {
  const { t, moment, cents } = tools;
  const { customer, currency } = order;
  return {
    title: t("bon", { n: order.reference }),
    file: `bon-${order.reference}`,
    facts: [
      [t("date"), moment(order.createdAt)],
      [t("statut"), orderStatus(tools, order.status)],
      [t("paiement"), payment(tools, order.paymentStatus)],
      [t("client"), customer.fullName],
      [t("telephone"), customer.phone],
      [
        t("adresse"),
        customer.address
          ? [customer.address, customer.city, customer.country].filter(Boolean).join(", ")
          : [t("retrait"), customer.city].filter(Boolean).join(", "),
      ],
    ],
    tables: [
      {
        columns: [
          { label: t("article"), width: 3 },
          { label: t("quantite"), align: "right", width: 0.7 },
          { label: t("prix-unitaire"), align: "right", width: 1.3 },
          { label: t("total"), align: "right", width: 1.3 },
        ],
        rows: [
          ...order.lines.map((line) => [
            line.name,
            String(line.quantity),
            cents(line.unitPriceCents, currency),
            cents(line.lineTotalCents, currency),
          ]),
          ...(order.deliveryCents > 0
            ? [[t("livraison"), "", "", cents(order.deliveryCents, currency)]]
            : []),
        ],
        total: [t("total"), "", "", cents(order.totalCents, currency)],
      },
    ],
    note: order.note ? t("message-client", { n: order.note }) : undefined,
  };
}
