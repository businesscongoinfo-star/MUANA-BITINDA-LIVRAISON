"use client";

import Link from "next/link";
import { useActionState, useMemo, useState } from "react";
import { PasswordCard } from "./password-card";
import type { Locale } from "@mb/shared";
import { CARGO_CATEGORIES, CARGO_LABELS } from "@mb/shared";
import { EMPTY_ACTION_STATE } from "@/lib/action-state";
import type { ScreenKey } from "@/lib/i18n/screens";
import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import type {
  CategoryFee,
  ShopOrderStatus,
  VendorClient,
  VendorOrder,
  VendorProduct,
  VendorSession,
  VendorTeamMember,
} from "@/lib/api";
import { vendorInvoiceUrl } from "@/lib/api";
import {
  addVendorTeamMember,
  createVendor,
  deleteVendorProduct,
  removeVendorTeamMember,
  saveVendorProduct,
  saveVendorShop,
  setVendorOrderStatus,
  updateVendorTeamMember,
} from "./actions";

const input =
  "mt-1 w-full rounded-lg border border-line bg-surface px-2.5 py-2 text-xs outline-none focus:border-brand focus:ring-2 focus:ring-brand/25";
const label = "text-[11px] font-medium text-muted";
const button =
  "rounded-lg bg-brand px-3 py-2 text-[11px] font-semibold text-white hover:bg-brand-dark disabled:opacity-60";
const ghost =
  "rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[11px] font-medium hover:border-brand/40 disabled:opacity-50";

const money = (cents: number, currency = "USD") =>
  `${(cents / 100).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`;

type Tab = "dashboard" | "orders" | "clients" | "team" | "products" | "settings";

const TABS: { id: Tab; key: ScreenKey; icon: string }[] = [
  { id: "dashboard", key: "fournisseur/onglet-tableau", icon: "◎" },
  { id: "orders", key: "fournisseur/onglet-commandes", icon: "▤" },
  { id: "clients", key: "fournisseur/onglet-clients", icon: "☺" },
  { id: "team", key: "fournisseur/onglet-equipe", icon: "◍" },
  { id: "products", key: "fournisseur/onglet-articles", icon: "▦" },
  { id: "settings", key: "fournisseur/onglet-reglages", icon: "⚙" },
];

/** Formulaire d'ouverture : nom, adresse, contact. */
export function VendorApplyForm() {
  const text = useAdminText();
  const [state, save, saving] = useActionState(createVendor, EMPTY_ACTION_STATE);

  return (
    <form action={save} className="grid gap-3 rounded-xl border border-line bg-surface p-4 sm:grid-cols-2">
      <label className="block">
        <span className={label}>{text("fournisseur/nom-requis")}</span>
        <input name="name" required maxLength={80} className={input} />
      </label>
      <label className="block">
        <span className={label}>{text("fournisseur/adresse-requise")}</span>
        <input name="slug" required maxLength={40} placeholder="monsieur-cafe" className={input} />
        <span className="mt-1 block text-[10px] text-muted">
          /boutique/b/<span className="font-mono">votre-adresse</span>
        </span>
      </label>
      <label className="block">
        <span className={label}>{text("fournisseur/ville")}</span>
        <input name="city" maxLength={120} className={input} />
      </label>
      <label className="block">
        <span className={label}>{text("fournisseur/pays")}</span>
        <input name="country" maxLength={40} placeholder="CG" className={input} />
      </label>
      <label className="block">
        <span className={label}>{text("fournisseur/telephone")}</span>
        <input name="phone" maxLength={32} className={input} />
      </label>
      <label className="block">
        <span className={label}>{text("fournisseur/contact")}</span>
        <input name="contactName" maxLength={120} className={input} />
      </label>
      <label className="block sm:col-span-2">
        <span className={label}>{text("fournisseur/description")}</span>
        <textarea name="description" rows={2} maxLength={400} className={input} />
      </label>
      <label className="block">
        <span className={label}>{text("fournisseur/devise")}</span>
        <select name="currency" defaultValue="USD" className={input}>
          {["USD", "EUR", "CDF", "XAF", "XOF", "NGN"].map((code) => (
            <option key={code} value={code}>
              {code}
            </option>
          ))}
        </select>
      </label>
      <div className="flex items-end">
        <button type="submit" disabled={saving} className={button}>
          {text("fournisseur/creer")}
        </button>
      </div>

      {state.error && (
        <p className="sm:col-span-2 rounded-lg bg-rose-50 px-3 py-2 text-[11px] text-rose-700">
          {state.error}
        </p>
      )}
      {state.ok && (
        <p className="sm:col-span-2 rounded-lg bg-emerald-50 px-3 py-2 text-[11px] text-emerald-800">
          {state.ok}
        </p>
      )}
    </form>
  );
}

/** Sélecteur de catégorie de marchandise, partagé création et édition. */
function CargoSelect({ value }: { value?: string | null }) {
  const text = useAdminText();
  return (
    <label className="block">
      <span className={label}>{text("fournisseur/categorie-cargo")}</span>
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

/** Un article, avec son édition repliée. */
function ProductRow({ product, currency }: { product: VendorProduct; currency: string }) {
  const text = useAdminText();
  const [state, save, saving] = useActionState(saveVendorProduct, EMPTY_ACTION_STATE);
  const [removeState, remove, removing] = useActionState(deleteVendorProduct, EMPTY_ACTION_STATE);

  return (
    <li className="rounded-xl border border-line bg-surface p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-3">
          {product.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={product.imageUrl}
              alt=""
              className="h-11 w-11 rounded-lg object-cover"
              loading="lazy"
            />
          ) : (
            <span className="flex h-11 w-11 items-center justify-center rounded-lg bg-slate-100 text-slate-400">
              ▦
            </span>
          )}
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{product.name}</p>
            <p className="text-[11px] text-muted">
              {money(product.priceCents, product.currency || currency)}
              {product.cargoCategory ? ` · ${CARGO_LABELS[product.cargoCategory]}` : ""}
              {product.stock === null
                ? ""
                : ` · ${text("fournisseur/en-stock").replace("{count}", String(product.stock))}`}
            </p>
          </div>
        </div>
        <span
          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
            product.published ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"
          }`}
        >
          {product.published ? text("fournisseur/publie") : text("fournisseur/brouillon")}
        </span>
      </div>

      <details className="mt-2">
        <summary className="cursor-pointer text-[11px] font-medium text-brand">
          {text("fournisseur/modifier")}
        </summary>
        <form action={save} className="mt-2 grid gap-2 sm:grid-cols-2">
          <input type="hidden" name="id" value={product.id} />
          <input type="hidden" name="currency" value={product.currency || currency} />
          <label className="block">
            <span className={label}>{text("fournisseur/nom-article")}</span>
            <input name="name" defaultValue={product.name} className={input} />
          </label>
          <label className="block">
            <span className={label}>{text("fournisseur/prix")}</span>
            <input
              name="price"
              defaultValue={(product.priceCents / 100).toFixed(2)}
              inputMode="decimal"
              className={input}
            />
          </label>
          <label className="block">
            <span className={label}>{text("fournisseur/stock")}</span>
            <input
              name="stock"
              defaultValue={product.stock === null ? "" : String(product.stock)}
              inputMode="numeric"
              className={input}
            />
          </label>
          <label className="block">
            <span className={label}>{text("fournisseur/rayon")}</span>
            <input name="category" defaultValue={product.category ?? ""} className={input} />
          </label>
          <CargoSelect value={product.cargoCategory} />
          <label className="block sm:col-span-2">
            <span className={label}>{text("fournisseur/photo-adresse")}</span>
            <input name="imageUrl" defaultValue={product.imageUrl ?? ""} className={input} />
          </label>
          <label className="flex items-center gap-2 text-[11px]">
            <input type="checkbox" name="published" defaultChecked={product.published} />
            {text("fournisseur/publie-f")}
          </label>
          <div className="flex items-center gap-2">
            <button type="submit" disabled={saving} className={button}>
              {text("fournisseur/enregistrer")}
            </button>
            <button
              type="submit"
              formAction={remove}
              disabled={removing}
              className="rounded-lg border border-rose-200 px-3 py-2 text-[11px] font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-50"
            >
              {text("fournisseur/supprimer")}
            </button>
          </div>
          {state.error && <p className="sm:col-span-2 text-[11px] text-rose-700">{state.error}</p>}
          {removeState.error && (
            <p className="sm:col-span-2 text-[11px] text-rose-700">{removeState.error}</p>
          )}
          {removeState.ok && (
            <p className="sm:col-span-2 text-[11px] text-emerald-800">{removeState.ok}</p>
          )}
        </form>
      </details>
    </li>
  );
}

/** Nouvel article du fournisseur, replié par défaut. */
function NewProduct({ currency }: { currency: string }) {
  const text = useAdminText();
  const [state, save, saving] = useActionState(saveVendorProduct, EMPTY_ACTION_STATE);

  return (
    <details className="rounded-xl border border-dashed border-line bg-surface">
      <summary className="cursor-pointer px-3 py-3 text-[11px] font-semibold text-brand">
        + {text("fournisseur/nouveau-produit")}
      </summary>
      <form action={save} className="grid gap-2 border-t border-line p-3 sm:grid-cols-2">
        <input type="hidden" name="currency" value={currency} />
        <label className="block">
          <span className={label}>{text("fournisseur/nom-article")}</span>
          <input name="name" required maxLength={120} className={input} />
        </label>
        <label className="block">
          <span className={label}>{text("fournisseur/prix")}</span>
          <input name="price" required inputMode="decimal" placeholder="12,50" className={input} />
        </label>
        <label className="block">
          <span className={label}>{text("fournisseur/stock")}</span>
          <input name="stock" inputMode="numeric" className={input} />
        </label>
        <label className="block">
          <span className={label}>{text("fournisseur/rayon")}</span>
          <input name="category" maxLength={60} className={input} />
        </label>
        <CargoSelect />
        <label className="block sm:col-span-2">
          <span className={label}>{text("fournisseur/description-champ")}</span>
          <textarea name="description" rows={2} maxLength={2000} className={input} />
        </label>
        <label className="block sm:col-span-2">
          <span className={label}>{text("fournisseur/photo-adresse")}</span>
          <input name="imageUrl" maxLength={500} className={input} />
        </label>
        <label className="flex items-center gap-2 text-[11px]">
          <input type="checkbox" name="published" defaultChecked />
          {text("fournisseur/publier-tout-de-suite")}
        </label>
        <div className="flex items-end">
          <button type="submit" disabled={saving} className={button}>
            {text("fournisseur/ajouter-article")}
          </button>
        </div>
        {state.error && (
          <p className="sm:col-span-2 rounded-lg bg-rose-50 px-3 py-2 text-[11px] text-rose-700">
            {state.error}
          </p>
        )}
        {state.ok && (
          <p className="sm:col-span-2 rounded-lg bg-emerald-50 px-3 py-2 text-[11px] text-emerald-800">
            {state.ok}
          </p>
        )}
      </form>
    </details>
  );
}

/** Libellé et couleur d'un statut de commande côté boutique. */
function statusLabel(status: ShopOrderStatus, t: (key: ScreenKey) => string): string {
  if (status === "READY") return t("fournisseur/prete");
  if (status === "PREPARING") return t("fournisseur/en-preparation");
  if (status === "CONFIRMED") return t("fournisseur/commande-confirmee");
  if (status === "DELIVERED") return t("fournisseur/commande-livree");
  if (status === "CANCELLED") return t("fournisseur/commande-annulee");
  return t("fournisseur/commande-nouvelle");
}

/** Une commande : détail, validation, avancement, facture. */
function OrderRow({ order }: { order: VendorOrder }) {
  const text = useAdminText();
  const [state, save, saving] = useActionState(setVendorOrderStatus, EMPTY_ACTION_STATE);
  const [open, setOpen] = useState(false);
  const status = order.status;

  return (
    <li className="rounded-xl border border-line bg-surface">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="flex w-full flex-wrap items-center justify-between gap-2 p-3 text-left"
      >
        <div>
          <p className="font-mono text-xs font-semibold">{order.reference}</p>
          <p className="text-[11px] text-muted">
            {new Date(order.createdAt).toLocaleDateString("fr-FR")}
            {order.city ? ` · ${order.city}` : ""}
            {order.customerName ? ` · ${order.customerName}` : ""}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
              status === "READY"
                ? "bg-emerald-100 text-emerald-800"
                : status === "PREPARING"
                  ? "bg-sky-100 text-sky-800"
                  : status === "CONFIRMED"
                    ? "bg-indigo-100 text-indigo-800"
                    : "bg-amber-100 text-amber-900"
            }`}
          >
            {statusLabel(status, text)}
          </span>
          <span className="text-sm font-semibold">
            {money(order.subtotalCents, order.currency)}
          </span>
        </div>
      </button>

      {open && (
        <div className="border-t border-line p-3">
          <ul className="space-y-0.5 text-[11px] text-muted">
            {order.lines.map((line) => (
              <li key={`${order.id}-${line.name}`} className="flex justify-between gap-2">
                <span>
                  {line.quantity} × {line.name}
                </span>
                <span>{money(line.lineTotalCents, order.currency)}</span>
              </li>
            ))}
          </ul>

          <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
            <span className="text-muted">{text("fournisseur/client")} :</span>
            <span className="font-medium">{order.customerName}</span>
            {order.customerPhone && (
              <a href={`tel:${order.customerPhone.replace(/\s/g, "")}`} className="text-brand underline">
                {order.customerPhone}
              </a>
            )}
            {order.note && <span className="text-muted">— {order.note}</span>}
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-2">
            {status === "NEW" && (
              <button
                type="submit"
                form={`confirm-${order.id}`}
                disabled={saving}
                className={button}
              >
                {text("fournisseur/valider-commande")}
              </button>
            )}
            <form id={`confirm-${order.id}`} action={save} className="hidden">
              <input type="hidden" name="id" value={order.id} />
              <input type="hidden" name="status" value="CONFIRMED" />
            </form>

            <form action={save} className="flex flex-wrap gap-2">
              <input type="hidden" name="id" value={order.id} />
              <button type="submit" name="status" value="PREPARING" disabled={saving || status === "PREPARING"} className={ghost}>
                {text("fournisseur/en-preparation")}
              </button>
              <button type="submit" name="status" value="READY" disabled={saving || status === "READY"} className={button}>
                {text("fournisseur/marquer-prete")}
              </button>
            </form>

            <a href={vendorInvoiceUrl(order.id)} target="_blank" rel="noreferrer" className={ghost}>
              {text("fournisseur/voir-facture")}
            </a>
            <a href={vendorInvoiceUrl(order.id, true)} className={ghost}>
              {text("fournisseur/facture-telecharger")}
            </a>
          </div>

          {state.error && <p className="mt-1 text-[11px] text-rose-700">{state.error}</p>}
          {state.ok && <p className="mt-1 text-[11px] text-emerald-800">{state.ok}</p>}
        </div>
      )}
    </li>
  );
}

/** Une personne de l'équipe, avec ses droits modifiables. */
function TeamRow({ member }: { member: VendorTeamMember }) {
  const text = useAdminText();
  const [state, save, saving] = useActionState(updateVendorTeamMember, EMPTY_ACTION_STATE);
  const [removeState, remove, removing] = useActionState(removeVendorTeamMember, EMPTY_ACTION_STATE);

  return (
    <li className="rounded-xl border border-line bg-surface p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-sm font-medium">{member.fullName ?? member.memberId}</p>
          <p className="text-[11px] text-muted">
            {member.email ?? ""}
            {member.note ? ` · ${member.note}` : ""}
          </p>
        </div>
        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
          {member.role === "MANAGER"
            ? text("fournisseur/role-manager")
            : member.role === "SUPPORT"
              ? text("fournisseur/role-support")
              : text("fournisseur/role-preparer")}
        </span>
      </div>

      <form action={save} className="mt-2 grid gap-2 sm:grid-cols-2">
        <input type="hidden" name="id" value={member.id} />
        <label className="block">
          <span className={label}>{text("fournisseur/role")}</span>
          <select name="role" defaultValue={member.role} className={input}>
            <option value="MANAGER">{text("fournisseur/role-manager")}</option>
            <option value="PREPARER">{text("fournisseur/role-preparer")}</option>
            <option value="SUPPORT">{text("fournisseur/role-support")}</option>
          </select>
        </label>
        <div className="flex flex-wrap items-end gap-3 text-[11px]">
          <label className="flex items-center gap-1.5">
            <input type="checkbox" name="canManageProducts" defaultChecked={member.canManageProducts} />
            {text("fournisseur/droit-produits")}
          </label>
          <label className="flex items-center gap-1.5">
            <input type="checkbox" name="canManageOrders" defaultChecked={member.canManageOrders} />
            {text("fournisseur/droit-commandes")}
          </label>
          <label className="flex items-center gap-1.5">
            <input type="checkbox" name="canManageSettings" defaultChecked={member.canManageSettings} />
            {text("fournisseur/droit-reglages")}
          </label>
        </div>
        <div className="flex items-center gap-2 sm:col-span-2">
          <button type="submit" disabled={saving} className={button}>
            {text("fournisseur/enregistrer")}
          </button>
          <button
            type="submit"
            formAction={remove}
            disabled={removing}
            className="rounded-lg border border-rose-200 px-3 py-2 text-[11px] font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-50"
          >
            {text("fournisseur/equipe-retirer")}
          </button>
        </div>
        {state.error && <p className="sm:col-span-2 text-[11px] text-rose-700">{state.error}</p>}
        {removeState.error && (
          <p className="sm:col-span-2 text-[11px] text-rose-700">{removeState.error}</p>
        )}
      </form>
    </li>
  );
}

/**
 * Espace boutique, en onglets.
 *
 * Un seul écran, comme le back-office d'une boutique en ligne : onglets
 * collants en haut sur téléphone, latéraux sur ordinateur. Chaque onglet ne
 * rend que son contenu — les données, elles, arrivent par le serveur, donc rien
 * ne saute quand on change d'onglet.
 */
export function VendorDashboard({
  vendor,
  shop,
  products,
  orders,
  clients,
  team,
  stats,
  rates,
  labels,
  locale,
}: {
  vendor: NonNullable<VendorSession["vendor"]>;
  shop: {
    name: string;
    description: string;
    city: string;
    country: string;
    phone: string;
    contactName: string;
    email: string;
    pickupInfo: string;
    logoUrl?: string;
  };
  products: VendorProduct[];
  orders: VendorOrder[];
  clients: VendorClient[];
  team: VendorTeamMember[];
  stats: Awaited<ReturnType<typeof import("@/lib/api").getVendorStats>> | null;
  /** Suppléments publics par catégorie : ce que le client paie en plus. */
  rates: Record<string, CategoryFee>;
  locale: Locale;
  labels: {
    articles: string;
    commandes: string;
    ventes: string;
    aPreparer: string;
    enPreparation: string;
    prete: string;
    marquerPreparation: string;
    marquerPrete: string;
    sansCoordonnees: string;
    commission: string;
    reglages: string;
    enregistrer: string;
    retrait: string;
    attenteTitre: string;
    attenteTexte: string;
    suspendueTexte: string;
    fermeeTexte: string;
    rouvrir: string;
    fermer: string;
    aucuneCommande: string;
    emptyCatalog: string;
    publicLink: string;
  };
}) {
  const text = useAdminText();
  const [state, save, saving] = useActionState(saveVendorShop, EMPTY_ACTION_STATE);
  const [teamState, addTeam, addingTeam] = useActionState(addVendorTeamMember, EMPTY_ACTION_STATE);
  const [open, setOpen] = useState(vendor.open);
  const [tab, setTab] = useState<Tab>("dashboard");
  const [search, setSearch] = useState("");

  const filteredProducts = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return products;
    return products.filter((product) =>
      `${product.name} ${product.category ?? ""}`.toLowerCase().includes(term),
    );
  }, [products, search]);

  const pending = orders.filter((order) => order.status === "NEW").length;
  const counts: Record<Tab, number | null> = {
    dashboard: null,
    orders: pending || null,
    clients: clients.length || null,
    team: team.length || null,
    products: null,
    settings: null,
  };

  return (
    <div className="space-y-4 lg:flex lg:gap-5 lg:space-y-0">
      {/* Navigation : défilement horizontal sur téléphone, colonne sur ordinateur. */}
      <nav
        aria-label={text("fournisseur/titre")}
        className="sticky top-14 z-10 -mx-4 flex snap-x gap-1 overflow-x-auto border-b border-line bg-background/95 px-4 py-2 backdrop-blur lg:mx-0 lg:w-52 lg:shrink-0 lg:flex-col lg:overflow-visible lg:border-b-0 lg:border-r lg:bg-transparent lg:px-0 lg:py-0 lg:pr-3 lg:backdrop-blur-none"
      >
        {TABS.map((item) => {
          const active = tab === item.id;
          const count = counts[item.id];
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              aria-current={active ? "page" : undefined}
              className={`flex shrink-0 snap-start items-center gap-2 rounded-lg px-3 py-2 text-[11px] font-medium transition-colors lg:w-full lg:text-xs ${
                active
                  ? "bg-brand text-white"
                  : "text-muted hover:bg-surface hover:text-foreground"
              }`}
            >
              <span aria-hidden className="text-sm">
                {item.icon}
              </span>
              <span className="whitespace-nowrap">{text(item.key)}</span>
              {count ? (
                <span
                  className={`ml-auto rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                    active ? "bg-white/20 text-white" : "bg-amber-100 text-amber-900"
                  }`}
                >
                  {count}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>

      <div className="min-w-0 flex-1 space-y-5">
        {/* Bandeau d'état : toujours visible, quel que soit l'onglet. */}
        <div className="rounded-xl border border-line bg-surface p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 items-start gap-3">
              {shop.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={shop.logoUrl} alt="" className="h-12 w-12 rounded-xl object-cover" />
              ) : (
                <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-brand/10 text-lg font-semibold text-brand">
                  {vendor.name.slice(0, 1).toUpperCase()}
                </span>
              )}
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="truncate text-lg font-semibold">{vendor.name}</h2>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      vendor.status === "ACTIVE"
                        ? "bg-emerald-100 text-emerald-800"
                        : vendor.status === "PENDING"
                          ? "bg-amber-100 text-amber-800"
                          : "bg-rose-100 text-rose-800"
                    }`}
                  >
                    {vendor.status === "ACTIVE"
                      ? text("fournisseur/active")
                      : vendor.status === "PENDING"
                        ? labels.attenteTitre
                        : text("fournisseur/suspendue")}
                  </span>
                </div>
                <p className="mt-1 truncate text-[11px] text-muted">
                  <Link href={labels.publicLink} className="font-mono underline">
                    {labels.publicLink}
                  </Link>
                  {" · "}
                  {labels.commission} {(vendor.commissionBps / 100).toFixed(1)} %
                </p>
              </div>
            </div>

            <a href={labels.publicLink} className={ghost} target="_blank" rel="noreferrer">
              Voir ma vitrine ↗
            </a>
          </div>

          {vendor.status === "PENDING" && (
            <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
              {labels.attenteTexte}
            </p>
          )}
          {vendor.status === "SUSPENDED" && (
            <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-[11px] text-rose-800">
              {labels.suspendueTexte}
              {vendor.reviewNote ? ` — ${vendor.reviewNote}` : ""}
            </p>
          )}
        </div>

        {tab === "dashboard" && (
          <div className="space-y-4">
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                {
                  label: labels.articles,
                  value: stats?.published ?? 0,
                  hint:
                    (stats?.outOfStock ?? 0) > 0
                      ? `${stats?.outOfStock} en rupture`
                      : `${stats?.products ?? products.length} au catalogue`,
                  action: () => setTab("products"),
                },
                {
                  label: labels.commandes,
                  value: stats?.orders ?? orders.length,
                  hint: "depuis l'ouverture",
                  action: () => setTab("orders"),
                },
                {
                  label: labels.aPreparer,
                  value: pending,
                  hint: pending > 0 ? "à traiter aujourd'hui" : "rien en attente",
                  action: () => setTab("orders"),
                },
                {
                  label: labels.ventes,
                  value: money(stats?.salesCents ?? 0, stats?.currency ?? vendor.currency),
                  hint: `${labels.commission} ${(vendor.commissionBps / 100).toFixed(1)} %`,
                  action: () => setTab("clients"),
                },
              ].map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={item.action}
                  className={`rounded-xl border border-line p-3 text-left transition-colors hover:border-brand/40 ${
                    item.label === labels.aPreparer && pending > 0
                      ? "bg-amber-50 ring-1 ring-amber-200"
                      : "bg-surface"
                  }`}
                >
                  <dt className="text-[10px] text-muted">{item.label}</dt>
                  <dd className="text-base font-semibold">{item.value}</dd>
                  <dd className="text-[10px] text-muted">{item.hint}</dd>
                </button>
              ))}
            </dl>

            <section className="rounded-xl border border-line bg-surface p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-sm font-semibold">{labels.commandes}</h3>
                <button type="button" onClick={() => setTab("orders")} className="text-[11px] font-medium text-brand hover:underline">
                  Tout voir →
                </button>
              </div>
              {orders.length === 0 ? (
                <p className="mt-2 text-[11px] text-muted">{labels.aucuneCommande}</p>
              ) : (
                <ul className="mt-2 divide-y divide-line text-[11px]">
                  {orders.slice(0, 4).map((order) => (
                    <li key={order.id} className="flex items-center justify-between gap-2 py-2">
                      <span className="font-mono">{order.reference}</span>
                      <span className="truncate text-muted">{order.customerName}</span>
                      <span className="font-medium">{money(order.subtotalCents, order.currency)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="rounded-xl border border-line bg-surface p-4">
              <h3 className="text-sm font-semibold">{labels.retrait}</h3>
              <p className="mt-1 text-[11px] text-muted">
                {shop.pickupInfo || text("fournisseur/retrait")}
              </p>
              <button type="button" onClick={() => setTab("settings")} className="mt-2 text-[11px] font-medium text-brand hover:underline">
                Modifier →
              </button>
            </section>
          </div>
        )}

        {tab === "orders" && (
          <section className="space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-sm font-semibold">{labels.commandes}</h3>
              <p className="text-[11px] text-muted">
                Validez, préparez, puis éditez la facture de chaque commande.
              </p>
            </div>
            {orders.length === 0 ? (
              <p className="rounded-xl border border-dashed border-line bg-surface px-4 py-8 text-center text-[11px] text-muted">
                {labels.aucuneCommande}
              </p>
            ) : (
              <ul className="space-y-2">
                {orders.map((order) => (
                  <OrderRow key={order.id} order={order} />
                ))}
              </ul>
            )}
          </section>
        )}

        {tab === "clients" && (
          <section className="space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-sm font-semibold">{text("fournisseur/onglet-clients")}</h3>
              <p className="text-[11px] text-muted">
                {clients.length} client{clients.length === 1 ? "" : "s"} ·{" "}
                {money(
                  clients.reduce((sum, client) => sum + client.spentCents, 0),
                  clients[0]?.currency ?? vendor.currency,
                )}
              </p>
            </div>
            {clients.length === 0 ? (
              <p className="rounded-xl border border-dashed border-line bg-surface px-4 py-8 text-center text-[11px] text-muted">
                {text("fournisseur/aucun-client")}
              </p>
            ) : (
              <ul className="grid gap-2 sm:grid-cols-2">
                {clients.map((client) => (
                  <li key={client.key} className="rounded-xl border border-line bg-surface p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{client.fullName}</p>
                        <p className="text-[11px] text-muted">
                          {client.city ?? "—"}
                          {client.email ? ` · ${client.email}` : ""}
                        </p>
                      </div>
                      <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                        {text("fournisseur/client-commandes").replace(
                          "{count}",
                          String(client.orders),
                        )}
                      </span>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <a
                        href={`tel:${client.phone.replace(/\s/g, "")}`}
                        className="font-medium text-brand hover:underline"
                      >
                        {client.phone}
                      </a>
                      <span className="text-muted">
                        {new Date(client.lastOrderAt).toLocaleDateString("fr-FR")} ·{" "}
                        <span className="font-mono">{client.lastReference}</span>
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-muted">
                      {money(client.spentCents, client.currency)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {tab === "team" && (
          <section className="space-y-3">
            <div>
              <h3 className="text-sm font-semibold">{text("fournisseur/equipe-titre")}</h3>
              <p className="mt-1 max-w-2xl text-[11px] text-muted">
                {text("fournisseur/equipe-texte")}
              </p>
            </div>
            {team.length === 0 ? (
              <p className="rounded-xl border border-dashed border-line bg-surface px-4 py-6 text-center text-[11px] text-muted">
                {text("fournisseur/equipe-vide")}
              </p>
            ) : (
              <ul className="space-y-2">
                {team.map((member) => (
                  <TeamRow key={member.id} member={member} />
                ))}
              </ul>
            )}

            <form action={addTeam} className="grid gap-2 rounded-xl border border-dashed border-line bg-surface p-3 sm:grid-cols-2">
              <h4 className="text-[11px] font-semibold sm:col-span-2">
                + {text("fournisseur/equipe-ajouter")}
              </h4>
              <label className="block">
                <span className={label}>{text("fournisseur/equipe-email")}</span>
                <input name="email" type="email" required className={input} />
              </label>
              <label className="block">
                <span className={label}>{text("fournisseur/role")}</span>
                <select name="role" defaultValue="PREPARER" className={input}>
                  <option value="MANAGER">{text("fournisseur/role-manager")}</option>
                  <option value="PREPARER">{text("fournisseur/role-preparer")}</option>
                  <option value="SUPPORT">{text("fournisseur/role-support")}</option>
                </select>
              </label>
              <div className="flex flex-wrap items-end gap-3 text-[11px] sm:col-span-2">
                <label className="flex items-center gap-1.5">
                  <input type="checkbox" name="canManageProducts" defaultChecked />
                  {text("fournisseur/droit-produits")}
                </label>
                <label className="flex items-center gap-1.5">
                  <input type="checkbox" name="canManageOrders" defaultChecked />
                  {text("fournisseur/droit-commandes")}
                </label>
                <label className="flex items-center gap-1.5">
                  <input type="checkbox" name="canManageSettings" />
                  {text("fournisseur/droit-reglages")}
                </label>
              </div>
              <div className="flex items-end">
                <button type="submit" disabled={addingTeam} className={button}>
                  {text("fournisseur/equipe-ajouter")}
                </button>
              </div>
              {teamState.error && (
                <p className="sm:col-span-2 text-[11px] text-rose-700">{teamState.error}</p>
              )}
              {teamState.ok && (
                <p className="sm:col-span-2 text-[11px] text-emerald-800">{teamState.ok}</p>
              )}
            </form>
          </section>
        )}

        {tab === "products" && (
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">{labels.articles}</h3>
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={text("fournisseur/recherche")}
                className="w-full max-w-[220px] rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[11px] outline-none focus:border-brand"
              />
            </div>
            {filteredProducts.length === 0 ? (
              <p className="rounded-xl border border-dashed border-line bg-surface px-4 py-6 text-center text-[11px] text-muted">
                {labels.emptyCatalog}
              </p>
            ) : (
              <ul className="space-y-2">
                {filteredProducts.map((product) => (
                  <ProductRow key={product.id} product={product} currency={vendor.currency} />
                ))}
              </ul>
            )}
            <NewProduct currency={vendor.currency} />

            <div className="rounded-xl border border-line bg-surface p-3">
              <h4 className="text-[11px] font-semibold">{text("fournisseur/tarifs-titre")}</h4>
              <p className="mt-1 text-[10px] text-muted">{text("fournisseur/tarifs-texte")}</p>
              <ul className="mt-2 grid gap-1.5 text-[11px] sm:grid-cols-2">
                {CARGO_CATEGORIES.filter((code) => rates[code]?.active).map((code) => (
                  <li
                    key={code}
                    className="flex items-center justify-between gap-3 rounded-lg bg-background px-2.5 py-1.5"
                  >
                    <span className="truncate text-muted">{CARGO_LABELS[code]}</span>
                    <span className="shrink-0 font-semibold">
                      +{rates[code].percent} %
                      {rates[code].perKgCents
                        ? ` · ${money(rates[code].perKgCents, vendor.currency)}/kg`
                        : ""}
                    </span>
                  </li>
                ))}
              </ul>
              <Link href="/tarifs" className="mt-2 inline-block text-[11px] font-medium text-brand hover:underline">
                Voir la grille publique →
              </Link>
            </div>
          </section>
        )}

        {tab === "settings" && (
          <section className="space-y-3">
            <h3 className="text-sm font-semibold">{labels.reglages}</h3>
            <form
              id="vendor-settings"
              action={save}
              className="grid gap-2 rounded-xl border border-line bg-surface p-4 sm:grid-cols-2"
            >
              <label className="block sm:col-span-2">
                <span className={label}>{text("fournisseur/nom-boutique")}</span>
                <input name="name" defaultValue={shop.name} maxLength={80} className={input} />
              </label>
              <label className="block sm:col-span-2">
                <span className={label}>{text("fournisseur/logo")}</span>
                <input name="logoUrl" defaultValue={shop.logoUrl ?? ""} maxLength={500} className={input} />
              </label>
              <label className="block sm:col-span-2">
                <span className={label}>{text("fournisseur/description-champ")}</span>
                <textarea
                  name="description"
                  rows={2}
                  maxLength={400}
                  defaultValue={shop.description}
                  className={input}
                />
              </label>
              <label className="block">
                <span className={label}>{text("fournisseur/ville")}</span>
                <input name="city" maxLength={120} defaultValue={shop.city} className={input} />
              </label>
              <label className="block">
                <span className={label}>{text("fournisseur/pays")}</span>
                <input name="country" maxLength={40} defaultValue={shop.country} className={input} />
              </label>
              <label className="block">
                <span className={label}>{text("fournisseur/telephone")}</span>
                <input name="phone" maxLength={32} defaultValue={shop.phone} className={input} />
              </label>
              <label className="block">
                <span className={label}>{text("fournisseur/contact")}</span>
                <input
                  name="contactName"
                  maxLength={120}
                  defaultValue={shop.contactName}
                  className={input}
                />
              </label>
              <label className="block sm:col-span-2">
                <span className={label}>{text("fournisseur/email")}</span>
                <input
                  name="email"
                  type="email"
                  maxLength={160}
                  defaultValue={shop.email}
                  className={input}
                />
              </label>
              <label className="block sm:col-span-2">
                <span className={label}>{labels.retrait}</span>
                <input
                  name="pickupInfo"
                  maxLength={400}
                  defaultValue={shop.pickupInfo}
                  className={input}
                />
              </label>
              <label className="flex items-center gap-2 text-[11px]">
                <input
                  type="checkbox"
                  name="open"
                  defaultChecked={vendor.open}
                  onChange={(event) => setOpen(event.target.checked)}
                />
                {open ? labels.fermer : labels.rouvrir}
              </label>
              <div className="flex items-end justify-end">
                <button type="submit" disabled={saving} className={button}>
                  {labels.enregistrer}
                </button>
              </div>
              {state.error && (
                <p className="sm:col-span-2 text-[11px] text-rose-700">{state.error}</p>
              )}
              {state.ok && (
                <p className="sm:col-span-2 text-[11px] text-emerald-800">{state.ok}</p>
              )}
            </form>
            <PasswordCard locale={locale} />
          </section>
        )}
      </div>
    </div>
  );
}
