import "server-only";
import { resolveRange } from "@/app/admin/finance/range";
import {
  getAuditLog,
  getFinance,
  getOfficeBoard,
  getShipment,
  getStats,
  listAgencies,
  listContainers,
  listCustomers,
  listPayouts,
  listQuotes,
  listShipments,
  listShopOrders,
  type Shipment,
} from "@/lib/api";
import type { ScreenKey } from "@/lib/i18n/screens";
import { readSession } from "@/lib/server-api";
import { isMotoReport, motoAdminReport } from "./moto";
import { orderDoc, ordersTable } from "./orders";
import { allPages, reportTools, route, shipmentTable, type Query, type Tools } from "./tools";
import type { ReportDoc } from "./types";

type Session = Awaited<ReturnType<typeof readSession>>;
type Builder = (tools: Tools, query: Query, session: Session) => Promise<ReportDoc | null>;

const get = (query: Query, key: string) => query.get(key) || undefined;

/** Reçu remis au client par le guichet. */
function receipt(tools: Tools, shipment: Shipment): ReportDoc {
  const { t, words, moment, money } = tools;
  const extras = shipment.extras ?? [];
  const person = (who: Shipment["sender"]) =>
    [who?.fullName ?? "—", who?.phone, who?.city].filter(Boolean).join(", ");
  return {
    title: t("recu"),
    subtitle: shipment.trackingNumber,
    file: `recu-${shipment.trackingNumber}`,
    facts: [
      [t("numero-suivi"), shipment.trackingNumber],
      [t("enregistre-le"), moment(shipment.createdAt)],
      [t("statut"), words.status[shipment.status]],
      [t("expediteur"), person(shipment.sender)],
      [t("destinataire"), person(shipment.recipient)],
      [t("trajet"), route(tools, shipment)],
      [t("contenu"), shipment.description ?? "—"],
      [t("cartons"), String(shipment.quantity)],
      [t("poids"), shipment.weightKg ? `${shipment.weightKg} kg` : "—"],
      [t("prevue"), moment(shipment.expectedAt)],
      [t("livre-le"), moment(shipment.deliveredAt)],
      [t("paiement"), words.payment[shipment.paymentStatus]],
    ],
    tables: [
      {
        columns: [{ label: t("libelle"), width: 3 }, { label: t("montant"), align: "right" }],
        rows: [
          [t("transport"), money(shipment.price, shipment.currency)],
          // Ces frais sont déjà compris dans le prix.
          ...extras.map((line) => [t("dont", { n: line.label }), money(line.amount, shipment.currency)]),
        ],
        total: [t("total"), money(shipment.price, shipment.currency)],
      },
    ],
    note: t("conserver"),
  };
}

const BUILDERS: Record<string, Builder> = {
  async colis(tools, query, session) {
    const status = get(query, "status");
    const { rows, total } = await allPages((page, pageSize) =>
      listShipments(
        {
          status,
          search: get(query, "search"),
          agencyId: get(query, "agency"),
          destinationCountry: get(query, "country"),
          page,
          pageSize,
        },
        session,
      ),
    );
    return {
      title: tools.t("colis"),
      subtitle: [status && tools.words.status[status as Shipment["status"]], get(query, "search")]
        .filter(Boolean)
        .join(", "),
      file: "expeditions",
      landscape: true,
      ...shipmentTable(tools, rows, total),
    };
  },

  async arrivages(tools, query, session) {
    const filters = Object.fromEntries(
      ["bucket", "search", "originCountry", "destinationCountry", "transportMode", "createdFrom", "etaFrom"].map(
        (key) => [key, get(query, key)],
      ),
    );
    const { rows, total } = await allPages((page, pageSize) =>
      getOfficeBoard({ ...filters, page, pageSize }, session),
    );
    return {
      title: tools.t("arrivages"),
      file: "arrivages",
      landscape: true,
      ...shipmentTable(tools, rows, total),
    };
  },

  async conteneur(tools, query, session) {
    const { t, day } = tools;
    const id = get(query, "id");
    const container = (await listContainers(session)).find((item) => item.id === id);
    if (!container) return null;
    const { rows, total } = await allPages((page, pageSize) =>
      listShipments({ containerId: container.id, page, pageSize }, session),
    );
    const table = shipmentTable(tools, rows, total);
    return {
      title: t("manifeste", { n: container.number }),
      file: `manifeste-${container.number}`,
      landscape: true,
      ...table,
      facts: [
        [t("depart"), [container.departurePort, day(container.departureAt)].filter((v) => v && v !== "—").join(", ") || "—"],
        [t("arrivee"), [container.arrivalPort, day(container.arrivalAt)].filter((v) => v && v !== "—").join(", ") || "—"],
        [t("transporteur"), container.carrier ?? "—"],
        [t("connaissement"), container.billOfLading ?? "—"],
        [t("scelle"), container.sealNumber ?? "—"],
        ...table.facts,
      ],
    };
  },

  async conteneurs({ t, day }, _query, session) {
    const rows = await listContainers(session);
    return {
      title: t("conteneurs"),
      file: "conteneurs",
      landscape: true,
      facts: [[t("total"), String(rows.length)]],
      tables: [
        {
          columns: [
            { label: t("numero"), width: 1.5 },
            { label: t("trajet"), width: 2 },
            { label: t("depart") },
            { label: t("transporteur"), width: 1.3 },
            { label: t("connaissement"), width: 1.3 },
            { label: t("nombre-colis"), align: "right", width: 0.7 },
            { label: t("cartons"), align: "right", width: 0.7 },
            { label: t("poids"), align: "right" },
            { label: t("statut") },
          ],
          rows: rows.map((row) => [
            row.number,
            t("vers", { de: row.departurePort ?? "—", a: row.arrivalPort ?? "—" }),
            day(row.departureAt),
            row.carrier ?? "—",
            row.billOfLading ?? "—",
            String(row.shipments ?? 0),
            String(row.parcels ?? 0),
            `${row.weightKg ?? 0} kg`,
            row.status,
          ]),
        },
      ],
    };
  },

  async recu(tools, query, session) {
    const shipment = await getShipment(get(query, "id") ?? "", session);
    return shipment && receipt(tools, shipment);
  },

  async finance(tools, query, session) {
    const { t, words, day, month, money } = tools;
    const range = resolveRange(Object.fromEntries(query));
    const currency = (get(query, "currency") ?? "USD").toUpperCase();
    const agencyId = get(query, "agency");
    const [data, agencies] = await Promise.all([
      getFinance({ ...range, agencyId, currency }, session),
      agencyId ? listAgencies({ pageSize: 100 }, session).catch(() => null) : null,
    ]);
    const { totals } = data;
    const cash = totals.revenue + totals.manualRevenue;
    const sum = (amount: number) => money(amount, currency);
    return {
      title: t("finance"),
      subtitle:
        range.from && range.to
          ? t("periode-plage", { de: day(range.from), a: day(range.to) })
          : range.from || range.to
            ? day(range.from ?? range.to)
            : t("periode-tout"),
      file: `finance-${range.from ?? "debut"}-${range.to ?? "fin"}`,
      facts: [
        [t("encaisse"), sum(cash)],
        [t("a-encaisser"), sum(totals.outstanding)],
        [t("depenses"), sum(totals.expenses)],
        [t("solde"), sum(cash - totals.expenses)],
        [t("nombre-colis"), String(totals.parcels)],
        [t("payes"), String(totals.paid)],
        ...(agencyId
          ? ([[t("agence"), agencies?.data.find((item) => item.id === agencyId)?.name ?? agencyId]] as [string, string][])
          : []),
      ],
      tables: [
        ...(data.agencies.length
          ? [
              {
                title: t("par-agence"),
                columns: [
                  { label: t("agence"), width: 2.5 },
                  { label: t("nombre-colis"), align: "right" as const },
                  { label: t("payes"), align: "right" as const },
                  { label: t("encaisse"), align: "right" as const, width: 1.5 },
                ],
                rows: data.agencies.map((row) => [row.name, String(row.parcels), String(row.paid), sum(row.revenue)]),
              },
            ]
          : []),
        ...(data.monthly.length
          ? [
              {
                title: t("par-mois"),
                columns: [
                  { label: t("mois"), width: 2.5 },
                  { label: t("nombre-colis"), align: "right" as const },
                  { label: t("payes"), align: "right" as const },
                  { label: t("encaisse"), align: "right" as const, width: 1.5 },
                ],
                rows: data.monthly.map((row) => [month(row.key), String(row.parcels), String(row.paid), sum(row.revenue)]),
              },
            ]
          : []),
        ...(data.entries.length
          ? [
              {
                title: t("ecritures"),
                columns: [
                  { label: t("date") },
                  { label: t("type") },
                  { label: t("note"), width: 2.5 },
                  { label: t("agence"), width: 1.5 },
                  { label: t("montant"), align: "right" as const, width: 1.3 },
                ],
                rows: data.entries.map((row) => [
                  day(row.date),
                  t(row.type === "DEPENSE" ? "depense" : "recette"),
                  row.note ?? "",
                  row.agency ?? "—",
                  money(row.type === "DEPENSE" ? -row.amount : row.amount, row.currency),
                ]),
              },
            ]
          : []),
        {
          title: t("detail-colis"),
          columns: [
            { label: t("date") },
            { label: t("numero"), width: 1.6 },
            { label: t("agence"), width: 1.6 },
            { label: t("prix"), align: "right", width: 1.3 },
            { label: t("paiement") },
            { label: t("statut"), width: 1.2 },
          ],
          rows: data.rows.map((row) => [
            day(row.createdAt),
            row.trackingNumber,
            row.agency,
            money(row.price, row.currency),
            words.payment[row.paymentStatus as keyof typeof words.payment] ?? row.paymentStatus,
            words.status[row.status as keyof typeof words.status] ?? row.status,
          ]),
        },
      ],
      note:
        totals.parcels > data.rows.length
          ? t("limite", { n: data.rows.length, total: totals.parcels })
          : undefined,
    };
  },

  async decaissements({ t, text, day, money }, _query, session) {
    const { items } = await listPayouts(session);
    return {
      title: text("decaissement/titre"),
      file: "decaissements",
      landscape: true,
      facts: [[t("total"), String(items.length)]],
      tables: [
        {
          columns: [
            { label: t("date") },
            { label: text("decaissement/beneficiaire"), width: 1.8 },
            { label: t("compte"), width: 1.8 },
            { label: text("decaissement/motif"), width: 2 },
            { label: t("montant"), align: "right", width: 1.2 },
            { label: text("decaissement/frais"), align: "right" },
            { label: t("statut") },
          ],
          rows: items.map((row) => [
            day(row.createdAt),
            [row.recipientName, row.vendorName].filter(Boolean).join(", "),
            row.method === "BANK"
              ? [row.bankName, row.accountNumber].filter(Boolean).join(" ")
              : `${row.operator} ${row.phone}`,
            row.reason,
            money(row.amount, row.currency ?? "XAF"),
            row.fee === null ? "—" : money(row.fee, row.currency ?? "XAF"),
            text(`decaissement/etat-${row.status}` as ScreenKey),
          ]),
        },
      ],
    };
  },

  async clients({ t, day }, query, session) {
    const { rows, total } = await allPages((page, pageSize) =>
      listCustomers({ search: get(query, "search"), type: get(query, "type"), page, pageSize }, session),
    );
    return {
      title: t("clients"),
      subtitle: get(query, "search"),
      file: "clients",
      landscape: true,
      facts: [[t("total"), String(total)]],
      tables: [
        {
          columns: [
            { label: t("nom"), width: 2 },
            { label: t("telephone"), width: 1.4 },
            { label: t("email"), width: 2 },
            { label: t("ville"), width: 1.3 },
            { label: t("envois"), align: "right", width: 0.8 },
            { label: t("receptions"), align: "right", width: 0.8 },
            { label: t("enregistre-le") },
          ],
          rows: rows.map((row) => [
            row.fullName,
            row.phone,
            row.email ?? "—",
            [row.city, row.country].filter(Boolean).join(", ") || "—",
            row.counts ? String(row.counts.sent) : "—",
            row.counts ? String(row.counts.received) : "—",
            day(row.createdAt),
          ]),
        },
      ],
      note: total > rows.length ? t("limite", { n: rows.length, total }) : undefined,
    };
  },

  async devis({ t, text, day, money }, query, session) {
    const result = await listQuotes(session);
    const status = get(query, "status");
    const rows = (result.data ?? []).filter((row) => !status || row.status === status);
    return {
      title: t("devis"),
      file: "devis",
      landscape: true,
      facts: [[t("total"), String(rows.length)]],
      tables: [
        {
          columns: [
            { label: t("date") },
            { label: t("reference"), width: 1.4 },
            { label: t("client"), width: 1.6 },
            { label: t("telephone"), width: 1.4 },
            { label: t("trajet"), width: 2 },
            { label: t("marchandise"), width: 1.5 },
            { label: t("poids"), align: "right", width: 0.8 },
            { label: t("montant"), align: "right", width: 1.2 },
            { label: t("statut"), width: 1.1 },
          ],
          rows: rows.map((row) => [
            day(row.createdAt),
            row.reference,
            row.fullName,
            row.phone,
            t("vers", { de: row.originCity || row.originCountry, a: row.destinationCity || row.destinationCountry }),
            row.goodsType,
            row.weightKg ? `${row.weightKg} kg` : "—",
            money(row.quotedAmount, row.currency ?? "USD"),
            text(QUOTE_STATUS[row.status]),
          ]),
        },
      ],
    };
  },

  async historique({ t, words, moment }, query, session) {
    const log = await getAuditLog({ search: get(query, "search"), limit: 200 }, session);
    const labels = words.statuses.audit as Record<string, string>;
    return {
      title: t("historique"),
      subtitle: get(query, "search"),
      file: "historique",
      landscape: true,
      facts: [[t("total"), String(log.total)]],
      tables: [
        {
          columns: [
            { label: t("date"), width: 1.3 },
            { label: t("action"), width: 1.8 },
            { label: t("cible"), width: 1.6 },
            { label: t("champs"), width: 2.4 },
            { label: t("auteur"), width: 1.4 },
          ],
          rows: log.entries.map((row) => [
            moment(row.createdAt),
            labels[row.action] ?? row.action,
            row.target ?? "—",
            row.detail ?? row.fields.join(", "),
            row.actorName ?? "—",
          ]),
        },
      ],
      note: log.total > log.entries.length ? t("limite", { n: log.entries.length, total: log.total }) : undefined,
    };
  },

  async activite({ t, words, day, money }, _query, session) {
    const stats = await getStats(session);
    const period = (key: "recent" | "previous") => stats[key];
    const amounts = (key: "recent" | "previous") =>
      Object.entries(period(key)?.revenues ?? {})
        .map(([currency, sum]) => money(sum, currency))
        .join(", ") || "—";
    return {
      title: t("activite"),
      file: "activite",
      facts: [
        [t("nombre-colis"), String(stats.total)],
        [t("actifs"), String(stats.active)],
        [t("livres"), String(stats.delivered)],
        [t("annules"), String(stats.cancelled)],
        [t("retard"), String(stats.late ?? "—")],
        [t("nb-clients"), String(stats.customers)],
        [t("nb-agences"), String(stats.agencies)],
      ],
      tables: [
        {
          title: t("trente"),
          columns: [
            { label: t("indicateur"), width: 1.5 },
            { label: t("trente"), align: "right", width: 1.5 },
            { label: t("trente-avant"), align: "right", width: 1.5 },
          ],
          rows: [
            [t("crees"), String(period("recent")?.created ?? "—"), String(period("previous")?.created ?? "—")],
            [t("livres"), String(period("recent")?.delivered ?? "—"), String(period("previous")?.delivered ?? "—")],
            [t("encaisse"), amounts("recent"), amounts("previous")],
          ],
        },
        {
          title: t("par-statut"),
          columns: [{ label: t("statut"), width: 3 }, { label: t("nombre-colis"), align: "right" }],
          rows: Object.entries(stats.byStatus).map(([status, count]) => [
            words.status[status as keyof typeof words.status] ?? status,
            String(count),
          ]),
          total: [t("total"), String(stats.total)],
        },
        ...(stats.daily?.length
          ? [
              {
                title: t("par-jour"),
                columns: [
                  { label: t("date"), width: 2 },
                  { label: t("crees"), align: "right" as const },
                  { label: t("livres"), align: "right" as const },
                ],
                rows: stats.daily.map((row) => [day(row.date), String(row.created), String(row.delivered)]),
              },
            ]
          : []),
      ],
    };
  },

  async commandes(tools, query, session) {
    const { data } = await listShopOrders(
      { status: get(query, "status"), search: get(query, "search") },
      session,
    );
    return {
      title: tools.t("commandes"),
      file: "commandes",
      landscape: true,
      ...ordersTable(
        tools,
        data.map((row) => ({ ...row, customerName: row.fullName, customerPhone: row.phone })),
      ),
      note: undefined,
    };
  },

  async commande(tools, query, session) {
    const { data } = await listShopOrders({}, session);
    const order = data.find((row) => row.id === get(query, "id"));
    if (!order) return null;
    const lines = order.lines.reduce((sum, line) => sum + line.lineTotalCents, 0);
    return orderDoc(tools, {
      ...order,
      deliveryCents: Math.max(0, order.totalCents - lines),
      customer: order,
    });
  },
};

const QUOTE_STATUS: Record<string, ScreenKey> = {
  NEW: "quotes/statut-nouvelle",
  IN_PROGRESS: "quotes/statut-en-cours",
  QUOTED: "quotes/statut-devis-envoye",
  WON: "quotes/statut-gagnee",
  LOST: "quotes/statut-perdue",
  CANCELLED: "quotes/statut-annulee",
};

export async function adminReport(kind: string, query: Query): Promise<ReportDoc | null> {
  if (isMotoReport(kind)) return motoAdminReport(kind, query);
  if (!Object.hasOwn(BUILDERS, kind)) return null;
  return BUILDERS[kind](await reportTools(), query, await readSession());
}
