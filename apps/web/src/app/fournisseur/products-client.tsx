"use client";

import { PrintLink } from "@/components/print-link";
import type { VendorProduct, CategoryFee } from "@/lib/api";
import type { CargoCategory } from "@mb/shared";
import { startTransition, useActionState, useMemo, useState } from "react";
import { EMPTY_ACTION_STATE } from "@/lib/action-state";
import { useLocale } from "@/lib/i18n/client";
import type { ScreenKey } from "@/lib/i18n/screens";
import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import { cargoText, productPhotos } from "@/lib/shop-format";
import {
  adjustVendorStock,
  deleteVendorProduct,
  saveVendorProduct,
  toggleVendorProduct,
} from "./actions";
import { money } from "./format";
import { Icon } from "./icons";
import { ShopPhotoField } from "./shop-photo-field";
import { CargoSelect, FilterTabs, Notice, PageHeader } from "./ui";
import { button, card, cardTitle, fieldLabel, ghost, input } from "./styles";

/** Centimes → valeur de champ : « 4500 », ou « 12,50 » s'il y a des centimes. */
function priceField(cents?: number | null): string {
  if (typeof cents !== "number") return "";
  return cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2).replace(".", ",");
}

/** Champs d'un article, partagés par la création et l'édition. */
function ProductFields({
  product,
  currency,
  sections,
}: {
  product?: VendorProduct;
  currency: string;
  /** Rayons déjà utilisés : proposés à la saisie, pour ne pas créer de doublon. */
  sections: string[];
}) {
  const text = useAdminText();
  const more = Boolean(
    product && (product.compareAtCents || product.sku || product.weightGrams || product.tags),
  );
  return (
    <>
      <ShopPhotoField initial={product ? productPhotos(product) : []} />
      <label className="block sm:col-span-2">
        <span className={fieldLabel}>{text("fournisseur/nom-article")}</span>
        <input
          name="name"
          defaultValue={product?.name}
          required
          minLength={2}
          maxLength={120}
          className={input}
        />
      </label>
      <label className="block">
        <span className={fieldLabel}>
          {text("fournisseur/prix")} ({currency})
        </span>
        <input
          name="price"
          defaultValue={priceField(product?.priceCents)}
          required
          inputMode="decimal"
          className={input}
        />
      </label>
      <label className="block">
        <span className={fieldLabel}>{text("vendeur/champ-stock")}</span>
        <input
          name="stock"
          defaultValue={product?.stock ?? ""}
          inputMode="numeric"
          className={input}
        />
        <span className="mt-1 block text-[13px] text-muted">
          {text("vendeur/champ-stock-aide")}
        </span>
      </label>
      <label className="block">
        <span className={fieldLabel}>{text("fournisseur/rayon")}</span>
        <input
          name="category"
          list="rayons"
          defaultValue={product?.category ?? ""}
          maxLength={60}
          className={input}
        />
        <datalist id="rayons">
          {sections.map((section) => (
            <option key={section} value={section} />
          ))}
        </datalist>
      </label>
      <CargoSelect value={product?.cargoCategory} />
      <label className="block sm:col-span-2">
        <span className={fieldLabel}>{text("fournisseur/description-champ")}</span>
        <textarea
          name="description"
          rows={4}
          maxLength={2000}
          defaultValue={product?.description ?? ""}
          className={input}
        />
      </label>

      <details open={more} className="sm:col-span-2">
        <summary className="min-h-11 cursor-pointer py-2.5 text-sm font-medium underline-offset-4 hover:underline">
          {text("vendeur/plus-options")}
        </summary>
        <div className="grid gap-4 pt-2 sm:grid-cols-2">
          <label className="block">
            <span className={fieldLabel}>
              {text("vendeur/champ-barre")} ({currency})
            </span>
            <input
              name="compareAt"
              defaultValue={priceField(product?.compareAtCents)}
              inputMode="decimal"
              className={input}
            />
            <span className="mt-1 block text-[13px] text-muted">
              {text("vendeur/champ-barre-aide")}
            </span>
          </label>
          <label className="block">
            <span className={fieldLabel}>{text("vendeur/champ-poids")}</span>
            <input
              name="weightGrams"
              defaultValue={product?.weightGrams ?? ""}
              inputMode="numeric"
              className={input}
            />
          </label>
          <label className="block">
            <span className={fieldLabel}>{text("vendeur/champ-sku")}</span>
            <input name="sku" defaultValue={product?.sku ?? ""} maxLength={60} className={input} />
          </label>
          <label className="block">
            <span className={fieldLabel}>{text("vendeur/champ-tags")}</span>
            <input
              name="tags"
              defaultValue={product?.tags ?? ""}
              maxLength={200}
              className={input}
            />
            <span className="mt-1 block text-[13px] text-muted">
              {text("vendeur/champ-tags-aide")}
            </span>
          </label>
        </div>
      </details>
    </>
  );
}

/** Création ou modification d'un article. */
function ProductForm({
  product,
  currency,
  sections,
  onDone,
}: {
  product?: VendorProduct;
  currency: string;
  sections: string[];
  onDone: () => void;
}) {
  const text = useAdminText();
  const [state, save, saving] = useActionState(saveVendorProduct, EMPTY_ACTION_STATE);
  const [removeState, remove, removing] = useActionState(deleteVendorProduct, EMPTY_ACTION_STATE);
  const [confirm, setConfirm] = useState(false);
  const error = state.error ?? removeState.error;

  return (
    <form
      // Clé sur le résultat : après un ajout réussi, le formulaire repart à neuf.
      key={product ? product.id : (state.ok ?? "new")}
      onSubmit={(event) => {
        // `onSubmit` : une action vide le formulaire, même quand elle est refusée.
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => save(data));
      }}
      className="grid gap-4 sm:grid-cols-2"
    >
      {product && <input type="hidden" name="id" value={product.id} />}
      <input type="hidden" name="currency" value={product?.currency || currency} />
      <ProductFields
        product={product}
        currency={product?.currency || currency}
        sections={sections}
      />
      <label className="flex min-h-11 items-center gap-3 text-[15px] sm:col-span-2">
        <input
          type="checkbox"
          name="published"
          defaultChecked={product ? product.published : true}
          className="size-5 accent-[var(--brand)]"
        />
        {text("vendeur/visible")}
      </label>
      {error && (
        <p role="alert" className="rounded-lg bg-rose-500/12 px-4 py-3 text-sm text-danger sm:col-span-2">
          {error}
        </p>
      )}
      {state.ok && !error && (
        <div className="sm:col-span-2">
          <Notice tone="ok">{state.ok}</Notice>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2.5 sm:col-span-2">
        <button type="submit" disabled={saving} className={button}>
          {saving
            ? text("vendeur/enregistrement")
            : product
              ? text("fournisseur/enregistrer")
              : text("fournisseur/ajouter-article")}
        </button>
        <button type="button" onClick={onDone} className={ghost}>
          {text("vendeur/fermer")}
        </button>
        {product && (
          <span className="ml-auto flex flex-wrap gap-2.5">
            {confirm && (
              <button type="button" onClick={() => setConfirm(false)} className={ghost}>
                {text("fournisseur/annuler")}
              </button>
            )}
            <button
              type="button"
              disabled={removing}
              onClick={() => {
                if (!confirm) {
                  setConfirm(true);
                  return;
                }
                const data = new FormData();
                data.set("id", product.id);
                startTransition(() => remove(data));
              }}
              className={
                confirm
                  ? "min-h-11 rounded-lg bg-rose-600 px-4 text-sm font-semibold text-white hover:bg-rose-700"
                  : "min-h-11 rounded-lg px-3 text-sm font-medium text-danger underline-offset-4 hover:underline"
              }
            >
              {confirm ? text("vendeur/confirmer-suppr") : text("fournisseur/supprimer")}
            </button>
          </span>
        )}
      </div>
    </form>
  );
}

function StockLabel({ stock }: { stock: number | null }) {
  const text = useAdminText();
  if (stock === null) {
    return <span className="text-muted">{text("vendeur/stock-libre")}</span>;
  }
  if (stock <= 0) return <span className="text-danger">{text("vendeur/f-rupture")}</span>;
  return stock <= 5 ? (
    <span className="text-warn">
      {text("vendeur/stock-reste").replace("{count}", String(stock))}
    </span>
  ) : (
    <span className="text-muted">
      {text("vendeur/stock-ok").replace("{count}", String(stock))}
    </span>
  );
}

/**
 * Compteur de stock : deux boutons qui enregistrent tout de suite, sans rouvrir
 * la fiche pour une caisse reçue. Seul le stock est touché.
 */
function StockStepper({ product }: { product: VendorProduct }) {
  const text = useAdminText();
  const [state, save, saving] = useActionState(adjustVendorStock, EMPTY_ACTION_STATE);
  if (typeof product.stock !== "number") return null;
  const stock = product.stock;

  const step = (delta: number) => (
    <button
      type="submit"
      name="stock"
      value={Math.max(0, stock + delta)}
      disabled={saving || (delta < 0 && stock === 0)}
      aria-label={`${text(delta > 0 ? "vendeur/stock-plus" : "vendeur/stock-moins")} : ${product.name}`}
      className="flex size-11 items-center justify-center text-lg hover:bg-surface-2 disabled:opacity-40"
    >
      {delta > 0 ? "+" : "−"}
    </button>
  );

  return (
    <form action={save} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="id" value={product.id} />
      <div className="flex items-center divide-x divide-line rounded-lg border border-line">
        {step(-1)}
        <span className="min-w-11 px-1 text-center text-[15px] font-semibold tabular-nums">
          {stock}
        </span>
        {step(1)}
      </div>
      {state.error && (
        <span role="alert" className="text-sm text-danger">
          {state.error}
        </span>
      )}
    </form>
  );
}

function ProductRow({
  product,
  currency,
  sections,
  readOnly,
}: {
  product: VendorProduct;
  currency: string;
  sections: string[];
  readOnly: boolean;
}) {
  const text = useAdminText();
  const locale = useLocale();
  const [editing, setEditing] = useState(false);
  const [publishState, publish, publishing] = useActionState(
    toggleVendorProduct,
    EMPTY_ACTION_STATE,
  );
  const photos = productPhotos(product);

  return (
    <li className="p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-4">
        {photos[0] ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={photos[0]}
            alt=""
            loading="lazy"
            className={`size-18 shrink-0 rounded-lg bg-surface-2 object-cover ${product.published ? "" : "opacity-50"}`}
          />
        ) : (
          <span className="flex size-18 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-muted">
            <Icon name="products" />
          </span>
        )}
        <div className="min-w-0 flex-1 basis-48">
          <p className="font-semibold leading-snug">{product.name}</p>
          <p className="mt-0.5 text-sm text-muted">
            {[
              product.category || text("vendeur/sans-rayon"),
              product.cargoCategory && cargoText(product.cargoCategory, locale),
            ]
              .filter(Boolean)
              .join(", ")}
          </p>
          <p className="mt-1 text-sm">
            {!product.published && (
              <span className="mr-2 rounded-md bg-surface-2 px-2 py-0.5 font-medium">
                {text("vendeur/f-brouillons")}
              </span>
            )}
            <StockLabel stock={product.stock ?? null} />
          </p>
        </div>
        <p className="font-semibold tabular-nums">
          {money(product.priceCents, product.currency || currency, locale)}
          {(product.compareAtCents ?? 0) > product.priceCents && (
            <s className="block text-sm font-normal text-muted">
              {money(product.compareAtCents ?? 0, product.currency || currency, locale)}
            </s>
          )}
        </p>
        {!readOnly && <StockStepper product={product} />}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {!readOnly && (
          <>
            <button
              type="button"
              aria-expanded={editing}
              onClick={() => setEditing((value) => !value)}
              className={ghost}
            >
              {editing ? text("vendeur/fermer") : text("fournisseur/modifier")}
            </button>
            <form action={publish}>
              <input type="hidden" name="id" value={product.id} />
              <input type="hidden" name="published" value={String(!product.published)} />
              <button type="submit" disabled={publishing} className={ghost}>
                {text(product.published ? "vendeur/depublier" : "vendeur/publier")}
              </button>
            </form>
          </>
        )}
        {product.published && (
          <a
            href={`/boutique/article/${encodeURIComponent(product.id)}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-11 items-center gap-1.5 px-2 text-sm text-muted underline-offset-4 hover:text-foreground hover:underline"
          >
            {text("vendeur/voir-article")}
            <Icon name="external" className="size-4" />
          </a>
        )}
        {publishState.error && (
          <span role="alert" className="text-sm text-danger">
            {publishState.error}
          </span>
        )}
      </div>

      {editing && !readOnly && (
        <div className="mt-5 border-t border-line pt-5">
          <ProductForm
            product={product}
            currency={currency}
            sections={sections}
            onDone={() => setEditing(false)}
          />
        </div>
      )}
    </li>
  );
}

type View = "all" | "published" | "draft" | "out" | "photo";

const VIEWS: { id: View; label: ScreenKey; test: (product: VendorProduct) => boolean }[] = [
  { id: "all", label: "vendeur/f-tous", test: () => true },
  { id: "published", label: "vendeur/f-publies", test: (item) => item.published },
  { id: "draft", label: "vendeur/f-brouillons", test: (item) => !item.published },
  {
    id: "out",
    label: "vendeur/f-rupture",
    test: (item) => typeof item.stock === "number" && item.stock <= 0,
  },
  { id: "photo", label: "vendeur/f-sans-photo", test: (item) => productPhotos(item).length === 0 },
];

/** Catalogue du vendeur : retrouver, corriger, publier. */
export function ProductsClient({
  products,
  currency,
  rates,
  readOnly = false,
  startAdding = false,
}: {
  products: VendorProduct[];
  currency: string;
  rates: Record<string, CategoryFee>;
  /** Lecture seule : le compte n'a pas le droit « articles ». */
  readOnly?: boolean;
  startAdding?: boolean;
}) {
  const text = useAdminText();
  const locale = useLocale();
  const [view, setView] = useState<View>("all");
  const [search, setSearch] = useState("");
  const [adding, setAdding] = useState(startAdding && !readOnly);

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    const test = VIEWS.find((item) => item.id === view)?.test ?? (() => true);
    return products.filter(
      (product) =>
        test(product) &&
        `${product.name} ${product.category ?? ""} ${product.sku ?? ""}`
          .toLowerCase()
          .includes(term),
    );
  }, [products, view, search]);
  const sections = useMemo(
    () =>
      [...new Set(products.map((item) => item.category?.trim()))]
        .filter((item): item is string => Boolean(item))
        .sort(),
    [products],
  );
  const fees = Object.entries(rates).filter(([, fee]) => fee.active);

  return (
    <div>
      <PageHeader
        title={text("fournisseur/nav-articles")}
        description={text("vendeur/art-texte")}
        action={
          adding ? undefined : (
            <div className="flex flex-wrap gap-2">
              <PrintLink href="/fournisseur/rapport/produits">{text("impression/imprimer")}</PrintLink>
              {!readOnly && (
                <button type="button" onClick={() => setAdding(true)} className={button}>
                  <Icon name="plus" />
                  {text("vendeur/ajouter")}
                </button>
              )}
            </div>
          )
        }
      />
      {readOnly && (
        <div className="mb-5">
          <Notice>{text("vendeur/art-lecture")}</Notice>
        </div>
      )}
      {adding && (
        <section className={`${card} mb-6 p-5`}>
          <h2 className={`${cardTitle} mb-4`}>{text("fournisseur/nouveau-produit")}</h2>
          <ProductForm currency={currency} sections={sections} onDone={() => setAdding(false)} />
        </section>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <FilterTabs
          value={view}
          onChange={setView}
          items={VIEWS.map((item) => ({
            id: item.id,
            label: text(item.label),
            count: products.filter(item.test).length,
          }))}
        />
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder={text("fournisseur/recherche")}
          aria-label={text("fournisseur/recherche")}
          className={`${input} mt-0 sm:max-w-72`}
        />
      </div>

      {visible.length === 0 ? (
        <p className="py-16 text-center text-[15px] text-muted">
          {products.length === 0 ? text("vendeur/etape-article") : text("vendeur/cmd-aucune-art")}
        </p>
      ) : (
        <ul className={`${card} mt-5 divide-y divide-line`}>
          {visible.map((product) => (
            <ProductRow
              key={product.id}
              product={product}
              currency={currency}
              sections={sections}
              readOnly={readOnly}
            />
          ))}
        </ul>
      )}

      {fees.length > 0 && (
        <section className="mt-10">
          <h2 className={cardTitle}>{text("fournisseur/tarifs-titre")}</h2>
          <p className="mt-1 text-sm text-muted">
            {text("fournisseur/tarifs-texte")}{" "}
            <a href="/tarifs" className="text-foreground underline underline-offset-4">
              {text("vendeur/grille")}
            </a>
          </p>
          <ul className="mt-3 grid gap-x-10 text-[15px] sm:grid-cols-2">
            {fees.map(([code, fee]) => (
              <li key={code} className="flex justify-between gap-3 border-b border-line py-2.5">
                {cargoText(code as CargoCategory, locale)}
                <span className="tabular-nums text-muted">
                  +{fee.percent} %
                  {fee.perKgCents ? ` + ${money(fee.perKgCents, currency, locale)}/kg` : ""}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
