"use client";

import { PrintLink } from "@/components/print-link";
import Link from "next/link";
import { useActionState, useMemo, useState } from "react";
import { vendorInvoiceUrl, type ShopOrderStatus, type VendorOrder } from "@/lib/api";
import { EMPTY_ACTION_STATE } from "@/lib/action-state";
import { useLocale } from "@/lib/i18n/client";
import type { ScreenKey } from "@/lib/i18n/screens";
import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import { effectiveStatus } from "@/lib/vendor-sales";
import { setVendorOrderStatus } from "./actions";
import { day, money } from "./format";
import { Icon } from "./icons";
import { FilterTabs, Notice, PageHeader, StatusPill } from "./ui";
import { button, ghost, input } from "./styles";

type Filter = "all" | "NEW" | "CONFIRMED" | "PREPARING" | "READY" | "DONE";

const FILTERS: { id: Filter; label: ScreenKey }[] = [
  { id: "all", label: "vendeur/filtre-toutes" },
  { id: "NEW", label: "vendeur/filtre-valider" },
  { id: "CONFIRMED", label: "vendeur/filtre-validees" },
  { id: "PREPARING", label: "vendeur/filtre-prep" },
  { id: "READY", label: "vendeur/filtre-pretes" },
  { id: "DONE", label: "vendeur/filtre-terminees" },
];

const matches = (order: VendorOrder, filter: Filter) => {
  const status = effectiveStatus(order);
  if (filter === "all") return true;
  if (filter === "DONE") return status === "DELIVERED" || status === "CANCELLED";
  return status === filter;
};

/** Le geste suivant, et un seul : c'est lui qui porte le bouton principal. */
const NEXT: Partial<Record<ShopOrderStatus, { status: ShopOrderStatus; label: ScreenKey }>> = {
  NEW: { status: "CONFIRMED", label: "fournisseur/valider-commande" },
  CONFIRMED: { status: "PREPARING", label: "vendeur/commencer" },
  PREPARING: { status: "READY", label: "vendeur/marquer-prete" },
};

export function NextStep({ order }: { order: Pick<VendorOrder, "id" | "status" | "orderStatus"> }) {
  const text = useAdminText();
  const [state, save, saving] = useActionState(setVendorOrderStatus, EMPTY_ACTION_STATE);
  const next = NEXT[effectiveStatus(order)];
  if (!next) return null;
  return (
    <form action={save} className="flex flex-wrap items-center gap-3">
      <input type="hidden" name="id" value={order.id} />
      <input type="hidden" name="status" value={next.status} />
      <button type="submit" disabled={saving} className={button}>
        {saving ? text("vendeur/enregistrement") : text(next.label)}
      </button>
      {state.error && (
        <span role="alert" className="text-sm text-danger">
          {state.error}
        </span>
      )}
    </form>
  );
}

export function PaymentLabel({ order }: { order: Pick<VendorOrder, "paymentStatus" | "status" | "orderStatus"> }) {
  const text = useAdminText();
  // Remise = encaissée ; annulée = plus rien à encaisser.
  const status = effectiveStatus(order);
  if (status === "CANCELLED") return null;
  if (order.paymentStatus === "PAID") {
    return <span className="text-sm font-medium text-ok">{text("vendeur/paye")}</span>;
  }
  if (status === "DELIVERED") return null;
  return <span className="text-sm text-muted">{text("vendeur/a-encaisser")}</span>;
}

/**
 * Export pour le tableur : point-virgule et BOM, le format qu'Excel ouvre
 * correctement en français. Une cellule commençant par `=`, `+`, `-` ou `@`
 * serait exécutée comme une formule : elle est neutralisée.
 */
function toCsv(orders: VendorOrder[]): string {
  const cell = (value: string | number) => {
    const raw = String(value);
    const safe = typeof value === "string" && /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const rows = orders.map((order) => [
    order.reference,
    day(order.createdAt),
    effectiveStatus(order),
    order.paymentStatus ?? "",
    order.customerName,
    order.customerPhone,
    order.city ?? "",
    order.lines.map((line) => `${line.quantity} x ${line.name}`).join(", "),
    (order.subtotalCents / 100).toFixed(2).replace(".", ","),
    order.currency,
  ]);
  const head = [
    "Référence",
    "Date",
    "Statut",
    "Paiement",
    "Client",
    "Téléphone",
    "Ville",
    "Articles",
    "Montant",
    "Devise",
  ];
  return `\uFEFF${[head, ...rows].map((row) => row.map(cell).join(";")).join("\r\n")}`;
}

/** Liste des commandes : filtrer, faire avancer, ouvrir. */
export function OrdersClient({
  orders,
  readOnly = false,
}: {
  orders: VendorOrder[];
  /** Lecture seule : le compte n'a pas le droit « commandes ». */
  readOnly?: boolean;
}) {
  const text = useAdminText();
  const locale = useLocale();
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    const digits = term.replace(/\D/g, "");
    return orders.filter((order) => {
      if (!matches(order, filter)) return false;
      if (!term) return true;
      return (
        `${order.reference} ${order.customerName} ${order.city ?? ""}`
          .toLowerCase()
          .includes(term) ||
        (digits.length >= 3 && order.customerPhone.replace(/\D/g, "").includes(digits))
      );
    });
  }, [orders, filter, search]);

  function download() {
    const url = URL.createObjectURL(new Blob([toCsv(visible)], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `commandes-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <div>
      <PageHeader
        title={text("fournisseur/nav-commandes")}
        description={text("vendeur/cmd-texte")}
        action={
          <div className="flex flex-wrap gap-2">
            <PrintLink href="/fournisseur/rapport/commandes">{text("impression/imprimer")}</PrintLink>
            <button type="button" onClick={download} disabled={visible.length === 0} className={ghost}>
              {text("vendeur/exporter")}
            </button>
          </div>
        }
      />
      {readOnly && (
        <div className="mb-5">
          <Notice>{text("vendeur/cmd-lecture")}</Notice>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <FilterTabs
          value={filter}
          onChange={setFilter}
          items={FILTERS.map((item) => ({
            id: item.id,
            label: text(item.label),
            count: orders.filter((order) => matches(order, item.id)).length,
          }))}
        />
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder={text("vendeur/cmd-chercher")}
          aria-label={text("fournisseur/recherche")}
          className={`${input} mt-0 sm:max-w-72`}
        />
      </div>

      {visible.length === 0 ? (
        <p className="py-16 text-center text-[15px] text-muted">
          {orders.length === 0 ? text("fournisseur/aucune-commande") : text("vendeur/cmd-aucune")}
        </p>
      ) : (
        <ul className="mt-5 divide-y divide-line rounded-xl border border-line bg-surface">
          {visible.map((order) => (
            <li key={order.id} className="p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <Link
                      href={`/fournisseur/commandes/${order.id}`}
                      className="font-semibold tabular-nums underline-offset-4 hover:underline"
                    >
                      {order.reference}
                    </Link>
                    <StatusPill status={effectiveStatus(order)} />
                  </div>
                  <p className="mt-1 text-sm text-muted">
                    {[order.customerName, order.city, day(order.createdAt, locale)]
                      .filter(Boolean)
                      .join(", ")}
                  </p>
                </div>
                <div className="sm:text-right">
                  <p className="font-semibold tabular-nums">
                    {money(order.subtotalCents, order.currency, locale)}
                  </p>
                  <PaymentLabel order={order} />
                </div>
              </div>

              <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
                {order.lines.slice(0, 4).map((line) => (
                  <li key={line.productId ?? line.name} className="flex min-w-0 items-center gap-2">
                    <LineThumb url={line.imageUrl} className="size-9" />
                    <span className="max-w-52 truncate text-sm">
                      {line.quantity} × {line.name}
                    </span>
                  </li>
                ))}
                {order.lines.length > 4 && (
                  <li className="self-center text-sm text-muted">
                    {text("vendeur/autres").replace("{count}", String(order.lines.length - 4))}
                  </li>
                )}
              </ul>

              <div className="mt-4 flex flex-wrap items-center gap-2.5">
                {!readOnly && <NextStep order={order} />}
                <a
                  href={vendorInvoiceUrl(order.id)}
                  target="_blank"
                  rel="noreferrer"
                  className={ghost}
                >
                  {text("fournisseur/voir-facture")}
                </a>
                <PrintLink href="/fournisseur/rapport/commande" params={{ id: order.id }}>
                  {text("impression/bon-lien")}
                </PrintLink>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Vignette d'un article : on prépare de vue, pas de mémoire. */
export function LineThumb({ url, className }: { url?: string | null; className: string }) {
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={url}
      alt=""
      loading="lazy"
      className={`shrink-0 rounded-lg bg-surface-2 object-cover ${className}`}
    />
  ) : (
    <span
      className={`flex shrink-0 items-center justify-center rounded-lg bg-surface-2 text-muted ${className}`}
    >
      <Icon name="products" className="size-4" />
    </span>
  );
}
