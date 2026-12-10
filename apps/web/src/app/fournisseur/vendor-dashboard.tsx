"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { PasswordCard } from "./password-card";
import type { Locale } from "@mb/shared";
import { EMPTY_ACTION_STATE } from "@/lib/action-state";
import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import type { VendorOrder, VendorProduct, VendorSession } from "@/lib/api";
import {
  createVendor,
  deleteVendorProduct,
  saveVendorProduct,
  saveVendorShop,
  setVendorOrderStatus,
} from "./actions";

const input =
  "mt-1 w-full rounded-lg border border-line bg-surface px-2.5 py-2 text-xs outline-none focus:border-brand focus:ring-2 focus:ring-brand/25";
const label = "text-[11px] font-medium text-muted";
const button =
  "rounded-lg bg-brand px-3 py-2 text-[11px] font-semibold text-white hover:bg-brand-dark disabled:opacity-60";

const money = (cents: number, currency = "USD") =>
  `${(cents / 100).toFixed(2)} ${currency}`;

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

/** Une ligne d'article avec son formulaire d'édition replié. */
function ProductRow({ product, currency }: { product: VendorProduct; currency: string }) {
  const text = useAdminText();
  const [state, save, saving] = useActionState(saveVendorProduct, EMPTY_ACTION_STATE);
  const [removeState, remove, removing] = useActionState(deleteVendorProduct, EMPTY_ACTION_STATE);

  return (
    <li className="rounded-xl border border-line bg-surface p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-medium">{product.name}</p>
          <p className="text-[11px] text-muted">
            {money(product.priceCents, product.currency || currency)}
            {product.category ? ` · ${product.category}` : ""}
            {product.stock === null
              ? ""
              : ` · ${text("fournisseur/en-stock").replace("{count}", String(product.stock))}`}
          </p>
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
              className="rounded-lg border border-rose-200 px-3 py-2 text-[11px] font-medium text-rose-700 hover:bg-rose-50"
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

/** Nouvel article du fournisseur. */
function NewProduct({ currency }: { currency: string }) {
  const text = useAdminText();
  const [state, save, saving] = useActionState(saveVendorProduct, EMPTY_ACTION_STATE);

  return (
    <form action={save} className="grid gap-2 rounded-xl border border-dashed border-line bg-surface p-3 sm:grid-cols-2">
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
  );
}

function OrderRow({
  order,
  labels,
}: {
  order: VendorOrder;
  labels: { aPreparer: string; enPreparation: string; prete: string; marquerPrete: string };
}) {
  const [state, save, saving] = useActionState(setVendorOrderStatus, EMPTY_ACTION_STATE);

  return (
    <li className="rounded-xl border border-line bg-surface p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-mono text-xs font-semibold">{order.reference}</p>
          <p className="text-[11px] text-muted">
            {new Date(order.createdAt).toLocaleDateString("fr-FR")}
            {order.city ? ` · ${order.city}` : ""}
          </p>
        </div>
        <div className="text-right">
          <p className="text-sm font-semibold">{money(order.subtotalCents, order.currency)}</p>
          <p className="text-[10px] text-muted">
            {order.status === "READY"
              ? labels.prete
              : order.status === "PREPARING"
                ? labels.enPreparation
                : labels.aPreparer}
          </p>
        </div>
      </div>

      <ul className="mt-2 space-y-0.5 text-[11px] text-muted">
        {order.lines.map((line) => (
          <li key={`${order.id}-${line.name}`} className="flex justify-between gap-2">
            <span>
              {line.quantity} × {line.name}
            </span>
            <span>{money(line.lineTotalCents, order.currency)}</span>
          </li>
        ))}
      </ul>

      <form action={save} className="mt-2 flex flex-wrap gap-2">
        <input type="hidden" name="id" value={order.id} />
        <button
          type="submit"
          name="status"
          value="PREPARING"
          disabled={saving || order.status === "PREPARING"}
          className="rounded-lg border border-line px-2.5 py-1.5 text-[11px] font-medium hover:border-brand/40 disabled:opacity-50"
        >
          {labels.enPreparation}
        </button>
        <button
          type="submit"
          name="status"
          value="READY"
          disabled={saving || order.status === "READY"}
          className="rounded-lg bg-brand px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
        >
          {labels.marquerPrete}
        </button>
        {state.error && <p className="text-[11px] text-rose-700">{state.error}</p>}
      </form>
    </li>
  );
}

/** Tableau de bord une fois la boutique créée. */
export function VendorDashboard({
  vendor,
  shop,
  products,
  orders,
  stats,
  labels,
  locale,
}: {
  vendor: NonNullable<VendorSession["vendor"]>;
  /** Champs éditables de la boutique (la session n'en porte qu'une partie). */
  shop: {
    name: string;
    description: string;
    city: string;
    country: string;
    phone: string;
    contactName: string;
    email: string;
    pickupInfo: string;
  };
  products: VendorProduct[];
  orders: VendorOrder[];
  stats: Awaited<ReturnType<typeof import("@/lib/api").getVendorStats>> | null;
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
  const [open, setOpen] = useState(vendor.open);

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-line bg-surface p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold">{vendor.name}</h2>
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
            <p className="mt-1 text-[11px] text-muted">
              <Link href={labels.publicLink} className="font-mono underline">
                {labels.publicLink}
              </Link>
              {" · "}
              {labels.commission} {(vendor.commissionBps / 100).toFixed(1)} %
            </p>
          </div>

          <label className="flex items-center gap-2 text-[11px]">
            <input
              type="checkbox"
              form="vendor-settings"
              name="open"
              defaultChecked={vendor.open}
              onChange={(event) => setOpen(event.target.checked)}
            />
            {open ? labels.fermer : labels.rouvrir}
          </label>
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
        {!vendor.open && vendor.status === "ACTIVE" && (
          <p className="mt-3 rounded-lg bg-slate-100 px-3 py-2 text-[11px] text-slate-700">
            {labels.fermeeTexte}
          </p>
        )}

        <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            {
              label: labels.articles,
              value: stats?.published ?? 0,
              hint:
                (stats?.outOfStock ?? 0) > 0
                  ? `${stats?.outOfStock} en rupture`
                  : `${stats?.products ?? products.length} au catalogue`,
            },
            {
              label: labels.commandes,
              value: stats?.orders ?? orders.length,
              hint: "depuis l'ouverture",
            },
            {
              label: labels.aPreparer,
              value: stats?.pending ?? 0,
              hint:
                (stats?.pending ?? 0) > 0
                  ? "à traiter aujourd'hui"
                  : "rien en attente",
            },
            {
              label: labels.ventes,
              value: money(stats?.salesCents ?? 0, stats?.currency ?? vendor.currency),
              hint: `commission ${(vendor.commissionBps / 100).toFixed(1)} %`,
            },
          ].map((item) => (
            <div
              key={item.label}
              className={`rounded-lg p-2 ${
                item.label === labels.aPreparer && (stats?.pending ?? 0) > 0
                  ? "bg-amber-50 ring-1 ring-amber-200"
                  : "bg-slate-50"
              }`}
            >
              <dt className="text-[10px] text-muted">{item.label}</dt>
              <dd className="text-sm font-semibold">{item.value}</dd>
              <dd className="text-[10px] text-muted">{item.hint}</dd>
            </div>
          ))}
        </dl>

        {/* Ce qu'il y a à faire, dit explicitement : un fournisseur qui ouvre
            son espace doit voir en trois secondes s'il a du travail. */}
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-line bg-background px-3 py-2 text-[11px]">
          {vendor.status === "PENDING" ? (
            <span className="text-amber-800">
              Votre boutique attend la validation de l&apos;équipe — vous pouvez
              déjà préparer votre catalogue.
            </span>
          ) : (stats?.pending ?? 0) > 0 ? (
            <>
              <span className="font-medium text-amber-800">
                {stats?.pending} commande{stats?.pending === 1 ? "" : "s"} à
                préparer
              </span>
              <a href="#commandes" className="font-medium text-brand hover:underline">
                Voir les commandes →
              </a>
            </>
          ) : (
            <span className="text-muted">Aucune commande en attente.</span>
          )}
          <span className="ml-auto flex gap-2">
            <a
              href="#articles"
              className="rounded-lg border border-line bg-surface px-2 py-1 font-medium hover:border-brand/40"
            >
              + Article
            </a>
            <Link
              href={labels.publicLink}
              className="rounded-lg border border-line bg-surface px-2 py-1 font-medium hover:border-brand/40"
            >
              Voir ma vitrine
            </Link>
          </span>
        </div>
      </div>

      <section id="articles" className="space-y-3">
        <h3 className="text-sm font-semibold">{labels.articles}</h3>
        {products.length === 0 ? (
            <p className="rounded-xl border border-dashed border-line bg-surface px-4 py-6 text-center text-[11px] text-muted">
            {labels.emptyCatalog}
          </p>
        ) : (
          <ul className="space-y-2">
            {products.map((product) => (
              <ProductRow key={product.id} product={product} currency={vendor.currency} />
            ))}
          </ul>
        )}
        <NewProduct currency={vendor.currency} />
      </section>

      <section id="commandes" className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-sm font-semibold">{labels.commandes}</h3>
          <p className="text-[11px] text-muted">{labels.sansCoordonnees}</p>
        </div>
        {orders.length === 0 ? (
          <p className="rounded-xl border border-dashed border-line bg-surface px-4 py-6 text-center text-[11px] text-muted">
            {labels.aucuneCommande}
          </p>
        ) : (
          <ul className="space-y-2">
            {orders.map((order) => (
              <OrderRow key={order.id} order={order} labels={labels} />
            ))}
          </ul>
        )}
      </section>

      <details className="rounded-xl border border-line bg-surface">
        <summary className="cursor-pointer px-4 py-3 text-sm font-semibold">{labels.reglages}</summary>
        <form id="vendor-settings" action={save} className="grid gap-2 border-t border-line p-4 sm:grid-cols-2">
          <label className="block sm:col-span-2">
            <span className={label}>{text("fournisseur/nom-boutique")}</span>
            <input name="name" defaultValue={shop.name} maxLength={80} className={input} />
          </label>
          <label className="block sm:col-span-2">
            <span className={label}>{text("fournisseur/description-champ")}</span>
            <textarea name="description" rows={2} maxLength={400} defaultValue={shop.description} className={input} />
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
            <input name="contactName" maxLength={120} defaultValue={shop.contactName} className={input} />
          </label>
          <label className="block sm:col-span-2">
            <span className={label}>{text("fournisseur/email")}</span>
            <input name="email" type="email" maxLength={160} defaultValue={shop.email} className={input} />
          </label>
          <label className="block sm:col-span-2">
            <span className={label}>{labels.retrait}</span>
            <input name="pickupInfo" maxLength={400} defaultValue={shop.pickupInfo} className={input} />
          </label>
          <div className="flex items-end">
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
      </details>
    </div>
  );
}
