import "server-only";
import { ApiError } from "@/lib/api";
import { currentLocale } from "@/lib/i18n/server";
import { rideFilter } from "@/lib/moto/filter";
import { rangeOf, rangeQuery, type Range } from "@/lib/moto/range";
import { enterSpace, readMoto } from "@/lib/moto/server";
import { motoTools, sumByCurrency, type MotoKey, type MotoTools } from "@/lib/moto/text";
import type {
  CallOutcome,
  Merchant,
  MerchantHome,
  MerchantRide,
  Movement,
  Overview,
  PartnerWallet,
  Product,
  RideCore,
  RideStatus,
  RiderHome,
  RiderRide,
  Settlement,
  TeamRide,
} from "@/lib/moto/types";
import { MAX_ROWS, type Query } from "./tools";
import type { Column, ReportDoc, ReportTable } from "./types";

/** Documents de la livraison à moto : équipe, motards, e-commerçants. */

type Builder = (tools: MotoTools, query: Query) => Promise<ReportDoc | null>;

const right = (label: string, width = 1.1): Column => ({ label, align: "right", width });
const statusOf = ({ t }: MotoTools, status: RideStatus) => t(`status-${status}` as MotoKey);
const rangeIn = (query: Query): Range => rangeOf({ du: query.get("du") ?? undefined, au: query.get("au") ?? undefined }, "30");
const spell = ({ t, date }: MotoTools, { from, to }: Range) =>
  from === to ? date(from) : `${t("du").toLowerCase()} ${date(from)} ${t("au").toLowerCase()} ${date(to)}`;
const totals = <T extends { currency: string }>({ money }: MotoTools, rows: T[], pick: (row: T) => number) =>
  sumByCurrency(rows, pick).map(([currency, sum]) => money(sum, currency)).join(", ") || "—";
const filled = (facts: [string, string | null | undefined][]) =>
  facts.filter((fact): fact is [string, string] => Boolean(fact[1]));
const cut = ({ t }: MotoTools, count: number) => (count > MAX_ROWS ? t("doc-limit", { n: MAX_ROWS, total: count }) : undefined);

/** Une course introuvable ou interdite : le document n'existe pas. */
const orNull = <T,>(reading: Promise<T>) =>
  reading.catch((cause: unknown) => {
    if (cause instanceof ApiError && (cause.status === 404 || cause.status === 403)) return null;
    throw cause;
  });

/** Bon remis au motard ou au client. */
function slip(tools: MotoTools, ride: RideCore & { toCollect?: number }, more: [string, string | null][] = []): ReportDoc {
  const { t, money, km, moment } = tools;
  const place = ({ address, details, contactName, contactPhone }: RideCore["pickup"]) =>
    [contactName, contactPhone, address, details].filter(Boolean).join(", ");
  return {
    title: t("doc-slip"),
    subtitle: ride.reference,
    file: `bon-${ride.reference}`,
    facts: filled([
      [t("reference"), ride.reference],
      [t("status"), statusOf(tools, ride.status)],
      [t("ordered"), moment(ride.createdAt)],
      [t("wanted"), ride.wantedAt && moment(ride.wantedAt)],
      [t("pickup"), place(ride.pickup)],
      [t("dropoff"), place(ride.dropoff)],
      [t("content"), ride.description],
      [t("size"), t(`size-${ride.size}`)],
      [t("express"), ride.express ? t("yes") : null],
      [t("distance"), ride.distanceKm === null ? null : km(ride.distanceKm)],
      [t("seller"), ride.merchantName],
      ...more,
      [t("received-who"), ride.receivedBy],
      [t("reason"), ride.reason],
    ]),
    tables: [
      ...(ride.items.length > 0
        ? [{ columns: [{ label: t("product"), width: 3 }, right(t("quantity"))], rows: ride.items.map((item) => [item.name, String(item.quantity)]) }]
        : []),
      {
        columns: [{ label: t("to-collect"), width: 3 }, right(t("amount"))],
        rows: [
          [`${t("price")}, ${t(`paid-${ride.payer}`)}`, ride.price === null ? t("price-later") : money(ride.price, ride.currency)],
          ...(ride.goodsAmount > 0 ? [[t("goods"), money(ride.goodsAmount, ride.currency)]] : []),
        ],
        total: [
          t("total"),
          money((ride.payer === "MERCHANT" ? 0 : (ride.price ?? 0)) + ride.goodsAmount, ride.currency),
        ],
      },
    ],
    note: ride.note ?? undefined,
  };
}

/** Clôture, versement ou virement : le reçu que chacun garde. */
function receipt(tools: MotoTools, row: Settlement): ReportDoc {
  const { t, money, moment, date } = tools;
  const isRider = row.kind === "RIDER";
  const isTransfer = row.rides.length === 0;
  const amount = (value: number) => money(value, row.currency);
  return {
    title: t(isTransfer ? "doc-transfer" : isRider ? "doc-rider-closing" : "doc-merchant-payment"),
    subtitle: `${row.number}, ${row.partyName}`,
    file: row.number.toLowerCase(),
    facts: filled([
      [t(isRider ? "the-rider" : "seller"), row.partyName],
      [t("date"), moment(row.createdAt)],
      [t("collected"), isRider && !isTransfer ? amount(row.cash) : null],
      [t("rider-commission"), isRider && !isTransfer ? amount(row.earnings) : null],
      [t("goods-in"), !isRider && !isTransfer ? amount(row.goods) : null],
      [t("fees-yours"), !isRider && row.fees ? amount(-row.fees) : null],
      [t("closing-fees"), !isRider && row.closingFees ? amount(-row.closingFees) : null],
      [row.adjustmentLabel ?? t("adjustment"), row.adjustment ? amount(row.adjustment) : null],
      [t(isRider ? "received-from-rider" : "paid-amount", { currency: row.currency }), isTransfer ? null : amount(row.paid)],
      [t("gap", { amount: "" }).replace(/\s*:\s*$/, ""), row.gap ? amount(row.gap) : null],
      [t("wallet"), row.walletCredit !== 0 ? amount(row.walletCredit) : null],
      [t("method"), row.method === "WALLET" ? null : row.method],
      [t("payment-ref"), row.reference],
      [t("status"), row.cancelledAt ? t("cancelled-by", { name: row.cancelledBy ?? "—" }) : null],
    ]),
    tables: isTransfer
      ? []
      : [
          {
            columns: [
              { label: t("date"), width: 1.3 },
              { label: t("reference"), width: 1.3 },
              right(t("price")),
              right(t(isRider ? "collected" : "goods")),
              right(t(isRider ? "commission" : "closing-fee")),
            ],
            rows: row.rides.map((ride) => [
              date(ride.day),
              ride.reference,
              amount(ride.price),
              amount(isRider ? ride.cash : ride.goods),
              amount(isRider ? ride.earning : ride.closingFee),
            ]),
          },
        ],
    note: [row.note, isRider && !isTransfer ? `${t("signature-rider")} : ______________________________` : null].filter(Boolean).join("\n") || undefined,
  };
}

function walletDoc(tools: MotoTools, name: string, wallet: PartnerWallet): ReportDoc {
  const { t, money, moment } = tools;
  const rows = [
    ...wallet.credits.map((row) => ({
      at: row.createdAt,
      label: row.label ?? t("credit-rides", { n: row.rides }),
      number: row.number,
      amount: money(row.amount, row.currency),
    })),
    ...wallet.payouts
      .filter((row) => row.status !== "FAILED" && row.status !== "REFUSED")
      .map((row) => ({
        at: row.createdAt,
        label: t("debit", { to: row.method === "BANK" ? `${row.bankName}, ${row.accountNumber}` : row.phone }),
        number: row.bankReference ?? "—",
        amount: money(-row.amount, row.currency ?? "XAF"),
      })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  return {
    title: t("wallet"),
    subtitle: name,
    file: "portefeuille",
    facts: wallet.balances.flatMap((row): [string, string][] => [
      [`${t("wallet-available")} (${row.currency})`, money(row.available, row.currency)],
      [`${t("wallet-progress")} (${row.currency})`, money(row.inProgress, row.currency)],
      [`${t("wallet-paid")} (${row.currency})`, money(row.paid, row.currency)],
    ]),
    tables: [
      {
        columns: [{ label: t("date"), width: 1.3 }, { label: t("movement"), width: 2.4 }, { label: t("reference"), width: 1.6 }, right(t("amount"))],
        rows: rows.map((row) => [moment(row.at), row.label, row.number, row.amount]),
      },
    ],
  };
}

function stockTables({ t, money, moment }: MotoTools, products: Product[], movements: Movement[], currency: string): ReportTable[] {
  return [
    {
      title: t("stock"),
      columns: [{ label: t("product"), width: 2.6 }, { label: t("sku"), width: 1.2 }, right(t("sale-price", { currency })), right(t("balance")), { label: t("status"), width: 1.1 }],
      rows: products.map((row) => [
        row.name,
        row.sku ?? "—",
        row.price ? money(row.price, currency) : "—",
        String(row.quantity),
        row.active ? (row.quantity <= 0 ? t("stock-out") : row.quantity <= row.alertAt ? t("stock-low") : "") : t("retired"),
      ]),
    },
    {
      title: t("movements"),
      columns: [{ label: t("date"), width: 1.3 }, { label: t("product"), width: 2 }, { label: t("movement"), width: 1.5 }, right(t("quantity"), 0.9), right(t("balance"), 0.9), { label: t("reference"), width: 1.4 }],
      rows: movements.map((row) => [
        moment(row.createdAt),
        row.productName,
        t(`move-${row.type}`),
        row.quantity > 0 ? `+${row.quantity}` : String(row.quantity),
        String(row.balance),
        row.rideReference ?? row.note ?? "—",
      ]),
    },
  ];
}

/** Livraisons d'un e-commerçant, avec ce qui lui revient. */
function merchantRides(tools: MotoTools, rides: (RideCore & { closingFee: number; riderName: string | null; net?: number | null })[]): Pick<ReportDoc, "facts" | "tables" | "note"> {
  const { t, money, date } = tools;
  const delivered = rides.filter((ride) => ride.status === "DELIVERED");
  const fee = (ride: RideCore) => (ride.payer === "MERCHANT" ? (ride.price ?? 0) : 0);
  const net = (ride: (typeof rides)[number]) => ride.goodsCollected - fee(ride) - ride.closingFee;
  return {
    facts: [
      [t("deliveries"), String(rides.length)],
      [t("delivered-count"), String(delivered.length)],
      [t("todo-failed"), String(rides.filter((ride) => ride.status === "FAILED").length)],
      [t("goods-in"), totals(tools, delivered, (ride) => ride.goodsCollected)],
      [t("fees-yours"), totals(tools, delivered, fee)],
      [t("closing-fees"), totals(tools, delivered, (ride) => ride.closingFee)],
      [t("net"), totals(tools, delivered, net)],
    ],
    tables: [
      {
        columns: [
          { label: t("date"), width: 1.3 },
          { label: t("reference"), width: 1.3 },
          { label: t("customer"), width: 1.7 },
          { label: t("dropoff"), width: 2.4 },
          { label: t("the-rider"), width: 1.3 },
          { label: t("status"), width: 1.1 },
          right(t("goods")),
          right(t("delivery-fee")),
          right(t("net"), 1.3),
        ],
        rows: rides.slice(0, MAX_ROWS).map((ride) => [
          date(ride.day),
          ride.reference,
          `${ride.dropoff.contactName} ${ride.dropoff.contactPhone}`,
          ride.dropoff.address,
          ride.riderName ?? "—",
          statusOf(tools, ride.status),
          money(ride.status === "DELIVERED" ? ride.goodsCollected : ride.goodsAmount, ride.currency),
          ride.price === null ? "—" : money(ride.price, ride.currency),
          ride.status === "DELIVERED" ? money(net(ride), ride.currency) : "—",
        ]),
      },
    ],
    note: cut(tools, rides.length),
  };
}

const ADMIN: Record<string, Builder> = {
  async "moto-courses"(tools, query) {
    const { t, money, date, km } = tools;
    const range = rangeIn(query);
    const get = (key: string) => query.get(key) ?? undefined;
    const { path, match } = rideFilter(range, { etat: get("etat"), motard: get("motard"), marchand: get("marchand"), q: get("q") });
    const rides = (await readMoto<TeamRide[]>(path)).filter(match);
    const delivered = rides.filter((ride) => ride.status === "DELIVERED");
    return {
      title: t("doc-rides"),
      subtitle: spell(tools, range),
      file: `courses-moto-${range.from}-${range.to}`,
      landscape: true,
      facts: [
        [t("rides"), String(rides.length)],
        [t("delivered-count"), String(delivered.length)],
        [t("ride-fees"), totals(tools, delivered, (ride) => ride.price ?? 0)],
        [t("riders-earn"), totals(tools, delivered, (ride) => ride.expectedEarning)],
        [t("service-earns"), totals(tools, delivered, (ride) => ride.expectedService)],
        [t("cash-in"), totals(tools, rides, (ride) => ride.cashCollected)],
      ],
      tables: [
        {
          columns: [
            { label: t("date"), width: 1.3 },
            { label: t("reference"), width: 1.3 },
            { label: t("customer"), width: 1.6 },
            { label: t("pickup"), width: 2 },
            { label: t("dropoff"), width: 2 },
            right(t("distance"), 0.9),
            { label: t("the-rider"), width: 1.3 },
            { label: t("status"), width: 1.1 },
            right(t("price")),
            right(t("commission")),
          ],
          rows: rides.slice(0, MAX_ROWS).map((ride) => [
            date(ride.day),
            ride.reference,
            ride.merchantName ?? ride.customer.name,
            ride.pickup.address,
            ride.dropoff.address,
            ride.distanceKm === null ? "—" : km(ride.distanceKm),
            ride.riderName ?? "—",
            statusOf(tools, ride.status),
            ride.price === null ? "—" : money(ride.price, ride.currency),
            ride.riderId && ride.price !== null ? money(ride.expectedEarning, ride.currency) : "—",
          ]),
        },
      ],
      note: cut(tools, rides.length),
    };
  },

  async "moto-bon"(tools, query) {
    const ride = await orNull(readMoto<TeamRide>(`team/rides/${encodeURIComponent(query.get("id") ?? "-")}`));
    return ride && slip(tools, ride, [
      [tools.t("customer"), [ride.customer.name, ride.customer.phone].filter(Boolean).join(", ")],
      [tools.t("the-rider"), ride.riderName],
    ]);
  },

  async "moto-cloture"(tools, query) {
    const row = await orNull(readMoto<Settlement>(`team/settlements/${encodeURIComponent(query.get("id") ?? "-")}`));
    return row && receipt(tools, row);
  },

  async "moto-closing"(tools, query) {
    const { t, moment } = tools;
    const range = rangeIn(query);
    const rides = (await readMoto<TeamRide[]>(`team/rides?${rangeQuery(range)}&open=1`)).filter(
      (ride) => ride.calls.length > 0 || ride.status === "TO_CONFIRM",
    );
    const last = (ride: TeamRide) => ride.calls.at(-1);
    const count = (outcome: CallOutcome) => String(rides.filter((ride) => last(ride)?.outcome === outcome).length);
    return {
      title: t("doc-closing"),
      subtitle: spell(tools, range),
      file: `closing-${range.from}-${range.to}`,
      landscape: true,
      facts: [
        [t("received-count"), String(rides.length)],
        [t("todo-calls"), String(rides.filter((ride) => ride.status === "TO_CONFIRM").length)],
        ...(["CONFIRMED", "NO_ANSWER", "POSTPONED", "REFUSED"] as const).map((item): [string, string] => [t(`call-${item}`), count(item)]),
      ],
      tables: [
        {
          columns: [
            { label: t("reference"), width: 1.3 },
            { label: t("seller"), width: 1.6 },
            { label: t("customer"), width: 2 },
            right(t("calls-made"), 0.7),
            { label: t("last-call"), width: 1.5 },
            { label: t("note"), width: 2.2 },
            { label: t("status"), width: 1.1 },
          ],
          rows: rides.slice(0, MAX_ROWS).map((ride) => {
            const call = last(ride);
            return [
              ride.reference,
              ride.merchantName ?? "—",
              `${ride.dropoff.contactName} ${ride.dropoff.contactPhone}`,
              String(ride.calls.length),
              call ? `${t(`call-${call.outcome}`)}, ${moment(call.at)}` : "—",
              call?.note ?? "—",
              statusOf(tools, ride.status),
            ];
          }),
        },
      ],
      note: cut(tools, rides.length),
    };
  },

  async "moto-motards"(tools, query) {
    const { t, money, km } = tools;
    const range = rangeIn(query);
    const board = await readMoto<Overview>(`team/overview?${rangeQuery(range)}`);
    return {
      title: t("doc-riders"),
      subtitle: spell(tools, range),
      file: `motards-${range.from}-${range.to}`,
      facts: [
        [t("delivered-count"), String(board.counts.delivered)],
        [t("distance"), km(board.distanceKm)],
        [t("ride-fees"), totals(tools, board.money, (row) => row.fees)],
        [t("riders-earn"), totals(tools, board.money, (row) => row.riders)],
        [t("service-earns"), totals(tools, board.money, (row) => row.service)],
      ],
      tables: [
        {
          columns: [{ label: t("the-rider"), width: 2.4 }, right(t("delivered-count")), right(t("commission"), 1.4)],
          rows: board.riders.map((row) => [row.name, String(row.delivered), money(row.earned, row.currency)]),
        },
      ],
    };
  },

  async "moto-marchand"(tools, query) {
    const id = encodeURIComponent(query.get("id") ?? "-");
    const range = rangeIn(query);
    const merchant = await orNull(readMoto<Merchant>(`team/merchants/${id}`));
    if (!merchant) return null;
    const rides = await readMoto<TeamRide[]>(`team/rides?${rangeQuery(range)}&merchant=${id}`);
    return {
      title: tools.t("doc-merchant"),
      subtitle: `${merchant.name}, ${spell(tools, range)}`,
      file: `e-commercant-${range.from}-${range.to}`,
      landscape: true,
      ...merchantRides(tools, rides),
    };
  },

  async "moto-stock"(tools, query) {
    const id = encodeURIComponent(query.get("id") ?? "-");
    const range = rangeIn(query);
    const merchant = await orNull(readMoto<Merchant>(`team/merchants/${id}`));
    if (!merchant) return null;
    const [products, movements, { zones }] = await Promise.all([
      readMoto<Product[]>(`team/merchants/${id}/products`),
      readMoto<Movement[]>(`team/merchants/${id}/movements?${rangeQuery(range)}`),
      readMoto<{ zones: { id: string; currency: string }[] }>("team/settings"),
    ]);
    const currency = (zones.find((zone) => zone.id === merchant.zoneId) ?? zones[0])?.currency ?? "XAF";
    return {
      title: tools.t("doc-stock"),
      subtitle: `${merchant.name}, ${spell(tools, range)}`,
      file: `stock-${range.to}`,
      facts: [[tools.t("product"), String(products.length)], [tools.t("balance"), String(products.reduce((sum, row) => sum + row.quantity, 0))]],
      tables: stockTables(tools, products, movements, currency),
    };
  },
};

const RIDER: Record<string, Builder> = {
  async bon(tools, query) {
    const ride = await orNull(readMoto<RiderRide>(`rider/rides/${encodeURIComponent(query.get("id") ?? "-")}`));
    return ride && slip(tools, ride);
  },

  async gains(tools, query) {
    const { t, money, date } = tools;
    const range = rangeIn(query);
    const [home, rides] = await Promise.all([readMoto<RiderHome>("rider"), readMoto<RiderRide[]>(`rider/rides?${rangeQuery(range)}`)]);
    const delivered = rides.filter((ride) => ride.status === "DELIVERED");
    return {
      title: t("doc-earnings"),
      subtitle: `${home.rider.name}, ${spell(tools, range)}`,
      file: `gains-${range.from}-${range.to}`,
      facts: [
        [t("rides"), String(rides.length)],
        [t("delivered-count"), String(delivered.length)],
        [t("ride-fees"), totals(tools, delivered, (ride) => ride.price ?? 0)],
        [t("earned"), totals(tools, delivered, (ride) => ride.earning)],
      ],
      tables: [
        {
          columns: [
            { label: t("date"), width: 1.3 },
            { label: t("reference"), width: 1.3 },
            { label: t("dropoff"), width: 2.4 },
            { label: t("status"), width: 1.1 },
            right(t("price")),
            right(t("commission"), 1.3),
          ],
          rows: rides.slice(0, MAX_ROWS).map((ride) => [
            date(ride.day),
            ride.reference,
            ride.dropoff.address,
            statusOf(tools, ride.status),
            ride.price === null ? "—" : money(ride.price, ride.currency),
            ride.status === "DELIVERED" ? `${money(ride.earning, ride.currency)} (${ride.percent} %)` : "—",
          ]),
        },
      ],
      note: cut(tools, rides.length),
    };
  },

  cloture: ownReceipt("rider"),

  async portefeuille(tools) {
    const [home, wallet] = await Promise.all([readMoto<RiderHome>("rider"), readMoto<PartnerWallet>("rider/wallet")]);
    return walletDoc(tools, home.rider.name, wallet);
  },
};

const PARTNER: Record<string, Builder> = {
  async livraisons(tools, query) {
    const range = rangeIn(query);
    const [home, rides] = await Promise.all([
      readMoto<MerchantHome>("merchant"),
      readMoto<MerchantRide[]>(`merchant/rides?${rangeQuery(range)}`),
    ]);
    return {
      title: tools.t("deliveries"),
      subtitle: `${home.merchant.name}, ${spell(tools, range)}`,
      file: `livraisons-${range.from}-${range.to}`,
      landscape: true,
      ...merchantRides(tools, rides),
    };
  },

  async stock(tools, query) {
    const range = rangeIn(query);
    const [home, products, movements] = await Promise.all([
      readMoto<MerchantHome>("merchant"),
      readMoto<Product[]>("merchant/products"),
      readMoto<Movement[]>(`merchant/movements?${rangeQuery(range)}`),
    ]);
    const currency = home.money[0]?.currency ?? home.due[0]?.currency ?? "XAF";
    return {
      title: tools.t("doc-stock"),
      subtitle: `${home.merchant.name}, ${spell(tools, range)}`,
      file: `stock-${range.to}`,
      facts: [[tools.t("product"), String(products.length)], [tools.t("balance"), String(products.reduce((sum, row) => sum + row.quantity, 0))]],
      tables: stockTables(tools, products, movements, currency),
    };
  },

  async recettes(tools, query) {
    const { t, money, moment } = tools;
    const range = rangeIn(query);
    const [home, settlements] = await Promise.all([
      readMoto<MerchantHome>(`merchant?${rangeQuery(range)}`),
      readMoto<Settlement[]>(`merchant/settlements?${rangeQuery(range)}`),
    ]);
    const valid = settlements.filter((row) => !row.cancelledAt);
    return {
      title: t("income"),
      subtitle: `${home.merchant.name}, ${spell(tools, range)}`,
      file: `recettes-${range.from}-${range.to}`,
      facts: [
        [t("delivered-count"), String(home.counts.delivered)],
        [t("goods-in"), totals(tools, home.money, (row) => row.goods)],
        [t("to-receive"), totals(tools, home.due, (row) => row.expected)],
        [t("payments"), totals(tools, valid, (row) => row.paid)],
      ],
      tables: [
        {
          title: t("payments"),
          columns: [
            { label: t("date"), width: 1.3 },
            { label: t("reference"), width: 1.7 },
            right(t("deliveries")),
            right(t("goods-in"), 1.4),
            right(t("fees-yours"), 1.4),
            right(t("closing-fees")),
            right(t("amount"), 1.3),
          ],
          rows: valid.map((row) => [
            moment(row.createdAt),
            row.number,
            String(row.rides.length),
            money(row.goods, row.currency),
            money(row.fees, row.currency),
            money(row.closingFees, row.currency),
            money(row.paid, row.currency),
          ]),
        },
      ],
    };
  },

  versement: ownReceipt("merchant"),

  async portefeuille(tools) {
    const [home, wallet] = await Promise.all([readMoto<MerchantHome>("merchant"), readMoto<PartnerWallet>("merchant/wallet")]);
    return walletDoc(tools, home.merchant.name, wallet);
  },
};

/** Le reçu se cherche parmi les siens : l'adresse d'un autre ne mène à rien. */
function ownReceipt(kind: "rider" | "merchant"): Builder {
  return async (tools, query) => {
    const rows = await readMoto<Settlement[]>(`${kind}/settlements?${rangeQuery(rangeIn(query))}`);
    const row = rows.find((item) => item.id === query.get("id"));
    return row ? receipt(tools, row) : null;
  };
}

const serve = (builders: Record<string, Builder>) => async (kind: string, query: Query) =>
  Object.hasOwn(builders, kind) ? builders[kind](motoTools(await currentLocale()), query) : null;

export const isMotoReport = (kind: string) => Object.hasOwn(ADMIN, kind);
export const motoAdminReport = serve(ADMIN);
export const riderReport = async (kind: string, query: Query) => {
  await enterSpace("rider", "/motard");
  return serve(RIDER)(kind, query);
};
export const partnerReport = async (kind: string, query: Query) => {
  await enterSpace("merchant", "/partenaire");
  return serve(PARTNER)(kind, query);
};
