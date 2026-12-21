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
export function OrdersClient({
  orders,
  readOnly = false,
}: {
  orders: VendorOrder[];
  /** Lecture seule : le compte n'a pas le droit « commandes ». */
  readOnly?: boolean;
}) {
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
                : "border-line bg-surface text-muted hover:border-brand/40"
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
        <p className="rounded-lg bg-rose-500/15 px-3 py-2 text-[11px] text-rose-300">{state.error}</p>
      )}
      {state.ok && (
        <p className="rounded-lg bg-emerald-500/15 px-3 py-2 text-[11px] text-emerald-300">
          {state.ok}
        </p>
      )}

      {visible.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line bg-surface px-4 py-10 text-center text-[11px] text-muted">
          Aucune commande ne correspond à ce filtre.
        </p>
      ) : (
        <ul className="overflow-hidden rounded-xl border border-line bg-surface">
          {visible.map((order) => (
            <li key={order.id} className="border-b border-line last:border-b-0">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 pt-2.5">
                <Link
                  href={`/fournisseur/commandes/${order.id}`}
                  className="font-mono text-[12px] font-semibold text-foreground hover:underline"
                >
                  {order.reference}
                </Link>
                <StatusPill status={order.status} />
                <span className="min-w-0 truncate text-[11px] text-muted">
                  {order.customerName}
                  {order.city ? ` · ${order.city}` : ""}
                </span>
                <span className="text-[11px] text-muted">{day(order.createdAt)}</span>
                <span className="ml-auto text-[12px] font-semibold text-foreground">
                  {money(order.subtotalCents, order.currency)}
                </span>
              </div>

              {/* Aperçu des articles : la vignette suffit à savoir quoi préparer. */}
              {order.lines.length > 0 && (
                <ul className="mt-1.5 flex flex-wrap gap-1.5 px-3">
                  {order.lines.slice(0, 4).map((line) => (
                    <li
                      key={`${order.id}-${line.name}`}
                      className="flex items-center gap-1.5 rounded-lg bg-surface-2 py-1 pl-1 pr-2"
                    >
                      {line.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={line.imageUrl}
                          alt=""
                          loading="lazy"
                          className="h-7 w-7 rounded-md object-cover"
                        />
                      ) : (
                        <span className="flex h-7 w-7 items-center justify-center rounded-md bg-surface text-[10px] text-muted">
                          ▦
                        </span>
                      )}
                      <span className="max-w-[120px] truncate text-[10px] text-muted">
                        {line.quantity} × {line.name}
                      </span>
                    </li>
                  ))}
                  {order.lines.length > 4 && (
                    <li className="self-center text-[10px] text-muted">
                      +{order.lines.length - 4} autre(s)
                    </li>
                  )}
                </ul>
              )}

              <div className="flex flex-wrap items-center gap-2 px-3 pb-2.5 pt-1.5">
                {readOnly ? (
                  <>
                    <a href={vendorInvoiceUrl(order.id)} target="_blank" rel="noreferrer" className={ghost}>
                      {text("fournisseur/voir-facture")}
                    </a>
                    <Link
                      href={`/fournisseur/commandes/${order.id}`}
                      className="text-[11px] font-medium text-brand hover:underline"
                    >
                      Détail →
                    </Link>
                  </>
                ) : (
                  <>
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
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
