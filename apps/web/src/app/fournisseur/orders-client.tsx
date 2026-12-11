"use client";

import Link from "next/link";
import { useActionState, useMemo, useState } from "react";
import type { ShopOrderStatus, VendorOrder } from "@/lib/api";
import { vendorInvoiceUrl } from "@/lib/api";
import { EMPTY_ACTION_STATE } from "@/lib/action-state";
import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import { setVendorOrderStatus } from "./actions";
import { day, money } from "./format";
import { PageHeader, StatusPill, button, ghost, input } from "./ui";

const FILTERS: { id: "all" | ShopOrderStatus; label: string }[] = [
  { id: "all", label: "Toutes" },
  { id: "NEW", label: "À valider" },
  { id: "CONFIRMED", label: "Validées" },
  { id: "PREPARING", label: "En préparation" },
  { id: "READY", label: "Prêtes" },
];

/**
 * Liste des commandes, avec les actions qui font avancer une commande.
 *
 * Shopify met les commandes au centre du back-office, avec un filtre par état
 * et une action principale évidente. C'est repris ici : on filtre, on ouvre, on
 * valide. Sur téléphone, chaque ligne s'empile au lieu de déborder.
 */
export function OrdersClient({ orders }: { orders: VendorOrder[] }) {
  const text = useAdminText();
  const [filter, setFilter] = useState<"all" | ShopOrderStatus>("all");
  const [search, setSearch] = useState("");
  const [state, save, saving] = useActionState(setVendorOrderStatus, EMPTY_ACTION_STATE);

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return orders.filter((order) => {
      if (filter !== "all" && order.status !== filter) return false;
      if (!term) return true;
      return `${order.reference} ${order.customerName} ${order.customerPhone} ${order.city ?? ""}`
        .toLowerCase()
        .includes(term);
    });
  }, [orders, filter, search]);

  const counts: Record<string, number> = useMemo(() => {
    const tally: Record<string, number> = { all: orders.length };
    for (const order of orders) tally[order.status] = (tally[order.status] ?? 0) + 1;
    return tally;
  }, [orders]);

  return (
    <div className="space-y-3">
      <PageHeader
        title="Commandes"
        description="Validez la commande, préparez-la, marquez-la prête. La facture se télécharge à tout moment."
      />

      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setFilter(item.id)}
            className={`rounded-full border px-3 py-1.5 text-[11px] font-medium transition-colors ${
              filter === item.id
                ? "border-brand bg-brand text-white"
                : "border-line bg-white text-slate-600 hover:border-brand/40"
            }`}
          >
            {item.label}
            {counts[item.id] ? ` (${counts[item.id]})` : ""}
          </button>
        ))}
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder={text("fournisseur/recherche")}
          className={`${input} mt-0 ml-auto w-full max-w-[220px]`}
        />
      </div>

      {state.error && (
        <p className="rounded-lg bg-rose-50 px-3 py-2 text-[11px] text-rose-700">{state.error}</p>
      )}
      {state.ok && (
        <p className="rounded-lg bg-emerald-50 px-3 py-2 text-[11px] text-emerald-800">
          {state.ok}
        </p>
      )}

      {visible.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line bg-white px-4 py-10 text-center text-[11px] text-muted">
          Aucune commande ne correspond à ce filtre.
        </p>
      ) : (
        <ul className="overflow-hidden rounded-xl border border-line bg-white">
          {visible.map((order) => (
            <li key={order.id} className="border-b border-line last:border-b-0">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5">
                <Link
                  href={`/fournisseur/commandes/${order.id}`}
                  className="font-mono text-[12px] font-semibold text-slate-900 hover:underline"
                >
                  {order.reference}
                </Link>
                <StatusPill status={order.status} />
                <span className="min-w-0 truncate text-[11px] text-muted">
                  {order.customerName}
                  {order.city ? ` · ${order.city}` : ""}
                </span>
                <span className="text-[11px] text-muted">{day(order.createdAt)}</span>
                <span className="ml-auto text-[12px] font-semibold text-slate-900">
                  {money(order.subtotalCents, order.currency)}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2 px-3 pb-2.5">
                {order.status === "NEW" && (
                  <form action={save}>
                    <input type="hidden" name="id" value={order.id} />
                    <input type="hidden" name="status" value="CONFIRMED" />
                    <button type="submit" disabled={saving} className={button}>
                      {text("fournisseur/valider-commande")}
                    </button>
                  </form>
                )}
                <form action={save}>
                  <input type="hidden" name="id" value={order.id} />
                  <button
                    type="submit"
                    name="status"
                    value="PREPARING"
                    disabled={saving || order.status === "PREPARING"}
                    className={ghost}
                  >
                    {text("fournisseur/en-preparation")}
                  </button>
                </form>
                <form action={save}>
                  <input type="hidden" name="id" value={order.id} />
                  <button
                    type="submit"
                    name="status"
                    value="READY"
                    disabled={saving || order.status === "READY"}
                    className={button}
                  >
                    {text("fournisseur/marquer-prete")}
                  </button>
                </form>
                <a href={vendorInvoiceUrl(order.id)} target="_blank" rel="noreferrer" className={ghost}>
                  {text("fournisseur/voir-facture")}
                </a>
                <Link
                  href={`/fournisseur/commandes/${order.id}`}
                  className="text-[11px] font-medium text-brand hover:underline"
                >
                  Détail →
                </Link>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
