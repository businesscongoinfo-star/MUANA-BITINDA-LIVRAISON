"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { Locale } from "@mb/shared";
import { getShopProducts, type PublicVendor, type ShopProduct } from "@/lib/api";
import type { Dictionary } from "@/lib/i18n";
import { IconSearch } from "@/components/icons";
import { articleCount } from "@/lib/shop-format";
import { CartBar, CartLink } from "./cart-bar";
import { ProductGrid } from "./product-grid";
import { QueueNotice } from "./queue-notice";

type ShopText = Dictionary["shop"];
type Sort = "new" | "priceAsc" | "priceDesc" | "name";

/** Minuscules sans accents : « cafe » trouve « Café ». */
function fold(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

/**
 * Catalogue : recherche, rayons, tri, grille.
 *
 * Le catalogue arrive du serveur. S'il n'a pas pu être lu (API endormie), le
 * navigateur refait la demande lui-même et retombe sur le dernier catalogue
 * mémorisé dans l'appareil : la boutique ne s'affiche jamais « vide » alors
 * qu'elle est seulement injoignable.
 */
export function ShopCatalogue({
  locale,
  t,
  products: initial,
  failed = false,
  vendors = [],
  vendorSlug = null,
  initialQuery = "",
}: {
  locale: Locale;
  t: ShopText;
  products: ShopProduct[];
  /** Le serveur n'a pas pu lire le catalogue. */
  failed?: boolean;
  vendors?: PublicVendor[];
  /** Boutique imposée (page d'un vendeur). */
  vendorSlug?: string | null;
  initialQuery?: string;
}) {
  const [fetched, setFetched] = useState<{ products: ShopProduct[]; fromCache: boolean } | null>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "failed">(failed ? "loading" : "idle");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!failed) return;
    let cancelled = false;
    getShopProducts()
      .then((value) => {
        if (cancelled) return;
        setFetched(value);
        setStatus("idle");
      })
      .catch(() => {
        if (!cancelled) setStatus("failed");
      });
    return () => {
      cancelled = true;
    };
  }, [failed, attempt]);

  const everything = fetched?.products ?? initial;
  const products = useMemo(
    () => (vendorSlug ? everything.filter((item) => item.vendorSlug === vendorSlug) : everything),
    [everything, vendorSlug],
  );

  const [query, setQuery] = useState(initialQuery);
  const [category, setCategory] = useState("all");
  const [vendor, setVendor] = useState("all");
  const [sort, setSort] = useState<Sort>("new");
  const [inStockOnly, setInStockOnly] = useState(false);

  const categories = useMemo(() => {
    const tally = new Map<string, number>();
    for (const product of products) {
      if (product.category) tally.set(product.category, (tally.get(product.category) ?? 0) + 1);
    }
    return [...tally].sort(([a], [b]) => a.localeCompare(b));
  }, [products]);

  const visible = useMemo(() => {
    const words = fold(query).split(/\s+/).filter(Boolean);
    const list = products.filter((product) => {
      if (vendor !== "all" && product.vendorSlug !== vendor) return false;
      if (category !== "all" && product.category !== category) return false;
      if (inStockOnly && !product.available) return false;
      if (words.length === 0) return true;
      const haystack = fold(
        [product.name, product.description, product.category, product.vendorName, product.tags]
          .filter(Boolean)
          .join(" "),
      );
      return words.every((word) => haystack.includes(word));
    });
    if (sort === "priceAsc") list.sort((a, b) => a.priceCents - b.priceCents);
    else if (sort === "priceDesc") list.sort((a, b) => b.priceCents - a.priceCents);
    else if (sort === "name") list.sort((a, b) => a.name.localeCompare(b.name));
    // Sans date (API plus ancienne), l'ordre du serveur est conservé.
    else list.sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
    return list;
  }, [products, query, vendor, category, inStockOnly, sort]);

  const filtered = query !== "" || category !== "all" || vendor !== "all" || inStockOnly;
  const reset = () => {
    setQuery("");
    setCategory("all");
    setVendor("all");
    setInStockOnly(false);
  };

  const select =
    "h-11 min-w-0 rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-brand";

  return (
    <section id="catalogue" className="scroll-mt-24" aria-label={t.title}>
      <QueueNotice t={t} />

      <div className="flex gap-2">
        <label className="relative min-w-0 flex-1">
          <span className="sr-only">{t.searchIn}</span>
          <IconSearch className="pointer-events-none absolute left-3.5 top-1/2 size-5 -translate-y-1/2 text-muted" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t.searchIn}
            className="h-11 w-full rounded-lg border border-line bg-surface pl-11 pr-3 text-[15px] outline-none focus:border-brand"
          />
        </label>
        <div className="hidden lg:block">
          <CartLink products={everything} t={t} />
        </div>
      </div>

      {categories.length > 1 && (
        <div
          role="group"
          aria-label={t.sections}
          className="-mx-4 mt-3 flex gap-1 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0"
        >
          {[["all", products.length] as const, ...categories].map(([name, count]) => {
            const active = category === name;
            return (
              <button
                key={name}
                type="button"
                aria-pressed={active}
                onClick={() => setCategory(name)}
                className={`h-10 shrink-0 whitespace-nowrap rounded-lg px-3 text-sm font-medium ${
                  active
                    ? "bg-foreground text-background"
                    : "text-muted hover:bg-surface-2 hover:text-foreground"
                }`}
              >
                {name === "all" ? t.allCategories : name}
                <span className={`ml-1.5 tabular-nums ${active ? "opacity-70" : "opacity-60"}`}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {products.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line pb-4">
          <p className="w-full text-sm text-muted sm:mr-auto sm:w-auto" aria-live="polite">
            {articleCount(visible.length, t)}
            {filtered && (
              <button
                type="button"
                onClick={reset}
                className="ml-3 font-medium text-foreground underline underline-offset-4"
              >
                {t.resetFilters}
              </button>
            )}
          </p>
          <label className="mr-auto flex min-h-11 items-center gap-2 text-sm sm:mr-0">
            <input
              type="checkbox"
              checked={inStockOnly}
              onChange={(event) => setInStockOnly(event.target.checked)}
              className="size-4 accent-[var(--brand)]"
            />
            {t.inStockOnly}
          </label>
          {!vendorSlug && vendors.length > 1 && (
            <select
              value={vendor}
              onChange={(event) => setVendor(event.target.value)}
              aria-label={t.vendorSwitch}
              className={`${select} max-w-44`}
            >
              <option value="all">{t.allVendors}</option>
              {vendors.map((item) => (
                <option key={item.id} value={item.slug}>
                  {item.name}
                </option>
              ))}
            </select>
          )}
          <select
            value={sort}
            onChange={(event) => setSort(event.target.value as Sort)}
            aria-label={t.sortBy}
            className={select}
          >
            <option value="new">{t.sortNew}</option>
            <option value="priceAsc">{t.sortPriceAsc}</option>
            <option value="priceDesc">{t.sortPriceDesc}</option>
            <option value="name">{t.sortName}</option>
          </select>
        </div>
      )}

      {fetched?.fromCache && (
        <p className="mt-4 rounded-lg bg-amber-500/12 px-4 py-3 text-sm text-warn">{t.cached}</p>
      )}

      {products.length === 0 ? (
        <div className="mt-6 rounded-xl border border-dashed border-line px-6 py-14 text-center" aria-live="polite">
          {status === "loading" ? (
            <p className="text-sm text-muted">{t.loading}</p>
          ) : status === "failed" ? (
            <>
              <p className="text-lg font-semibold">{t.loadFailed}</p>
              <p className="mx-auto mt-1 max-w-md text-sm text-muted">{t.loadFailedHint}</p>
              <button
                type="button"
                onClick={() => {
                  setStatus("loading");
                  setAttempt((value) => value + 1);
                }}
                className="shop-button mt-5 h-11 rounded-lg px-5 text-sm font-semibold"
              >
                {t.retry}
              </button>
            </>
          ) : (
            <>
              <p className="text-lg font-semibold">{vendorSlug ? t.vendorEmpty : t.emptyCatalog}</p>
              {!vendorSlug && (
                <>
                  <p className="mt-1 text-sm text-muted">{t.emptyCatalogHint}</p>
                  <Link
                    href="/devenir-fournisseur"
                    className="shop-button mt-5 inline-flex h-11 items-center rounded-lg px-5 text-sm font-semibold"
                  >
                    {t.becomeSeller}
                  </Link>
                </>
              )}
            </>
          )}
        </div>
      ) : visible.length === 0 ? (
        <div className="mt-6 rounded-xl border border-dashed border-line px-6 py-14 text-center">
          <p className="text-lg font-semibold">{t.noMatch}</p>
          <button
            type="button"
            onClick={reset}
            className="mt-4 h-11 rounded-lg border border-line px-5 text-sm font-semibold hover:border-brand"
          >
            {t.resetFilters}
          </button>
        </div>
      ) : (
        <ProductGrid products={visible} locale={locale} t={t} showVendor={!vendorSlug} />
      )}

      <CartBar products={everything} locale={locale} t={t} />
    </section>
  );
}
