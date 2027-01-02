import "server-only";
import { loadVendor, type VendorContext } from "@/app/fournisseur/data";
import {
  ApiError,
  getVendorOrder,
  getVendorStats,
  getVendorWallet,
  listVendorClients,
  listVendorOrders,
  listVendorProducts,
  type VendorOrder,
} from "@/lib/api";
import type { ScreenKey } from "@/lib/i18n/screens";
import { readSession } from "@/lib/server-api";
import { effectiveStatus } from "@/lib/vendor-sales";
import { orderDoc, ordersTable, orderStatus } from "./orders";
import { reportTools, sumBy, type Query, type Tools } from "./tools";
import type { ReportDoc } from "./types";

type Session = Awaited<ReturnType<typeof readSession>>;
type Builder = (
  tools: Tools,
  query: Query,
  session: Session,
  context: VendorContext,
) => Promise<ReportDoc | null>;

const toRow = (order: VendorOrder) => ({
  ...order,
  status: effectiveStatus(order),
  totalCents: order.subtotalCents,
});

const BUILDERS: Record<string, Builder> = {
  async commandes(tools, _query, session, { vendor }) {
    const orders = await listVendorOrders(session);
    return {
      title: tools.t("commandes"),
      subtitle: vendor.name,
      file: "commandes",
      landscape: true,
      ...ordersTable(tools, orders.map(toRow)),
    };
  },

  async commande(tools, query, session, { vendor }) {
    try {
      const order = await getVendorOrder(query.get("id") ?? "", session);
      return { ...orderDoc(tools, { ...order, status: effectiveStatus(order) }), subtitle: vendor.name };
    } catch (cause) {
      if (cause instanceof ApiError && (cause.status === 404 || cause.status === 403)) return null;
      throw cause;
    }
  },

  async factures(tools, _query, session, { vendor }) {
    const { t, day, cents } = tools;
    const orders = (await listVendorOrders(session)).map(toRow);
    const totals = sumBy(
      orders.filter((order) => order.status !== "CANCELLED"),
      (order) => order.currency,
      (order) => order.totalCents,
    );
    return {
      title: t("factures"),
      subtitle: vendor.name,
      file: "factures",
      facts: [
        [t("total"), String(orders.length)],
        [t("montant-total"), totals.map(([currency, sum]) => cents(sum, currency)).join(", ") || "—"],
      ],
      tables: [
        {
          columns: [
            { label: t("date") },
            { label: t("facture"), width: 1.5 },
            { label: t("client"), width: 2 },
            { label: t("statut"), width: 1.2 },
            { label: t("montant"), align: "right", width: 1.3 },
          ],
          rows: orders.map((order) => [
            day(order.createdAt),
            `FAC-${order.reference.replace(/^CMD-?/i, "")}`,
            order.customerName,
            orderStatus(tools, order.status),
            cents(order.totalCents, order.currency),
          ]),
        },
      ],
    };
  },

  async clients({ t, day, cents }, _query, session, { vendor }) {
    const clients = await listVendorClients(session);
    return {
      title: t("clients"),
      subtitle: vendor.name,
      file: "clients",
      landscape: true,
      facts: [[t("total"), String(clients.length)]],
      tables: [
        {
          columns: [
            { label: t("nom"), width: 1.8 },
            { label: t("telephone"), width: 1.4 },
            { label: t("email"), width: 2 },
            { label: t("ville"), width: 1.2 },
            { label: t("commandes-n"), align: "right", width: 1 },
            { label: t("depense-total"), align: "right", width: 1.3 },
            { label: t("derniere"), width: 1.3 },
          ],
          rows: clients.map((row) => [
            row.fullName,
            row.phone,
            row.email ?? "—",
            row.city ?? "—",
            String(row.orders),
            cents(row.spentCents, row.currency),
            day(row.lastOrderAt),
          ]),
        },
      ],
    };
  },

  async produits({ t, cents }, _query, session, { vendor }) {
    const products = await listVendorProducts(session);
    return {
      title: t("stock"),
      subtitle: vendor.name,
      file: "inventaire",
      facts: [
        [t("articles"), String(products.length)],
        [t("en-vente"), String(products.filter((row) => row.published).length)],
        [t("ruptures"), String(products.filter((row) => row.stock === 0).length)],
      ],
      tables: [
        {
          columns: [
            { label: t("article"), width: 2.6 },
            { label: t("ref-article"), width: 1.1 },
            { label: t("rayon"), width: 1.3 },
            { label: t("prix"), align: "right", width: 1.2 },
            { label: t("stock-col"), align: "right", width: 0.9 },
            { label: t("en-vente"), width: 0.8 },
          ],
          rows: products.map((row) => [
            row.name,
            row.sku ?? "—",
            row.category ?? "—",
            cents(row.priceCents, row.currency),
            row.stock === null ? t("non-suivi") : String(row.stock),
            t(row.published ? "oui" : "non"),
          ]),
        },
      ],
    };
  },

  async portefeuille({ t, text, day, money }, _query, session, { vendor, isOwner }) {
    if (!isOwner) return null;
    const wallet = await getVendorWallet(session);
    return {
      title: t("portefeuille"),
      subtitle: vendor.name,
      file: "portefeuille",
      facts: [],
      tables: [
        {
          title: t("soldes"),
          columns: [
            { label: t("devise") },
            { label: text("portefeuille/disponible"), align: "right", width: 1.4 },
            { label: text("portefeuille/attente"), align: "right", width: 1.4 },
            { label: text("portefeuille/en-cours"), align: "right", width: 1.4 },
            { label: text("portefeuille/verse"), align: "right", width: 1.4 },
          ],
          rows: wallet.balances.map((row) => [
            row.currency,
            money(row.available, row.currency),
            money(row.pending, row.currency),
            money(row.inProgress, row.currency),
            money(row.paid, row.currency),
          ]),
        },
        {
          title: t("retraits"),
          columns: [
            { label: t("date") },
            { label: t("compte"), width: 2.4 },
            { label: t("statut"), width: 1.2 },
            { label: t("montant"), align: "right", width: 1.4 },
          ],
          rows: wallet.items.map((row) => [
            day(row.createdAt),
            row.method === "BANK"
              ? [row.bankName, row.accountNumber].filter(Boolean).join(" ")
              : `${row.operator} ${row.phone}`,
            text(`decaissement/etat-${row.status}` as ScreenKey),
            money(row.amount, row.currency ?? "XAF"),
          ]),
        },
      ],
    };
  },

  async activite(tools, _query, session, { vendor }) {
    const { t, cents } = tools;
    const [stats, orders] = await Promise.all([getVendorStats(session), listVendorOrders(session)]);
    return {
      title: t("ventes"),
      subtitle: vendor.name,
      file: "rapport-boutique",
      landscape: true,
      facts: [
        [t("ventes-total"), cents(stats.salesCents, stats.currency)],
        [t("commandes-n"), String(stats.orders)],
        [t("a-traiter"), String(stats.pending)],
        [t("articles"), String(stats.products)],
        [t("ruptures"), String(stats.outOfStock)],
      ],
      tables: ordersTable(tools, orders.map(toRow)).tables,
    };
  },
};

export async function vendorReport(kind: string, query: Query): Promise<ReportDoc | null> {
  if (!Object.hasOwn(BUILDERS, kind)) return null;
  const context = await loadVendor();
  if (!context) return null;
  return BUILDERS[kind](await reportTools(), query, await readSession(), context);
}
