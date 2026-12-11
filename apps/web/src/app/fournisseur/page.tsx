import Link from "next/link";
import { getVendorStats, listVendorOrders } from "@/lib/api";
import { readSession } from "@/lib/server-api";
import { describeApiProblem } from "@/components/admin-api-error";
import { day, money } from "./format";
import { StatusPill } from "./ui";
import { VendorApplyForm } from "./vendor-dashboard";
import { loadVendor } from "./data";

export const instant = false;
export const metadata = { title: "Ma boutique" };

/**
 * Pas encore de boutique : on propose de l'ouvrir.
 *
 * Cet écran est le seul qui ne montre pas le back-office, et il est aussi
 * accessible depuis le menu : un compte sans boutique doit comprendre en une
 * phrase ce qu'on attend de lui.
 */
function NoShop() {
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div>
        <h1 className="text-lg font-semibold text-slate-900">Ouvrir ma boutique</h1>
        <p className="mt-1 text-[12px] text-muted">
          Votre catalogue est visible après validation par NATAPHIL. Les commandes,
          le paiement et la livraison restent gérés par NATAPHIL ; vous préparez les
          articles.
        </p>
      </div>
      <VendorApplyForm />
    </div>
  );
}

/** Tableau de bord : ce qu'il y a à faire aujourd'hui, en premier. */
export default async function VendorHome() {
  const context = await loadVendor();
  if (!context) return <NoShop />;

  const { vendor } = context;
  const session = await readSession();

  const [orders, stats] = await Promise.all([
    listVendorOrders(session).catch(async (cause) => {
      if (await describeApiProblem(cause)) return [];
      return [];
    }),
    getVendorStats(session).catch(() => null),
  ]);

  const pending = orders.filter((order) => order.status === "NEW");
  const preparing = orders.filter((order) => order.status === "PREPARING");
  const currency = stats?.currency ?? vendor.currency;

  const tiles = [
    {
      label: "Ventes",
      value: money(stats?.salesCents ?? 0, currency),
      hint: `commission ${(vendor.commissionBps / 100).toFixed(1)} %`,
      href: "/fournisseur/clients",
    },
    {
      label: "À valider",
      value: String(pending.length),
      hint: pending.length > 0 ? "commande(s) reçue(s)" : "rien en attente",
      href: "/fournisseur/commandes",
      alert: pending.length > 0,
    },
    {
      label: "En préparation",
      value: String(preparing.length),
      hint: preparing.length > 0 ? "à terminer" : "rien en cours",
      href: "/fournisseur/commandes",
    },
    {
      label: "Produits publiés",
      value: `${stats?.published ?? 0}`,
      hint:
        (stats?.outOfStock ?? 0) > 0
          ? `${stats?.outOfStock} en rupture`
          : `${stats?.products ?? 0} au catalogue`,
      href: "/fournisseur/produits",
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-slate-900">
            Bonjour, {vendor.contactName || vendor.name}
          </h1>
          <p className="mt-0.5 text-[11px] text-muted">
            {vendor.status === "ACTIVE"
              ? "Votre boutique est en ligne et reçoit des commandes."
              : vendor.status === "PENDING"
                ? "Votre boutique attend la validation de l'équipe NATAPHIL."
                : "Votre boutique est suspendue."}
          </p>
        </div>
        <Link
          href="/fournisseur/produits"
          className="rounded-lg bg-brand px-3 py-2 text-[11px] font-semibold text-white hover:bg-brand-dark"
        >
          + Ajouter un produit
        </Link>
      </div>

      {vendor.status === "PENDING" && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
          Vous pouvez déjà préparer votre catalogue : il sera visible dès la
          validation.
        </p>
      )}
      {vendor.status === "SUSPENDED" && (
        <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] text-rose-800">
          Boutique suspendue{vendor.reviewNote ? ` — ${vendor.reviewNote}` : ""}. Contactez
          NATAPHIL pour en connaître le motif.
        </p>
      )}

      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map((tile) => (
          <Link
            key={tile.label}
            href={tile.href}
            className={`rounded-xl border p-3 transition-colors hover:border-brand/50 ${
              tile.alert ? "border-amber-300 bg-amber-50" : "border-line bg-white"
            }`}
          >
            <dt className="text-[10px] font-medium uppercase tracking-wide text-muted">
              {tile.label}
            </dt>
            <dd className="mt-1 text-lg font-semibold text-slate-900">{tile.value}</dd>
            <dd className="text-[10px] text-muted">{tile.hint}</dd>
          </Link>
        ))}
      </dl>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-line bg-white">
          <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-2.5">
            <h2 className="text-[13px] font-semibold text-slate-900">Commandes récentes</h2>
            <Link href="/fournisseur/commandes" className="text-[11px] font-medium text-brand hover:underline">
              Tout voir →
            </Link>
          </div>
          {orders.length === 0 ? (
            <p className="px-3 py-8 text-center text-[11px] text-muted">
              Aucune commande pour le moment.
            </p>
          ) : (
            <ul className="divide-y divide-line">
              {orders.slice(0, 5).map((order) => (
                <li key={order.id}>
                  <Link
                    href={`/fournisseur/commandes/${order.id}`}
                    className="flex items-center gap-2 px-3 py-2.5 text-[11px] hover:bg-slate-50"
                  >
                    <span className="font-mono font-medium text-slate-900">{order.reference}</span>
                    <span className="min-w-0 truncate text-muted">{order.customerName}</span>
                    <span className="ml-auto shrink-0">
                      <StatusPill status={order.status} />
                    </span>
                    <span className="w-20 shrink-0 text-right font-semibold text-slate-900">
                      {money(order.subtotalCents, order.currency)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-xl border border-line bg-white p-3">
          <h2 className="text-[13px] font-semibold text-slate-900">Ma boutique</h2>
          <dl className="mt-2 space-y-1.5 text-[11px]">
            <div className="flex justify-between gap-2">
              <dt className="text-muted">Adresse publique</dt>
              <dd className="truncate font-mono">/boutique/b/{vendor.slug}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted">Ville</dt>
              <dd>{vendor.city || "—"}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted">Retrait</dt>
              <dd className="max-w-[60%] truncate text-right">{vendor.pickupInfo || "—"}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted">Ouverte</dt>
              <dd>{vendor.open ? "Oui" : "Non"}</dd>
            </div>
          </dl>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link
              href="/fournisseur/reglages"
              className="rounded-lg border border-line px-2.5 py-1.5 text-[11px] font-medium hover:border-brand/40"
            >
              Paramètres
            </Link>
            <a
              href={`/boutique/b/${vendor.slug}`}
              target="_blank"
              rel="noreferrer"
              className="rounded-lg border border-line px-2.5 py-1.5 text-[11px] font-medium hover:border-brand/40"
            >
              Voir ma vitrine ↗
            </a>
          </div>
        </section>
      </div>

      {orders[0] && (
        <p className="text-[10px] text-muted">
          Dernière commande le {day(orders[0].createdAt)} · {orders.length} commande(s) au
          total.
        </p>
      )}
    </div>
  );
}
