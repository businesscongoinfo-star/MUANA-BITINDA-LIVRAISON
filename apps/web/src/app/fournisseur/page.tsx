import Link from "next/link";
import {
  getVendorStats,
  listVendorConversations,
  listVendorOrders,
  listVendorProducts,
} from "@/lib/api";
import { adminText } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";
import { localeTag } from "@/lib/shop-format";
import { readSession } from "@/lib/server-api";
import {
  bestSellers,
  dayKey,
  effectiveStatus,
  lowStock,
  summariseSales,
} from "@/lib/vendor-sales";
import { day, money } from "./format";
import { Icon } from "./icons";
import { SalesChart } from "./sales-chart";
import { Notice, StatusPill } from "./ui";
import { button, card, cardTitle } from "./styles";
import { VendorApplyForm } from "./vendor-dashboard";
import { ShareShopLink } from "./share-link";
import { loadVendor } from "./data";

export const instant = false;
export const metadata = { title: "Ma boutique" };

/** Pas encore de boutique : on propose de l'ouvrir. */
async function NoShop() {
  const text = adminText(await currentLocale());
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl normal-case">{text("fournisseur/creer-titre")}</h1>
        <p className="mt-2 text-[15px] leading-relaxed text-muted">
          {text("fournisseur/creer-texte")}
        </p>
      </div>
      <VendorApplyForm />
      <p className="text-sm text-muted">
        {text("vendeur/deja-equipe")}{" "}
        <Link href="/acces-boutique" className="text-foreground underline underline-offset-4">
          {text("vendeur/saisir-code")}
        </Link>
      </p>
    </div>
  );
}

/** Tableau de bord : ce qu'il y a à faire, puis comment marche la boutique. */
export default async function VendorHome() {
  const locale = await currentLocale();
  const text = adminText(locale);
  const context = await loadVendor();
  if (!context) return <NoShop />;

  const { vendor, can, isOwner } = context;
  const session = await readSession();
  const [orders, products, stats, conversations] = await Promise.all([
    listVendorOrders(session).catch(() => null),
    listVendorProducts(session).catch(() => null),
    getVendorStats(session).catch(() => null),
    listVendorConversations(session).catch(() => []),
  ]);

  const currency = stats?.currency ?? vendor.currency;
  const list = orders ?? [];
  const catalogue = products ?? [];
  const sales = summariseSales(list, currency, dayKey(new Date()));
  const best = bestSellers(list, currency);
  const low = lowStock(catalogue);
  const count = (status: string) =>
    list.filter((order) => effectiveStatus(order) === status).length;
  const percent = new Intl.NumberFormat(localeTag(locale), {
    style: "percent",
    maximumFractionDigits: 0,
    signDisplay: "exceptZero",
  });

  const todo = [
    { label: text("vendeur/todo-valider"), count: count("NEW"), href: "/fournisseur/commandes" },
    {
      label: text("vendeur/todo-preparer"),
      count: count("CONFIRMED") + count("PREPARING"),
      href: "/fournisseur/commandes",
    },
    {
      label: text("vendeur/todo-messages"),
      count: conversations.reduce((sum, row) => sum + row.unread, 0),
      href: "/fournisseur/messages",
    },
    { label: text("vendeur/todo-stock"), count: low.length, href: "/fournisseur/produits" },
  ].filter((item) => item.count > 0);

  const steps = [
    { label: text("vendeur/etape-article"), done: catalogue.length > 0, href: "/fournisseur/produits" },
    {
      label: text("vendeur/etape-photos"),
      done: catalogue.length > 0 && catalogue.every((item) => item.imageUrl),
      href: "/fournisseur/produits",
    },
    { label: text("vendeur/etape-logo"), done: Boolean(vendor.logoUrl), href: "/fournisseur/reglages" },
    {
      label: text("vendeur/etape-description"),
      done: Boolean(vendor.description),
      href: "/fournisseur/reglages",
    },
    {
      label: text("vendeur/etape-retrait"),
      done: Boolean(vendor.pickupInfo),
      href: "/fournisseur/reglages",
    },
  ];
  const done = steps.filter((step) => step.done).length;

  const published = catalogue.filter((item) => item.published).length;
  const out = catalogue.filter((item) => item.published && item.stock === 0).length;
  const tiles = [
    {
      label: text("vendeur/kpi-ventes"),
      value: money(sales.salesCents, currency, locale),
      hint:
        sales.previousCents > 0
          ? text("vendeur/evolution").replace(
              "{pct}",
              percent.format((sales.salesCents - sales.previousCents) / sales.previousCents),
            )
          : text("vendeur/pas-comparaison"),
    },
    {
      label: text("vendeur/kpi-commandes"),
      value: String(sales.orders),
      hint: text("vendeur/commission").replace(
        "{pct}",
        `${(vendor.commissionBps / 100).toLocaleString(localeTag(locale))} %`,
      ),
    },
    {
      label: text("vendeur/kpi-panier"),
      value: sales.orders > 0 ? money(sales.averageCents, currency, locale) : "—",
      hint: "",
    },
    {
      label: text("vendeur/kpi-articles"),
      value: String(published),
      hint:
        out > 0
          ? text("vendeur/en-rupture").replace("{count}", String(out))
          : text("vendeur/au-catalogue").replace("{count}", String(catalogue.length)),
    },
  ];

  const firstName = (context.vendorSession.member ? "" : vendor.contactName)?.split(" ")[0];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl normal-case">
            {text("vendeur/bonjour").replace("{name}", firstName || vendor.name)}
          </h1>
          {(!isOwner || (vendor.status === "ACTIVE" && vendor.open)) && (
            <p className="mt-1 text-[15px] text-muted">
              {isOwner
                ? text("vendeur/en-ligne")
                : text("vendeur/membre").replace("{shop}", vendor.name)}
            </p>
          )}
        </div>
        {can.products ? (
          <Link href="/fournisseur/produits?nouveau=1" className={button}>
            <Icon name="plus" />
            {text("vendeur/ajouter")}
          </Link>
        ) : (
          <Link href="/fournisseur/commandes" className={button}>
            {text("vendeur/voir-commandes")}
          </Link>
        )}
      </div>

      {vendor.status === "PENDING" && <Notice>{text("vendeur/attente")}</Notice>}
      {vendor.status === "SUSPENDED" && (
        <Notice tone="danger">
          {text("vendeur/suspendue")} {vendor.reviewNote ?? ""}
        </Notice>
      )}
      {vendor.status === "ACTIVE" && !vendor.open && <Notice>{text("vendeur/fermee")}</Notice>}
      {(orders === null || products === null) && (
        <Notice tone="danger">{text("vendeur/erreur-chargement")}</Notice>
      )}

      {isOwner && products !== null && done < steps.length && (
        <section className={`${card} p-5`}>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className={cardTitle}>{text("vendeur/demarrer")}</h2>
            <p className="text-sm text-muted">
              {text("vendeur/demarrer-reste")
                .replace("{done}", String(done))
                .replace("{total}", String(steps.length))}
            </p>
          </div>
          <ul className="mt-3 grid gap-x-8 sm:grid-cols-2">
            {steps.map((step) => (
              <li key={step.label}>
                <Link
                  href={step.href}
                  className="flex min-h-11 items-center gap-3 text-[15px] underline-offset-4 hover:underline"
                >
                  <span
                    className={`flex size-6 shrink-0 items-center justify-center rounded-full border ${
                      step.done ? "border-transparent bg-brand" : "border-line"
                    }`}
                  >
                    {step.done && <Icon name="check" className="size-4" />}
                  </span>
                  <span className={step.done ? "text-muted line-through" : ""}>{step.label}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Une seule bande de chiffres, séparée par des filets. */}
      <dl className={"grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line lg:grid-cols-4"}>
        {tiles.map((tile) => (
          <div key={tile.label} className="flex flex-col bg-surface p-4 sm:p-5">
            <dt className="text-sm text-muted">{tile.label}</dt>
            <dd className="mt-1.5 text-xl font-bold tabular-nums sm:text-2xl">{tile.value}</dd>
            {tile.hint && <dd className="mt-1 text-[13px] text-muted">{tile.hint}</dd>}
          </div>
        ))}
      </dl>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <section className={`${card} p-5`}>
          <h2 className={cardTitle}>{text("vendeur/ventes-titre")}</h2>
          <p className="mb-4 mt-1 text-[13px] text-muted">{text("vendeur/ventes-note")}</p>
          <SalesChart series={sales.series} currency={currency} />
        </section>

        <section className={`${card} p-5`}>
          <h2 className={cardTitle}>{text("vendeur/a-faire")}</h2>
          {todo.length === 0 ? (
            <p className="mt-3 text-[15px] leading-relaxed text-muted">
              {text("vendeur/rien-a-faire")}
            </p>
          ) : (
            <ul className="mt-2 divide-y divide-line">
              {todo.map((item) => (
                <li key={item.label}>
                  <Link
                    href={item.href}
                    className="flex min-h-13 items-center justify-between gap-3 py-2 text-[15px] underline-offset-4 hover:underline"
                  >
                    {item.label}
                    <span className="min-w-8 rounded-md bg-amber-500/15 px-2 py-1 text-center text-sm font-bold tabular-nums text-warn">
                      {item.count}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className={card}>
          <div className="flex items-center justify-between gap-2 px-5 pt-5">
            <h2 className={cardTitle}>{text("vendeur/recentes")}</h2>
            <Link
              href="/fournisseur/commandes"
              className="text-sm text-muted underline underline-offset-4 hover:text-foreground"
            >
              {text("vendeur/tout-voir")}
            </Link>
          </div>
          {list.length === 0 ? (
            <p className="px-5 pb-6 pt-3 text-[15px] text-muted">
              {text("fournisseur/aucune-commande")}
            </p>
          ) : (
            <ul className="mt-2 divide-y divide-line">
              {list.slice(0, 6).map((order) => (
                <li key={order.id}>
                  <Link
                    href={`/fournisseur/commandes/${order.id}`}
                    className="flex items-center gap-3 px-5 py-3 hover:bg-surface-2"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-medium">
                        {order.customerName}
                      </span>
                      <span className="block truncate text-[13px] tabular-nums text-muted">
                        {order.reference}, {day(order.createdAt, locale)}
                      </span>
                    </span>
                    <StatusPill status={effectiveStatus(order)} />
                    <span className="shrink-0 text-right text-[15px] font-semibold tabular-nums sm:w-28">
                      {money(order.subtotalCents, order.currency, locale)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <div className="space-y-6">
          <section className={`${card} p-5`}>
            <h2 className={cardTitle}>{text("vendeur/meilleures")}</h2>
            {best.length === 0 ? (
              <p className="mt-3 text-[15px] text-muted">{text("vendeur/meilleures-vide")}</p>
            ) : (
              <ol className="mt-3 space-y-3">
                {best.map((item) => (
                  <li key={item.key} className="flex items-center gap-3">
                    {item.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={item.imageUrl}
                        alt=""
                        loading="lazy"
                        className="size-10 shrink-0 rounded-lg bg-surface-2 object-cover"
                      />
                    ) : (
                      <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-muted">
                        <Icon name="products" />
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{item.name}</span>
                      <span className="block text-[13px] text-muted">
                        {text("vendeur/vendus").replace("{count}", String(item.quantity))}
                      </span>
                    </span>
                    <span className="shrink-0 text-sm font-semibold tabular-nums">
                      {money(item.cents, currency, locale)}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </section>

          {isOwner ? (
            <section className={`${card} p-5`}>
              <h2 className={cardTitle}>{text("vendeur/partager")}</h2>
              <p className="mb-3 mt-1 text-sm text-muted">{text("vendeur/partager-texte")}</p>
              <ShareShopLink path={`/boutique/b/${vendor.slug}`} name={vendor.name} />
            </section>
          ) : (
            <section className={`${card} p-5`}>
              <h2 className={cardTitle}>{text("vendeur/acces")}</h2>
              <p className="mt-1 text-sm text-muted">{text("vendeur/acces-texte")}</p>
              <dl className="mt-3 space-y-2 text-[15px]">
                {(
                  [
                    [text("fournisseur/droit-produits"), can.products],
                    [text("fournisseur/droit-commandes"), can.orders],
                    [text("fournisseur/droit-reglages"), can.settings],
                  ] as const
                ).map(([label, allowed]) => (
                  <div key={label} className="flex justify-between gap-3">
                    <dt>{label}</dt>
                    <dd className={allowed ? "text-ok" : "text-muted"}>
                      {allowed ? text("vendeur/autorise") : text("vendeur/refuse")}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
