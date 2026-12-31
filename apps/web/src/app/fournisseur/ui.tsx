"use client";

import { CARGO_CATEGORIES, COUNTRIES } from "@mb/shared";
import { useLocale } from "@/lib/i18n/client";
import { cargoText } from "@/lib/shop-format";
import { fieldLabel, input } from "./styles";
import type { ShopOrderStatus } from "@/lib/api";
import { useAdminText } from "@/lib/i18n/screens/use-admin-text";

/** Bandeau d'information ou d'alerte. */
export function Notice({
  tone = "warn",
  children,
}: {
  tone?: "warn" | "danger" | "ok";
  children: React.ReactNode;
}) {
  const style = {
    warn: "bg-amber-500/12 text-warn",
    danger: "bg-rose-500/12 text-danger",
    ok: "bg-emerald-500/12 text-ok",
  }[tone];
  return (
    <p role={tone === "danger" ? "alert" : "status"} className={`rounded-lg px-4 py-3 text-sm ${style}`}>
      {children}
    </p>
  );
}

/** Onglets de filtre avec leur compteur. */
export function FilterTabs<T extends string>({
  items,
  value,
  onChange,
}: {
  items: { id: T; label: string; count: number }[];
  value: T;
  onChange: (id: T) => void;
}) {
  return (
    <div className="-mx-4 flex gap-1 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0">
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          aria-pressed={value === item.id}
          onClick={() => onChange(item.id)}
          className={`min-h-11 shrink-0 whitespace-nowrap rounded-lg px-3 text-sm font-medium ${
            value === item.id
              ? "bg-foreground text-background"
              : "text-muted hover:bg-surface-2 hover:text-foreground"
          }`}
        >
          {item.label} <span className="tabular-nums">{item.count}</span>
        </button>
      ))}
    </div>
  );
}

/** Pays : une liste, là où l'on tapait un code de deux lettres. */
export function CountrySelect({ value, label }: { value?: string; label: string }) {
  const text = useAdminText();
  const locale = useLocale();
  const known = COUNTRIES.some((item) => item.code === value);
  const name = (item: (typeof COUNTRIES)[number]) => (locale === "en" ? item.nameEn : item.name);
  return (
    <label className="block">
      <span className={fieldLabel}>{label}</span>
      <select name="country" defaultValue={value ?? ""} className={input}>
        <option value="">{text("vendeur/pays-choisir")}</option>
        {/* Une ancienne saisie libre reste affichée plutôt que perdue. */}
        {value && !known && <option value={value}>{value}</option>}
        {[...COUNTRIES]
          .sort((a, b) => name(a).localeCompare(name(b)))
          .map((item) => (
            <option key={item.code} value={item.code}>
              {name(item)}
            </option>
          ))}
      </select>
    </label>
  );
}

/** Sélecteur de catégorie de marchandise (surcharge de transport). */
export function CargoSelect({ value }: { value?: string | null }) {
  const text = useAdminText();
  const locale = useLocale();
  return (
    <label className="block">
      <span className={fieldLabel}>{text("fournisseur/categorie-cargo")}</span>
      <select name="cargoCategory" defaultValue={value ?? ""} className={input}>
        <option value="">—</option>
        {CARGO_CATEGORIES.map((code) => (
          <option key={code} value={code}>
            {cargoText(code, locale)}
          </option>
        ))}
      </select>
      <span className="mt-1 block text-xs text-muted">
        {text("fournisseur/categorie-cargo-aide")}
      </span>
    </label>
  );
}

/** Étiquette d'état d'une commande, côté boutique. */
export function StatusPill({ status }: { status: ShopOrderStatus }) {
  const text = useAdminText();
  const map: Record<string, { label: string; className: string }> = {
    NEW: { label: text("fournisseur/commande-nouvelle"), className: "bg-amber-500/15 text-warn" },
    CONFIRMED: { label: text("fournisseur/commande-confirmee"), className: "bg-sky-500/15 text-info" },
    PREPARING: { label: text("fournisseur/en-preparation"), className: "bg-sky-500/15 text-info" },
    READY: { label: text("fournisseur/prete"), className: "bg-emerald-500/15 text-ok" },
    DELIVERED: { label: text("fournisseur/commande-livree"), className: "bg-surface-2 text-muted" },
    CANCELLED: { label: text("fournisseur/commande-annulee"), className: "bg-rose-500/15 text-danger" },
  };
  const entry = map[status] ?? map.NEW;
  return (
    <span className={`whitespace-nowrap rounded-md px-2 py-1 text-xs font-semibold ${entry.className}`}>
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
    <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-2xl normal-case text-foreground">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-sm text-muted">{description}</p>}
      </div>
      {action}
    </div>
  );
}
