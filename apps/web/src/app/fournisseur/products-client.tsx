"use client";

import { CARGO_LABELS } from "@mb/shared";
import { useActionState, useMemo, useState } from "react";
import type { CategoryFee, VendorProduct } from "@/lib/api";
import { EMPTY_ACTION_STATE } from "@/lib/action-state";
import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import { deleteVendorProduct, saveVendorProduct } from "./actions";
import { money } from "./format";
import { CargoSelect, PageHeader, button, ghost, input } from "./ui";

/** Champs d'un article, partagés par la création et l'édition. */
function ProductFields({ product }: { product?: VendorProduct }) {
  const text = useAdminText();
  return (
    <>
      <label className="block sm:col-span-2">
        <span className="text-[11px] font-medium text-slate-600">{text("fournisseur/nom-article")}</span>
        <input name="name" defaultValue={product?.name} required maxLength={120} className={input} />
      </label>
      <label className="block">
        <span className="text-[11px] font-medium text-slate-600">{text("fournisseur/prix")}</span>
        <input
          name="price"
          defaultValue={product ? (product.priceCents / 100).toFixed(2) : ""}
          required
          inputMode="decimal"
          placeholder="12,50"
          className={input}
        />
      </label>
      <label className="block">
        <span className="text-[11px] font-medium text-slate-600">{text("fournisseur/stock")}</span>
        <input
          name="stock"
          defaultValue={product?.stock === null || product?.stock === undefined ? "" : String(product.stock)}
          inputMode="numeric"
          className={input}
        />
      </label>
      <label className="block">
        <span className="text-[11px] font-medium text-slate-600">{text("fournisseur/rayon")}</span>
        <input name="category" defaultValue={product?.category ?? ""} maxLength={60} className={input} />
      </label>
      <CargoSelect value={product?.cargoCategory} />
      <label className="block sm:col-span-2">
        <span className="text-[11px] font-medium text-slate-600">
          {text("fournisseur/description-champ")}
        </span>
        <textarea
          name="description"
          rows={2}
          maxLength={2000}
          defaultValue={product?.description ?? ""}
          className={input}
        />
      </label>
      <label className="block sm:col-span-2">
        <span className="text-[11px] font-medium text-slate-600">
          {text("fournisseur/photo-adresse")}
        </span>
        <input name="imageUrl" defaultValue={product?.imageUrl ?? ""} maxLength={500} className={input} />
      </label>
    </>
  );
}

/** Un article de la liste, avec son panneau d'édition. */
function ProductRow({ product, currency }: { product: VendorProduct; currency: string }) {
  const text = useAdminText();
  const [open, setOpen] = useState(false);
  const [publishState, publish, publishing] = useActionState(saveVendorProduct, EMPTY_ACTION_STATE);
  const [state, save, saving] = useActionState(saveVendorProduct, EMPTY_ACTION_STATE);
  const [removeState, remove, removing] = useActionState(deleteVendorProduct, EMPTY_ACTION_STATE);
  const [confirm, setConfirm] = useState(false);

  const payload = {
    id: product.id,
    name: product.name,
    priceCents: product.priceCents,
    description: product.description ?? undefined,
    category: product.category ?? undefined,
    cargoCategory: product.cargoCategory ?? undefined,
    imageUrl: product.imageUrl ?? undefined,
    stock: product.stock,
    currency: product.currency || currency,
  };

  return (
    <>
      <li className="border-b border-line px-3 py-2.5 last:border-b-0">
        <div className="flex items-start gap-3">
          {product.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={product.imageUrl}
              alt=""
              className="h-10 w-10 shrink-0 rounded-lg object-cover"
              loading="lazy"
            />
          ) : (
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-400">
              ▦
            </span>
          )}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <p className="min-w-0 truncate text-[12px] font-medium text-slate-900">
                {product.name}
              </p>
              <span
                className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                  product.published
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-slate-100 text-slate-600"
                }`}
              >
                {product.published ? text("fournisseur/publie") : text("fournisseur/brouillon")}
              </span>
            </div>
            <p className="truncate text-[11px] text-muted">
              {money(product.priceCents, product.currency || currency)}
              {product.category ? ` · ${product.category}` : ""}
              {product.cargoCategory ? ` · ${CARGO_LABELS[product.cargoCategory]}` : ""}
              {product.stock === null ? "" : ` · ${product.stock} en stock`}
            </p>
          </div>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-2">
          {/* Publier / dépublier sans ouvrir le formulaire complet. */}
          <form action={publish}>
            {Object.entries(payload).map(([key, value]) =>
              value === undefined || value === null ? null : (
                <input key={key} type="hidden" name={key} value={String(value)} />
              ),
            )}
            <input type="hidden" name="published" value={product.published ? "" : "on"} />
            <button type="submit" disabled={publishing} className={ghost}>
              {product.published ? "Dépublier" : "Publier"}
            </button>
          </form>
          <button type="button" onClick={() => setOpen((value) => !value)} className={ghost}>
            {text("fournisseur/modifier")}
          </button>
          {publishState.error && (
            <p className="w-full text-[11px] text-rose-700">{publishState.error}</p>
          )}
        </div>
      </li>

      {open && (
        <li className="border-b border-line bg-slate-50 px-3 py-3 last:border-b-0">
          <form action={save} className="grid gap-2 sm:grid-cols-2">
            <input type="hidden" name="id" value={product.id} />
            <input type="hidden" name="currency" value={product.currency || currency} />
            <ProductFields product={product} />
            <label className="flex items-center gap-2 text-[11px]">
              <input type="checkbox" name="published" defaultChecked={product.published} />
              {text("fournisseur/publie-f")}
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <button type="submit" disabled={saving} className={button}>
                {text("fournisseur/enregistrer")}
              </button>
              {confirm ? (
                <span className="flex items-center gap-1.5">
                  <button
                    type="submit"
                    formAction={remove}
                    disabled={removing}
                    className="rounded-lg bg-rose-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                  >
                    Confirmer la suppression
                  </button>
                  <button type="button" onClick={() => setConfirm(false)} className={ghost}>
                    Annuler
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirm(true)}
                  className="rounded-lg border border-rose-200 px-2.5 py-1.5 text-[11px] font-medium text-rose-700 hover:bg-rose-50"
                >
                  {text("fournisseur/supprimer")}
                </button>
              )}
            </div>
            {state.error && <p className="sm:col-span-2 text-[11px] text-rose-700">{state.error}</p>}
            {removeState.error && (
              <p className="sm:col-span-2 text-[11px] text-rose-700">{removeState.error}</p>
            )}
          </form>
        </li>
      )}
    </>
  );
}

function NewProductForm({ currency }: { currency: string }) {
  const text = useAdminText();
  const [state, save, saving] = useActionState(saveVendorProduct, EMPTY_ACTION_STATE);
  return (
    <form action={save} className="grid gap-2 rounded-xl border border-line bg-white p-3 sm:grid-cols-2">
      <input type="hidden" name="currency" value={currency} />
      <ProductFields />
      <label className="flex items-center gap-2 text-[11px] sm:col-span-2">
        <input type="checkbox" name="published" defaultChecked />
        {text("fournisseur/publier-tout-de-suite")}
      </label>
      <div className="flex items-end sm:col-span-2">
        <button type="submit" disabled={saving} className={button}>
          {text("fournisseur/ajouter-article")}
        </button>
      </div>
      {state.error && <p className="sm:col-span-2 text-[11px] text-rose-700">{state.error}</p>}
      {state.ok && <p className="sm:col-span-2 text-[11px] text-emerald-800">{state.ok}</p>}
    </form>
  );
}

/**
 * Catalogue du vendeur.
 *
 * Une liste, un bouton d'ajout en haut : la forme que tout le monde connaît
 * dans un back-office. Les filtres permettent de retrouver un brouillon ou une
 * rupture sans parcourir une centaine de lignes.
 */
export function ProductsClient({
  products,
  currency,
  rates,
}: {
  products: VendorProduct[];
  currency: string;
  rates: Record<string, CategoryFee>;
}) {
  const text = useAdminText();
  const [view, setView] = useState<"all" | "published" | "draft" | "out">("all");
  const [search, setSearch] = useState("");
  const [adding, setAdding] = useState(false);

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return products.filter((product) => {
      if (view === "published" && !product.published) return false;
      if (view === "draft" && product.published) return false;
      if (view === "out" && !(product.published && product.stock !== null && product.stock <= 0)) {
        return false;
      }
      if (!term) return true;
      return `${product.name} ${product.category ?? ""}`.toLowerCase().includes(term);
    });
  }, [products, view, search]);

  const active = Object.entries(rates).filter(([, fee]) => fee.active);

  return (
    <div className="space-y-3">
      <PageHeader
        title={text("fournisseur/onglet-articles")}
        description="Vos articles visibles en vitrine. Un article dépublié reste dans votre catalogue."
        action={
          <button
            type="button"
            onClick={() => setAdding((value) => !value)}
            className="rounded-lg bg-brand px-3 py-2 text-[11px] font-semibold text-white hover:bg-brand-dark"
          >
            + {text("fournisseur/nouveau-produit")}
          </button>
        }
      />

      {adding && <NewProductForm currency={currency} />}

      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            ["all", `Tous (${products.length})`],
            ["published", `Publiés (${products.filter((p) => p.published).length})`],
            ["draft", `Brouillons (${products.filter((p) => !p.published).length})`],
            [
              "out",
              `Rupture (${
                products.filter((p) => p.published && p.stock !== null && p.stock <= 0).length
              })`,
            ],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setView(id)}
            className={`rounded-full border px-3 py-1.5 text-[11px] font-medium ${
              view === id
                ? "border-brand bg-brand text-white"
                : "border-line bg-white text-slate-600 hover:border-brand/40"
            }`}
          >
            {label}
          </button>
        ))}
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder={text("fournisseur/recherche")}
          className={`${input} mt-0 ml-auto w-full max-w-[220px]`}
        />
      </div>

      {visible.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line bg-white px-4 py-10 text-center text-[11px] text-muted">
          {text("fournisseur/aucun-article")}
        </p>
      ) : (
        <ul className="rounded-xl border border-line bg-white">
          {visible.map((product) => (
            <ProductRow key={product.id} product={product} currency={currency} />
          ))}
        </ul>
      )}

      <section className="rounded-xl border border-line bg-white p-3">
        <h2 className="text-[12px] font-semibold text-slate-900">{text("fournisseur/tarifs-titre")}</h2>
        <p className="mt-0.5 text-[10px] text-muted">{text("fournisseur/tarifs-texte")}</p>
        <ul className="mt-2 grid gap-1.5 text-[11px] sm:grid-cols-2">
          {active.map(([code, fee]) => (
            <li key={code} className="flex items-center justify-between gap-3 rounded-lg bg-slate-50 px-2.5 py-1.5">
              <span className="truncate text-muted">{CARGO_LABELS[code as keyof typeof CARGO_LABELS]}</span>
              <span className="shrink-0 font-semibold">
                +{fee.percent} %
                {fee.perKgCents ? ` · ${money(fee.perKgCents, currency)}/kg` : ""}
              </span>
            </li>
          ))}
        </ul>
        <a href="/tarifs" className="mt-2 inline-block text-[11px] font-medium text-brand hover:underline">
          Voir la grille publique →
        </a>
      </section>
    </div>
  );
}
