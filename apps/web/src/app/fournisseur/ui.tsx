"use client";

import { CARGO_CATEGORIES, CARGO_LABELS } from "@mb/shared";
import type { ShopOrderStatus } from "@/lib/api";
import { useAdminText } from "@/lib/i18n/screens/use-admin-text";

/** Styles partagés du back-office : une seule source pour les champs. */
export const input =
  "mt-1 w-full rounded-lg border border-line bg-surface px-2.5 py-2 text-xs outline-none focus:border-brand focus:ring-2 focus:ring-brand/25";
export const fieldLabel = "text-[11px] font-medium text-muted";
export const button =
  "rounded-lg bg-brand px-3 py-2 text-[11px] font-semibold text-white hover:bg-brand-dark disabled:opacity-60";
export const ghost =
  "rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[11px] font-medium hover:border-brand/40 disabled:opacity-50";

/** Carte blanche d'une section. */
export const card = "rounded-xl border border-line bg-surface";

/** Sélecteur de catégorie de marchandise (surcharge de transport). */
export function CargoSelect({ value }: { value?: string | null }) {
  const text = useAdminText();
  return (
    <label className="block">
      <span className={fieldLabel}>{text("fournisseur/categorie-cargo")}</span>
      <select name="cargoCategory" defaultValue={value ?? ""} className={input}>
        <option value="">—</option>
        {CARGO_CATEGORIES.map((code) => (
          <option key={code} value={code}>
            {CARGO_LABELS[code]}
          </option>
        ))}
      </select>
      <span className="mt-1 block text-[10px] text-muted">
        {text("fournisseur/categorie-cargo-aide")}
      </span>
    </label>
  );
}

/** Étiquette d'état d'une commande, côté boutique. */
export function StatusPill({ status }: { status: ShopOrderStatus }) {
  const text = useAdminText();
  const map: Record<string, { label: string; className: string }> = {
    NEW: { label: text("fournisseur/commande-nouvelle"), className: "bg-amber-500/20 text-amber-200" },
    CONFIRMED: {
      label: text("fournisseur/commande-confirmee"),
      className: "bg-indigo-100 text-indigo-800",
    },
    PREPARING: { label: text("fournisseur/en-preparation"), className: "bg-sky-100 text-sky-800" },
    READY: { label: text("fournisseur/prete"), className: "bg-emerald-500/20 text-emerald-300" },
    DELIVERED: { label: text("fournisseur/commande-livree"), className: "bg-surface-2 text-muted" },
    CANCELLED: { label: text("fournisseur/commande-annulee"), className: "bg-rose-500/20 text-rose-300" },
  };
  const entry = map[status] ?? map.NEW;
  return (
    <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${entry.className}`}>
      {entry.label}
    </span>
  );
}

/** En-tête de page du back-office : titre, texte, action à droite. */
export function PageHeader({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
      <div className="min-w-0">
        <h1 className="text-lg font-semibold tracking-tight text-foreground">{title}</h1>
        {description && <p className="mt-0.5 max-w-2xl text-[11px] text-muted">{description}</p>}
      </div>
      {action}
    </div>
  );
}
