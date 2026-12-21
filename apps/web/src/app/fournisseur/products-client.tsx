"use client";

import { CARGO_LABELS } from "@mb/shared";
import { useActionState, useMemo, useState } from "react";
import type { CategoryFee, VendorProduct } from "@/lib/api";
import { EMPTY_ACTION_STATE } from "@/lib/action-state";
import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import {
  adjustVendorStock,
  deleteVendorProduct,
  saveVendorProduct,
} from "./actions";
import { money } from "./format";
import { ShopPhotoField } from "./shop-photo-field";
import { CargoSelect, PageHeader, button, ghost, input } from "./ui";

/**
 * Images enregistrées d'un article, la couverture en tête.
 *
 * `imageUrl` reste la source de la vignette publique ; `images` en est la
 * liste complète. Les deux peuvent diverger sur d'anciens articles (photo
 * ajoutée à la main), d'où le dédoublonnage.
 */
function photosOf(product?: VendorProduct): string[] {
  const list = [product?.imageUrl ?? "", ...(product?.images ?? [])].filter(
    (url, index, all) => Boolean(url) && all.indexOf(url) === index,
  );
  return list as string[];
}

/** Champs d'un article, partagés par la création et l'édition. */
function ProductFields({ product }: { product?: VendorProduct }) {
  const text = useAdminText();
  return (
    <>
      <ShopPhotoField initial={photosOf(product)} />
      <label className="block sm:col-span-2">
        <span className="text-[11px] font-medium text-muted">{text("fournisseur/nom-article")}</span>
        <input name="name" defaultValue={product?.name} required maxLength={120} className={input} />
      </label>
      <label className="block">
        <span className="text-[11px] font-medium text-muted">{text("fournisseur/prix")}</span>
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
        <span className="text-[11px] font-medium text-muted">{text("fournisseur/stock")}</span>
        <input
          name="stock"
          defaultValue={product?.stock === null || product?.stock === undefined ? "" : String(product.stock)}
          inputMode="numeric"
          placeholder="Laisser vide : stock non suivi"
          className={input}
        />
      </label>
      <label className="block">
        <span className="text-[11px] font-medium text-muted">{text("fournisseur/rayon")}</span>
        <input name="category" defaultValue={product?.category ?? ""} maxLength={60} className={input} />
      </label>
      <CargoSelect value={product?.cargoCategory} />
      <label className="block sm:col-span-2">
        <span className="text-[11px] font-medium text-muted">
          {text("fournisseur/description-champ")}
        </span>
        <textarea
          name="description"
          rows={3}
          maxLength={2000}
          defaultValue={product?.description ?? ""}
          className={input}
        />
      </label>
    </>
  );
}

/** Pastille de stock : rupture, presque épuisé, ou normal. */
function StockBadge({ stock }: { stock: number | null }) {
  if (stock === null || stock === undefined) {
    return (
      <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[10px] font-medium text-muted">
        stock libre
      </span>
    );
  }
  if (stock <= 0) {
    return (
      <span className="rounded-full bg-rose-500/20 px-2 py-0.5 text-[10px] font-semibold text-rose-300">
        en rupture
      </span>
    );
  }
  if (stock <= 5) {
    return (
      <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
        plus que {stock}
      </span>
    );
  }
  return (
    <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
      {stock} en stock
    </span>
  );
}

/**
 * Compteur de stock : deux boutons qui enregistrent tout de suite.
 *
 * Le vendeur qui reçoit une caisse de 12 boîtes ne devrait pas rouvrir la fiche
 * complète pour compter. Les boutons envoient la valeur calculée ; le serveur
 * ne touche qu'au stock (`adjustVendorStock`).
 */
function StockStepper({ product }: { product: VendorProduct }) {
  const [state, save, saving] = useActionState(adjustVendorStock, EMPTY_ACTION_STATE);
  if (product.stock === null || product.stock === undefined) return null;

  const step = (delta: number) => {
    const next = Math.max(0, product.stock! + delta);
    return (
      <form action={save} className="inline">
        <input type="hidden" name="id" value={product.id} />
        <input type="hidden" name="stock" value={next} />
        <button
          type="submit"
          disabled={saving}
          aria-label={delta > 0 ? "Ajouter un exemplaire" : "Retirer un exemplaire"}
          className="flex h-7 w-7 items-center justify-center rounded-md border border-line bg-surface text-[13px] font-semibold text-muted hover:border-brand/50 disabled:opacity-50"
        >
          {delta > 0 ? "+" : "−"}
        </button>
      </form>
    );
  };

  return (
    <div className="flex items-center gap-1.5">
      {step(-1)}
      <span className="min-w-8 text-center text-[12px] font-semibold text-foreground">
        {product.stock}
      </span>
      {step(1)}
      {state.error && <span className="text-[10px] text-rose-300">{state.error}</span>}
      {state.ok && <span className="text-[10px] text-emerald-300">{state.ok}</span>}
    </div>
  );
}

/** Un article : carte avec photo, prix, stock et actions. */
function ProductCard({
  product,
  currency,
  readOnly = false,
  publicHref,
}: {
  product: VendorProduct;
  currency: string;
  readOnly?: boolean;
  /** Vitrine publique de la boutique, pour le lien « Voir ». */
  publicHref: string;
}) {
  const text = useAdminText();
  const [editing, setEditing] = useState(false);
  const [publishState, publish, publishing] = useActionState(saveVendorProduct, EMPTY_ACTION_STATE);
  const [state, save, saving] = useActionState(saveVendorProduct, EMPTY_ACTION_STATE);
  const [removeState, remove, removing] = useActionState(deleteVendorProduct, EMPTY_ACTION_STATE);
  const [confirm, setConfirm] = useState(false);

  const photos = photosOf(product);
  const cover = photos[0];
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
    <li className="flex flex-col overflow-hidden rounded-xl border border-line bg-surface">
      <div className="relative">
        {cover ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={cover}
            alt=""
            loading="lazy"
            className="aspect-[4/3] w-full bg-surface-2 object-cover"
          />
        ) : (
          <div className="flex aspect-[4/3] w-full items-center justify-center bg-surface-2 text-2xl text-slate-300">
            ▦
          </div>
        )}
        {photos.length > 1 && (
          <span className="absolute right-1.5 top-1.5 rounded-full bg-black/60 px-1.5 py-0.5 text-[10px] font-medium text-white">
            {photos.length} photos
          </span>
        )}
        <span
          className={`absolute left-1.5 top-1.5 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
            product.published ? "bg-emerald-600 text-white" : "bg-surface/90 text-muted"
          }`}
        >
          {product.published ? text("fournisseur/publie") : text("fournisseur/brouillon")}
        </span>
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-1.5 p-2.5">
        <div className="min-w-0">
          <p className="truncate text-[13px] font-semibold text-foreground">{product.name}</p>
          <p className="truncate text-[10px] text-muted">
            {product.category || "sans rayon"}
            {product.cargoCategory ? ` · ${CARGO_LABELS[product.cargoCategory]}` : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-[13px] font-bold text-foreground">
            {money(product.priceCents, product.currency || currency)}
          </span>
          <StockBadge stock={product.stock ?? null} />
        </div>

        {readOnly ? null : <StockStepper product={product} />}

        <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-1">
          {readOnly && (
            <a
              href={publicHref}
              target="_blank"
              rel="noreferrer"
              className="text-[11px] font-medium text-brand hover:underline"
            >
              Voir en vitrine ↗
            </a>
          )}
          <button type="button" onClick={() => setEditing((v) => !v)} className={ghost}>
            {editing ? "Fermer" : text("fournisseur/modifier")}
          </button>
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
          <a
            href={publicHref}
            target="_blank"
            rel="noreferrer"
            className="ml-auto text-[11px] font-medium text-brand hover:underline"
          >
            Voir ↗
          </a>
        </div>

        {publishState.error && <p className="text-[11px] text-rose-300">{publishState.error}</p>}
      </div>

      {editing && (
        <form action={save} className="grid gap-2 border-t border-line bg-surface-2 p-2.5 sm:grid-cols-2">
          <input type="hidden" name="id" value={product.id} />
          <input type="hidden" name="currency" value={product.currency || currency} />
          <ProductFields product={product} />
          <label className="flex items-center gap-2 text-[11px] sm:col-span-2">
            <input type="checkbox" name="published" defaultChecked={product.published} />
            {text("fournisseur/publie-f")}
          </label>
          <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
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
                className="rounded-lg border border-rose-500/30 px-2.5 py-1.5 text-[11px] font-medium text-rose-300 hover:bg-rose-500/15"
              >
                {text("fournisseur/supprimer")}
              </button>
            )}
          </div>
          {state.error && <p className="text-[11px] text-rose-300 sm:col-span-2">{state.error}</p>}
          {removeState.error && (
            <p className="text-[11px] text-rose-300 sm:col-span-2">{removeState.error}</p>
          )}
        </form>
      )}
    </li>
  );
}

function NewProductForm({ currency, onDone }: { currency: string; onDone: () => void }) {
  const text = useAdminText();
  const [state, save, saving] = useActionState(saveVendorProduct, EMPTY_ACTION_STATE);
  return (
    <form
      action={save}
      className="grid gap-2 rounded-xl border border-line bg-surface p-3 sm:grid-cols-2"
    >
      <input type="hidden" name="currency" value={currency} />
      <ProductFields />
      <label className="flex items-center gap-2 text-[11px] sm:col-span-2">
        <input type="checkbox" name="published" defaultChecked />
        {text("fournisseur/publier-tout-de-suite")}
      </label>
      <div className="flex flex-wrap items-end gap-2 sm:col-span-2">
        <button type="submit" disabled={saving} className={button}>
          {text("fournisseur/ajouter-article")}
        </button>
        <button type="button" onClick={onDone} className={ghost}>
          Fermer
        </button>
      </div>
      {state.error && <p className="text-[11px] text-rose-300 sm:col-span-2">{state.error}</p>}
      {state.ok && (
        <p className="text-[11px] text-emerald-300 sm:col-span-2">
          {state.ok} Ajoutez une photo à vos prochains articles pour les rendre plus vendeurs.
        </p>
      )}
    </form>
  );
}

/**
 * Catalogue du vendeur.
 *
 * Une grille de cartes plutôt qu'une liste de lignes : c'est la photo qui
 * vend un article, et un vendeur doit pouvoir juger d'un coup d'œil ce que le
 * client verra. Sur téléphone, deux colonnes compactes ; sur ordinateur,
 * quatre. Les filtres permettent de retrouver un brouillon ou une rupture sans
 * parcourir cent cartes.
 */
export function ProductsClient({
  products,
  currency,
  rates,
  readOnly = false,
  publicHref = "/boutique",
}: {
  products: VendorProduct[];
  currency: string;
  rates: Record<string, CategoryFee>;
  /** Lecture seule : le compte n'a pas le droit « articles ». */
  readOnly?: boolean;
  publicHref?: string;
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
  const withoutPhoto = products.filter((product) => photosOf(product).length === 0).length;

  return (
    <div className="space-y-3">
      <PageHeader
        title={text("fournisseur/onglet-articles")}
        description="Vos articles visibles en vitrine. Un article dépublié reste dans votre catalogue."
        action={
          readOnly ? undefined : (
            <button
              type="button"
              onClick={() => setAdding((value) => !value)}
              className="rounded-lg bg-brand px-3 py-2 text-[11px] font-semibold text-white hover:bg-brand-dark"
            >
              + {text("fournisseur/nouveau-produit")}
            </button>
          )
        }
      />

      {adding && !readOnly && (
        <NewProductForm currency={currency} onDone={() => setAdding(false)} />
      )}

      {withoutPhoto > 0 && (
        <p className="rounded-lg border border-amber-500/30 bg-amber-500/15 px-3 py-2 text-[11px] text-amber-200">
          {withoutPhoto === 1
            ? "1 article n’a pas de photo : il apparaîtra comme une case vide dans la vitrine."
            : `${withoutPhoto} articles n’ont pas de photo : modifiez-les pour les rendre visibles.`}
        </p>
      )}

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
                : "border-line bg-surface text-muted hover:border-brand/40"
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
        <p className="rounded-xl border border-dashed border-line bg-surface px-4 py-10 text-center text-[11px] text-muted">
          {text("fournisseur/aucun-article")}
        </p>
      ) : (
        <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
          {visible.map((product) => (
            <ProductCard
              key={product.id}
              product={product}
              currency={currency}
              readOnly={readOnly}
              publicHref={publicHref}
            />
          ))}
        </ul>
      )}

      <section className="rounded-xl border border-line bg-surface p-3">
        <h2 className="text-[12px] font-semibold text-foreground">{text("fournisseur/tarifs-titre")}</h2>
        <p className="mt-0.5 text-[10px] text-muted">{text("fournisseur/tarifs-texte")}</p>
        <ul className="mt-2 grid gap-1.5 text-[11px] sm:grid-cols-2">
          {active.map(([code, fee]) => (
            <li key={code} className="flex items-center justify-between gap-3 rounded-lg bg-surface-2 px-2.5 py-1.5">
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
