"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { CARGO_LABELS } from "@mb/shared";
import {
  createShopOrder,
  flushPendingOrders,
  getPaymentMethods,
  getOrderPaymentStatus,
  newClientKey,
  pendingOrders,
  type PaymentMethods,
  type PublicVendor,
  type ShopProduct,
  type ShopSettings,
} from "@/lib/api";
import { ContactShopButton } from "@/components/shop-contact";
import type { Dictionary } from "@/lib/i18n";
import type { Locale } from "@mb/shared";

type ShopText = Dictionary["shop"];

/** État du réseau, exposé à React sans effet ni état local. */
function subscribeOnline(callback: () => void): () => void {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

function getOnline(): boolean {
  return navigator.onLine;
}

type Office = { id: string; name: string; city: string };
type Line = { product: ShopProduct; quantity: number };
type Result =
  | { kind: "ok"; reference: string }
  | { kind: "queued" }
  | { kind: "error"; message: string }
  /** Mobile Money poussé : on attend la confirmation (le panier reste). */
  | {
      kind: "pending";
      reference: string;
      phone: string;
      message: string | null;
      ussd: string | null;
    }
  | { kind: "failed"; reference: string };

const money = (cents: number, currency: string, locale: Locale) =>
  new Intl.NumberFormat(locale === "en" ? "en-GB" : locale === "pt" ? "pt-BR" : "fr-FR", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(cents / 100);

/**
 * Panier et dépôt de commande.
 *
 * Deux contraintes ont dicté la forme de ce composant :
 *  - **la commande ne porte que des identifiants et des quantités** ; les prix
 *    et les totaux affichés sont ceux du serveur, jamais un montant calculé
 *    par le navigateur puis envoyé ;
 *  - **une coupure réseau ne perd rien** : la commande part dans une file
 *    locale (`createShopOrder` → `queued`) et est rejouée avec la même clé
 *    d'idempotence, donc sans doublon, dès que la connexion revient.
 */
/**
 * Photo d'un article sur la vitrine.
 *
 * Plusieurs photos sont possibles : la carte propose alors de feuilleter
 * (points + flèches au survol). Le fond reste dessiné pour qu'une photo qui
 * ne charge pas laisse un cartouche lisible.
 */
function ProductPhoto({ product, label }: { product: ShopProduct; label: string }) {
  const photos = useMemo(() => {
    const list = [product.imageUrl, ...(product.images ?? [])]
      .filter((url): url is string => typeof url === "string" && url.trim().length > 0)
      .map((url) => url.trim());
    return [...new Set(list)];
  }, [product.imageUrl, product.images]);
  const [index, setIndex] = useState(0);
  const current = photos[Math.min(index, photos.length - 1)];

  return (
    <>
      {/* Cartouche lisible quand il n'y a pas de photo : initiale du produit
          sur un fond tenu, plutôt qu'un rectangle gris vide. */}
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-gradient-to-br from-surface-2 to-background">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-surface/80 text-sm font-semibold text-muted shadow-sm">
          {product.name.slice(0, 1).toUpperCase()}
        </span>
        {product.category && (
          <span className="text-[10px] font-medium uppercase tracking-wider text-muted">
            {product.category}
          </span>
        )}
      </div>
      {current ? (
        // Fond CSS plutôt qu'une balise `img` : une adresse morte échoue en
        // silence, alors qu'une `img` affiche l'icône « image cassée » du
        // navigateur (et elle apparaît avant même l'hydratation React, donc
        // aucun `onError` ne la retirerait).
        <div
          aria-hidden
          className="absolute inset-0 bg-cover bg-center transition duration-300 group-hover:scale-[1.03]"
          style={{ backgroundImage: `url("${current.replace(/"/g, "%22")}")` }}
        />
      ) : null}
      {photos.length > 1 && (
        <>
          <div className="absolute inset-x-0 bottom-1 flex items-center justify-center gap-1">
            {photos.map((photo, i) => (
              <span
                key={photo}
                className={`size-1.5 rounded-full ${i === index ? "bg-surface" : "bg-surface/50"}`}
              />
            ))}
          </div>
          <button
            type="button"
            aria-label={label}
            onClick={() => setIndex((i) => (i - 1 + photos.length) % photos.length)}
            className="absolute left-1 top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded-full bg-surface/85 text-xs font-semibold text-muted shadow-sm hover:bg-surface"
          >
            ‹
          </button>
          <button
            type="button"
            aria-label={label}
            onClick={() => setIndex((i) => (i + 1) % photos.length)}
            className="absolute right-1 top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded-full bg-surface/85 text-xs font-semibold text-muted shadow-sm hover:bg-surface"
          >
            ›
          </button>
        </>
      )}
    </>
  );
}

export function ShopCheckout({
  locale,
  t,
  products,
  fromCache,
  offices,
  settings,
  vendors = [],
  vendorSlug = null,
}: {
  locale: Locale;
  t: ShopText;
  products: ShopProduct[];
  fromCache: boolean;
  offices: Office[];
  settings?: ShopSettings | null;
  /** Boutiques de la place de marché, pour le filtre « vendeur ». */
  vendors?: PublicVendor[];
  /** Boutique imposée (page d'un fournisseur) : le filtre disparaît. */
  vendorSlug?: string | null;
}) {
  const [lines, setLines] = useState<Line[]>([]);
  // Rayon choisi et recherche libre : un catalogue de vingt articles se
  // parcourt à l'œil, un catalogue de cent se filtre.
  const [category, setCategory] = useState<string>("all");
  // Filtre par boutique : `all` sur la place de marché, l'adresse de la
  // boutique sur sa propre page.
  const [vendorFilter, setVendorFilter] = useState<string>(vendorSlug ?? "all");
  const [query, setQuery] = useState("");
  // Tri et filtre de disponibilité : les deux gestes qu'on fait dans un
  // catalogue avant de commander (« les moins chers », « ce qui est là »).
  const [sort, setSort] = useState<"new" | "priceAsc" | "priceDesc" | "name">("new");
  const [inStockOnly, setInStockOnly] = useState(false);
  const [pending, setPending] = useState(0);
  // `useSyncExternalStore` plutôt qu'un `setState` dans un effet : l'état du
  // réseau est une donnée extérieure, lue au bon moment par React.
  const online = useSyncExternalStore(subscribeOnline, getOnline, () => true);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [justAdded, setJustAdded] = useState<string | null>(null);
  const [mode, setMode] = useState<"pickup" | "delivery">("pickup");
  // Parcours en deux temps : on remplit le panier, puis on le confirme.
  // Le formulaire se dépliait sous le total, si bien qu'on pouvait saisir son
  // adresse avant d'avoir fini de choisir ses articles.
  const [step, setStep] = useState<"cart" | "details">("cart");
  const [error, setError] = useState<string | null>(null);
  // Passerelle : le choix Mobile Money n'apparaît que si le serveur l'ouvre.
  const [methods, setMethods] = useState<PaymentMethods | null>(null);
  const [payMode, setPayMode] = useState<"RETRAIT" | "ONLINE">("RETRAIT");
  const [payPhone, setPayPhone] = useState("");

  const categories = useMemo(() => {
    const all = new Set<string>();
    for (const product of products) {
      if (product.category) all.add(product.category);
    }
    return Array.from(all).sort((a, b) => a.localeCompare(b));
  }, [products]);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const filtered = products.filter((product) => {
      if (vendorFilter !== "all" && product.vendorSlug !== vendorFilter) return false;
      if (category !== "all" && product.category !== category) return false;
      if (inStockOnly && !product.available) return false;
      if (!needle) return true;
      return `${product.name} ${product.description ?? ""} ${product.category ?? ""} ${
        product.vendorName ?? ""
      }`
        .toLowerCase()
        .includes(needle);
    });

    const sorted = [...filtered];
    if (sort === "priceAsc") sorted.sort((a, b) => a.priceCents - b.priceCents);
    else if (sort === "priceDesc") sorted.sort((a, b) => b.priceCents - a.priceCents);
    else if (sort === "name") sorted.sort((a, b) => a.name.localeCompare(b.name));
    return sorted;
  }, [products, category, query, vendorFilter, sort, inStockOnly]);

  const total = useMemo(
    () => lines.reduce((sum, line) => sum + line.product.priceCents * line.quantity, 0),
    [lines],
  );
  const articleCount = lines.reduce((sum, line) => sum + line.quantity, 0);
  const currency = lines[0]?.product.currency ?? "USD";

  useEffect(() => {
    let cancelled = false;
    getPaymentMethods()
      .then((value) => {
        if (!cancelled) setMethods(value);
      })
      .catch(() => {
        // Sans réseau : seulement le retrait, comme avant la passerelle.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // En attente du push : on interroge le serveur jusqu'à la confirmation.
  useEffect(() => {
    if (result?.kind !== "pending") return;
    let cancelled = false;
    const check = async () => {
      try {
        const status = await getOrderPaymentStatus(result.reference, result.phone);
        if (cancelled) return;
        if (status.paymentStatus === "PAID") {
          setResult({ kind: "ok", reference: result.reference });
          setLines([]);
          setPending(pendingOrders().length);
        } else if (status.paymentStatus === "FAILED" || status.paymentStatus === "EXPIRED") {
          setResult({ kind: "failed", reference: result.reference });
        }
      } catch {
        // On réessaiera au tour suivant.
      }
    };
    const timer = window.setInterval(() => void check(), 4000);
    void check();
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [result]);

  const payAvailable = methods?.monerails.configured === true && currency === "XAF";

  // État du réseau + file d'attente : on envoie ce qui attend dès que possible.
  useEffect(() => {
    const sync = () => setPending(pendingOrders().length);
    const flush = async () => {
      if (!navigator.onLine) return;
      const { sent } = await flushPendingOrders();
      if (sent > 0) setResult({ kind: "queued" });
      sync();
    };

    sync();
    if (navigator.onLine) void flush();

    const onQueue = () => sync();
    window.addEventListener("mb:shop-queue", onQueue);
    // Le retour du réseau vide la file : l'événement `online` sert de signal.
    window.addEventListener("online", flush);
    return () => {
      window.removeEventListener("mb:shop-queue", onQueue);
      window.removeEventListener("online", flush);
    };
  }, []);

  const add = useCallback((product: ShopProduct) => {
    setLines((current) => {
      const found = current.find((line) => line.product.id === product.id);
      const limit = product.stock ?? Number.POSITIVE_INFINITY;
      if (found) {
        return current.map((line) =>
          line.product.id === product.id
            ? { ...line, quantity: Math.min(line.quantity + 1, limit) }
            : line,
        );
      }
      return [...current, { product, quantity: 1 }];
    });
    setJustAdded(product.id);
    window.setTimeout(() => setJustAdded(null), 1200);
  }, []);

  const setQuantity = (id: string, quantity: number) => {
    setLines((current) =>
      current
        .map((line) =>
          line.product.id === id
            ? {
                ...line,
                quantity: Math.max(0, Math.min(quantity, line.product.stock ?? 999)),
              }
            : line,
        )
        .filter((line) => line.quantity > 0),
    );
  };

  async function submit(formData: FormData) {
    setError(null);
    const fullName = String(formData.get("fullName") ?? "").trim();
    const phone = String(formData.get("phone") ?? "").trim();
    if (fullName.length < 2 || phone.length < 6) {
      setError(t.required);
      return;
    }
    if (payMode === "ONLINE" && payPhone.replace(/\D/g, "").length < 6) {
      setError(t.payPhoneRequired);
      return;
    }

    setSending(true);
    try {
      const response = await createShopOrder({
        fullName,
        phone,
        paymentMethod: payMode,
        paymentPhone: payMode === "ONLINE" ? payPhone.trim() : undefined,
        email: String(formData.get("email") ?? "").trim() || undefined,
        pickupAgencyId:
          mode === "pickup" ? String(formData.get("pickupAgencyId") ?? "") || undefined : undefined,
        address: mode === "delivery" ? String(formData.get("address") ?? "").trim() : undefined,
        city: String(formData.get("city") ?? "").trim() || undefined,
        country: String(formData.get("country") ?? "").trim() || undefined,
        note: String(formData.get("note") ?? "").trim() || undefined,
        clientKey: newClientKey(),
        lines: lines.map((line) => ({
          productId: line.product.id,
          quantity: line.quantity,
        })),
      });

      if (response.paymentStatus === "PENDING") {
        // Le panier reste entier : il ne disparaît qu'une fois payé.
        setResult({
          kind: "pending",
          reference: response.reference,
          phone,
          message: response.paymentHint?.message ?? null,
          ussd: response.paymentHint?.ussdCode ?? null,
        });
      } else {
        if (response.queued) {
          setResult({ kind: "queued" });
        } else {
          setResult({ kind: "ok", reference: response.reference });
        }
        setLines([]);
        setPending(pendingOrders().length);
      }
    } catch (cause) {
      // Le message du serveur dit *quoi* (article épuisé, devise mélangée…) :
      // on l'affiche tel quel plutôt qu'un « erreur » générique.
      setError(cause instanceof Error ? cause.message : t.submitError);
    } finally {
      setSending(false);
    }
  }

  if (result) {
    const awaiting = result.kind === "pending";
    const failed = result.kind === "failed";
    return (
      <div className="mt-8 rounded-2xl border border-brand/25 bg-brand/5 p-6 text-center sm:p-10">
        <span
          aria-hidden
          className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-brand text-xl"
        >
          {awaiting ? "📱" : failed ? "✕" : "✓"}
        </span>
        <h2 className="mt-3 text-lg font-semibold">
          {awaiting
            ? t.payPendingTitle
            : failed
              ? t.payFailedTitle
              : result.kind === "queued"
                ? t.queuedTitle
                : t.successTitle}
        </h2>
        <p className="mx-auto mt-1.5 max-w-md text-xs text-muted">
          {awaiting
            ? t.payPendingText
            : failed
              ? t.payFailedText
              : result.kind === "queued"
                ? t.queuedText
                : t.successText}
        </p>
        {awaiting && result.kind === "pending" && (
          <>
            {result.message && (
              <p className="mx-auto mt-2 max-w-md text-[11px] text-muted">{result.message}</p>
            )}
            {result.ussd && (
              <p className="mt-3 inline-block rounded-xl bg-surface px-3 py-1.5 text-[11px] text-muted">
                {t.payUssd} : <strong className="font-mono text-brand-dark">{result.ussd}</strong>
              </p>
            )}
          </>
        )}
        {result.kind === "ok" && (
          <p className="mt-4 inline-block rounded-xl bg-surface px-4 py-2 font-mono text-lg font-semibold tracking-wide text-brand-dark shadow-sm">
            {result.reference}
          </p>
        )}
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <button
            type="button"
            onClick={() => {
              setResult(null);
              setStep("cart");
            }}
            className="rounded-xl bg-brand px-4 py-2.5 text-xs font-semibold hover:bg-brand-dark"
          >
            {t.continueShopping}
          </button>
          {result.kind === "failed" && (
            <button
              type="button"
              onClick={() => setResult(null)}
              className="rounded-xl border border-line bg-surface px-4 py-2.5 text-xs font-semibold hover:border-brand/40"
            >
              {t.payRetry}
            </button>
          )}
          <Link
            href="/boutique/suivi"
            className="rounded-xl border border-line bg-surface px-4 py-2.5 text-xs font-semibold hover:border-brand/50"
          >
            {t.searchOrder}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div id="catalogue" className="mt-6 grid scroll-mt-24 gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <section>
        {(!online || fromCache || pending > 0) && (
          <p className="mb-4 rounded-xl border border-amber-500/30 bg-amber-500/15 px-4 py-3 text-xs text-amber-200">
            <strong className="mr-1">{t.offline}.</strong>
            {fromCache ? t.cached : null}
            {pending > 0 ? ` ${pending} · ${t.queuedText}` : null}
          </p>
        )}

        {products.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line bg-surface p-10 text-center">
            <p className="text-sm font-medium">{t.emptyCatalog}</p>
            <p className="mt-1 text-[11px] text-muted">{t.emptyCatalogHint}</p>
            <Link
              href="/devenir-fournisseur"
              className="mt-4 inline-block rounded-xl bg-brand px-4 py-2 text-xs font-semibold hover:bg-brand-dark"
            >
              {t.becomeSeller}
            </Link>
          </div>
        ) : (
          <>
            {/* Barre de recherche et filtres, sur une seule rangée qui se replie
                proprement sur téléphone. */}
            <div className="sticky top-14 z-10 -mx-4 mb-4 border-b border-line bg-background/95 px-4 py-2.5 backdrop-blur sm:static sm:mx-0 sm:rounded-xl sm:border sm:px-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-full min-w-0 sm:w-auto sm:flex-1">
                  <svg
                    aria-hidden
                    viewBox="0 0 20 20"
                    className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 fill-none stroke-current stroke-[1.6] text-muted"
                  >
                    <circle cx="8.5" cy="8.5" r="5" />
                    <path d="M12.5 12.5 16 16" strokeLinecap="round" />
                  </svg>
                  <input
                    type="search"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder={t.searchIn}
                    aria-label={t.searchPlaceholder}
                    className="w-full rounded-xl border border-line bg-surface py-2 pl-8 pr-3 text-xs outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
                  />
                </div>

                {!vendorSlug && vendors.length > 0 && (
                  <select
                    value={vendorFilter}
                    onChange={(event) => setVendorFilter(event.target.value)}
                    aria-label={t.vendorSwitch}
                    className="min-w-0 max-w-[45%] rounded-xl border border-line bg-surface px-2.5 py-2 text-xs outline-none focus:border-brand sm:max-w-none"
                  >
                    <option value="all">{t.allVendors}</option>
                    {vendors.map((vendor) => (
                      <option key={vendor.id} value={vendor.slug}>
                        {vendor.name}
                      </option>
                    ))}
                  </select>
                )}

                <select
                  value={sort}
                  onChange={(event) => setSort(event.target.value as typeof sort)}
                  aria-label={t.sortBy}
                  className="min-w-0 max-w-[45%] rounded-xl border border-line bg-surface px-2.5 py-2 text-xs outline-none focus:border-brand sm:max-w-none"
                >
                  <option value="new">{t.sortNew}</option>
                  <option value="priceAsc">{t.sortPriceAsc}</option>
                  <option value="priceDesc">{t.sortPriceDesc}</option>
                  <option value="name">{t.sortName}</option>
                </select>

                <label className="flex shrink-0 items-center gap-1.5 rounded-xl border border-line bg-surface px-2.5 py-2 text-[11px] font-medium">
                  <input
                    type="checkbox"
                    checked={inStockOnly}
                    onChange={(event) => setInStockOnly(event.target.checked)}
                    className="accent-brand"
                  />
                  {t.inStockOnly}
                </label>
              </div>

              {categories.length > 1 && (
                <div className="mt-2 flex gap-1.5 overflow-x-auto pb-0.5">
                  <button
                    type="button"
                    onClick={() => setCategory("all")}
                    className={`shrink-0 rounded-full px-3 py-1.5 text-[11px] font-medium transition ${
                      category === "all"
                        ? "bg-brand"
                        : "border border-line bg-surface text-muted hover:border-brand/50"
                    }`}
                  >
                    {t.allCategories}
                  </button>
                  {categories.map((name) => (
                    <button
                      key={name}
                      type="button"
                      onClick={() => setCategory(name)}
                      className={`shrink-0 rounded-full px-3 py-1.5 text-[11px] font-medium transition ${
                        category === name
                          ? "bg-brand"
                          : "border border-line bg-surface text-muted hover:border-brand/50"
                      }`}
                    >
                      {name}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="mb-3 flex items-baseline justify-between gap-2">
              <p className="text-[11px] text-muted">
                {t.results.replace("{count}", String(visible.length))}
              </p>
              <p className="hidden text-[10px] text-muted sm:block">{t.shippingNote}</p>
            </div>

            {visible.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-line bg-surface p-10 text-center">
                <p className="text-sm font-medium">{t.noMatch}</p>
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    setCategory("all");
                    setInStockOnly(false);
                  }}
                  className="mt-3 rounded-xl border border-line px-3 py-1.5 text-[11px] font-medium hover:border-brand/50"
                >
                  {t.allCategories}
                </button>
              </div>
            ) : (
              <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {visible.map((product, i) => {
                  const promo =
                    product.compareAtCents && product.compareAtCents > product.priceCents
                      ? Math.round(
                          ((product.compareAtCents - product.priceCents) /
                            product.compareAtCents) *
                            100,
                        )
                      : null;
                  const inCart = lines.find((line) => line.product.id === product.id)?.quantity ?? 0;

                  return (
                    <li
                      key={product.id}
                      className="rise group flex flex-col overflow-hidden rounded-2xl border border-line bg-surface transition hover:-translate-y-0.5 hover:border-brand/40 hover:shadow-lg hover:shadow-brand/5"
                      style={{ animationDelay: `${(i % 6) * 70}ms` }}
                    >
                      <div className="relative aspect-[4/3] w-full overflow-hidden bg-surface-2">
                        <ProductPhoto product={product} label={t.title} />
                        <div className="absolute left-2 top-2 flex flex-col items-start gap-1">
                          {promo && (
                            <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white shadow-sm">
                              −{promo}%
                            </span>
                          )}
                          {product.stock !== null && product.stock > 0 && product.stock <= 5 && (
                            <span className="rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-semibold text-amber-950 shadow-sm">
                              {t.stockLeft.replace("{count}", String(product.stock))}
                            </span>
                          )}
                        </div>
                        {inCart > 0 && (
                          <span className="absolute right-2 top-2 flex h-6 min-w-6 items-center justify-center rounded-full bg-brand px-1.5 text-[11px] font-bold shadow">
                            {inCart}
                          </span>
                        )}
                        {product.stock === 0 ? (
                          <span className="absolute inset-x-0 bottom-0 bg-slate-900/75 py-1 text-center text-[10px] font-semibold uppercase tracking-wide text-white">
                            {t.outOfStock}
                          </span>
                        ) : (
                          // Ajout direct depuis la photo : sur téléphone, le
                          // bouton du bas de carte est souvent hors écran.
                          <button
                            type="button"
                            onClick={() => add(product)}
                            aria-label={`${t.add} — ${product.name}`}
                            className="absolute bottom-2 right-2 flex h-9 w-9 items-center justify-center rounded-full bg-surface/95 text-lg font-semibold text-[var(--shop-accent,#2fe084)] shadow-md transition hover:bg-surface active:scale-95"
                          >
                            {justAdded === product.id ? "✓" : "+"}
                          </button>
                        )}
                      </div>

                      <div className="flex flex-1 flex-col p-3.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {product.category && (
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--shop-accent,#2fe084)]">
                              {product.category}
                            </span>
                          )}
                          {product.cargoCategory && (
                            <span className="rounded-full bg-surface-2 px-1.5 py-0.5 text-[10px] text-muted">
                              {CARGO_LABELS[product.cargoCategory]}
                            </span>
                          )}
                        </div>
                        <h3 className="mt-1 line-clamp-2 text-[13px] font-semibold leading-snug">
                          {product.name}
                        </h3>
                        {product.description && (
                          <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-muted">
                            {product.description}
                          </p>
                        )}
                        {product.vendorName && (
                          <p className="mt-1 text-[10px] text-muted">
                            {t.byVendor.replace("{name}", product.vendorName)}
                          </p>
                        )}

                        <div className="mt-auto pt-3">
                          <div className="flex flex-wrap items-baseline gap-1.5">
                            <p className="text-base font-semibold text-[var(--shop-accent,#2fe084)]">
                              {money(product.priceCents, product.currency, locale)}
                            </p>
                            {product.compareAtCents &&
                              product.compareAtCents > product.priceCents && (
                                <p className="text-[11px] text-muted line-through">
                                  {money(product.compareAtCents, product.currency, locale)}
                                </p>
                              )}
                          </div>
                          <button
                            type="button"
                            disabled={!product.available}
                            onClick={() => add(product)}
                            className={`mt-2.5 w-full rounded-xl px-3 py-2 text-xs font-semibold transition ${
                              justAdded === product.id
                                ? "bg-emerald-700 text-white"
                                : "bg-brand hover:bg-brand-dark"
                            } disabled:cursor-not-allowed disabled:bg-surface-2 disabled:text-muted`}
                          >
                            {!product.available
                              ? t.outOfStock
                              : justAdded === product.id
                                ? `✓ ${t.added}`
                                : inCart > 0
                                  ? `+ ${t.add}`
                                  : t.add}
                          </button>
                          {/* Poser une question au vendeur depuis la fiche :
                              c'est le geste qui manquait (« vous l'avez en
                              bleu ? ») et il n'exigeait aucun chemin. */}
                          {product.vendorSlug && product.vendorName && (
                            <div className="mt-1.5">
                              <ContactShopButton
                                vendorSlug={product.vendorSlug}
                                vendorName={product.vendorName}
                                productId={product.id}
                                productName={product.name}
                                label={t.askVendor}
                                next={`/boutique/b/${product.vendorSlug}`}
                                variant="ghost"
                              />
                            </div>
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}
      </section>

      <aside id="panier" className="h-fit scroll-mt-20 lg:sticky lg:top-20">
        <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-sm">
          <div className="border-b border-line bg-surface-2 px-4 py-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">
                {step === "cart" ? t.cart : t.checkout}
              </h2>
              {articleCount > 0 && (
                <span className="rounded-full bg-brand px-2 py-0.5 text-[10px] font-bold">
                  {articleCount}
                </span>
              )}
            </div>
            {/* Fil du parcours : où l'on en est. */}
            <ol className="mt-2 flex items-center gap-1.5 text-[10px]">
              {[
                { key: "cart" as const, label: `1 · ${t.cart}` },
                { key: "details" as const, label: `2 · ${t.checkout}` },
              ].map((item, index) => {
                const active = step === item.key;
                const done = item.key === "cart" && step === "details";
                return (
                  <li key={item.key} className="flex flex-1 items-center gap-1.5">
                    <span
                      className={`flex-1 rounded-full px-2 py-1 text-center font-medium ${
                        active
                          ? "bg-brand"
                          : done
                            ? "bg-brand/10 text-brand-dark"
                            : "bg-surface-2/70 text-muted"
                      }`}
                    >
                      {item.label}
                    </span>
                    {index === 0 && <span className="text-muted">›</span>}
                  </li>
                );
              })}
            </ol>
          </div>

          <div className="px-4 py-3">
        {lines.length === 0 ? (
          <div className="py-6 text-center">
            <svg
              aria-hidden
              viewBox="0 0 24 24"
              className="mx-auto h-8 w-8 fill-none stroke-current stroke-[1.3] text-slate-300"
            >
              <path d="M3 4h2l2.4 10.2a2 2 0 0 0 2 1.6h7.2a2 2 0 0 0 2-1.55L20 8H6" strokeLinecap="round" />
              <circle cx="9.5" cy="19" r="1.4" />
              <circle cx="17" cy="19" r="1.4" />
            </svg>
            <p className="mt-1 text-xs font-medium">{t.emptyCartTitle}</p>
            <p className="mt-0.5 text-[11px] text-muted">
              {t.empty} {t.emptyHint}
            </p>
            <button
              type="button"
              onClick={() =>
                document
                  .getElementById("catalogue")
                  ?.scrollIntoView({ behavior: "smooth", block: "start" })
              }
              className="mt-3 rounded-xl border border-line px-3 py-1.5 text-[11px] font-medium hover:border-brand/50"
            >
              {t.keepBrowsing}
            </button>
          </div>
        ) : step === "details" ? (
          // Résumé compact : la place est prise par le formulaire de livraison.
          <ul className="space-y-1.5 text-[11px]">
            {lines.map((line) => (
              <li key={line.product.id} className="flex justify-between gap-2 text-muted">
                <span className="min-w-0 truncate">
                  <span className="font-medium text-foreground">{line.quantity} ×</span>{" "}
                  {line.product.name}
                </span>
                <span className="shrink-0 tabular-nums">
                  {money(line.product.priceCents * line.quantity, line.product.currency, locale)}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <ul className="divide-y divide-line">
            {lines.map((line) => (
              <li key={line.product.id} className="py-2.5 first:pt-0">
                <div className="flex items-start gap-2">
                  <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-surface-2">
                    <ProductPhoto product={line.product} label={line.product.name} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[11px] font-medium">{line.product.name}</p>
                    <p className="text-[10px] text-muted">
                      {money(line.product.priceCents, line.product.currency, locale)} ×{" "}
                      {line.quantity}
                    </p>
                  </div>
                  <p className="shrink-0 text-[11px] font-semibold tabular-nums">
                    {money(line.product.priceCents * line.quantity, line.product.currency, locale)}
                  </p>
                </div>
                <div className="mt-1.5 flex items-center gap-2 pl-12">
                  <div className="flex items-center rounded-lg border border-line">
                    <button
                      type="button"
                      aria-label="−"
                      onClick={() => setQuantity(line.product.id, line.quantity - 1)}
                      className="px-2 py-1 text-[11px] font-semibold text-muted hover:text-brand-dark"
                    >
                      −
                    </button>
                    <label className="sr-only" htmlFor={`q-${line.product.id}`}>
                      {t.quantity}
                    </label>
                    <input
                      id={`q-${line.product.id}`}
                      type="number"
                      min={1}
                      max={line.product.stock ?? 999}
                      value={line.quantity}
                      onChange={(event) =>
                        setQuantity(line.product.id, Number(event.target.value) || 0)
                      }
                      className="w-9 border-x border-line bg-transparent py-1 text-center text-[11px] [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
                    />
                    <button
                      type="button"
                      aria-label="+"
                      onClick={() => setQuantity(line.product.id, line.quantity + 1)}
                      className="px-2 py-1 text-[11px] font-semibold text-muted hover:text-brand-dark"
                    >
                      +
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setQuantity(line.product.id, 0)}
                    className="text-[10px] text-muted underline hover:text-rose-300"
                  >
                    {t.remove}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}

        <div className="mt-3 flex items-center justify-between border-t border-line pt-3">
          <span className="text-sm font-semibold">{t.total}</span>
          <span className="text-base font-semibold tabular-nums text-[var(--shop-accent,#2fe084)]">
            {money(total, currency, locale)}
          </span>
        </div>
        <p className="mt-2 text-[10px] leading-relaxed text-muted">
          {settings?.paymentNote || t.paymentLater}
        </p>
        {settings?.terms && (
          <p className="mt-1 text-[10px] leading-relaxed text-muted">{settings.terms}</p>
        )}

        {step === "cart" ? (
          <div className="mt-3 space-y-2">
            <button
              type="button"
              disabled={lines.length === 0}
              onClick={() => {
                setStep("details");
                document
                  .getElementById("panier")
                  ?.scrollIntoView({ behavior: "smooth", block: "start" });
              }}
              className="w-full rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold hover:bg-brand-dark disabled:cursor-not-allowed disabled:bg-surface-2"
            >
              {articleCount > 0
                ? `${t.checkout} · ${articleCount}`
                : t.checkout}
            </button>
          </div>
        ) : null}
          </div>
        </div>

        <form
          action={submit}
          className={step === "details" ? "mt-4 space-y-3" : "hidden"}
        >
          <Field label={t.fullName} name="fullName" required />
          <Field label={t.phone} name="phone" type="tel" required />
          <Field label={t.email} name="email" type="email" />

          <fieldset className="space-y-2">
            <legend className="text-[11px] font-medium text-muted">{t.pickup}</legend>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setMode("pickup")}
                className={`flex-1 rounded-lg border px-2 py-1.5 text-[11px] font-medium ${
                  mode === "pickup"
                    ? "border-brand bg-brand/10 text-brand-dark"
                    : "border-line text-muted"
                }`}
              >
                {t.pickup}
              </button>
              <button
                type="button"
                onClick={() => setMode("delivery")}
                className={`flex-1 rounded-lg border px-2 py-1.5 text-[11px] font-medium ${
                  mode === "delivery"
                    ? "border-brand bg-brand/10 text-brand-dark"
                    : "border-line text-muted"
                }`}
              >
                {t.delivery}
              </button>
            </div>
          </fieldset>

          {mode === "pickup" ? (
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-muted">{t.pickup}</span>
              <select
                name="pickupAgencyId"
                className="h-10 w-full rounded-xl border border-line bg-background px-3 text-xs"
              >
                <option value="">—</option>
                {offices.map((office) => (
                  <option key={office.id} value={office.id}>
                    {office.name} · {office.city}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <Field label={t.address} name="address" />
          )}

          <div className="grid grid-cols-2 gap-2">
            <Field label={t.city} name="city" />
            <Field label={t.country} name="country" />
          </div>
          <label className="block">
            <span className="mb-1 block text-[11px] font-medium text-muted">{t.note}</span>
            <textarea
              name="note"
              rows={2}
              className="w-full rounded-xl border border-line bg-background px-3 py-2 text-xs"
            />
          </label>

          {error && (
            <p role="alert" className="rounded-lg bg-rose-500/15 px-3 py-2 text-[11px] text-rose-300">
              {error}
            </p>
          )}

          {payAvailable && (
            <fieldset className="rounded-2xl border border-line bg-surface/70 p-3.5">
              <legend className="px-1 text-[11px] font-semibold">{t.payTitle}</legend>
              <label className="flex cursor-pointer items-start gap-2">
                <input
                  type="radio"
                  name="payMode"
                  value="RETRAIT"
                  checked={payMode === "RETRAIT"}
                  onChange={() => setPayMode("RETRAIT")}
                  className="mt-0.5"
                />
                <span>
                  <span className="block text-xs font-medium">{t.payRetrait}</span>
                  <span className="block text-[11px] text-muted">{t.payRetraitHint}</span>
                </span>
              </label>
              <label className="mt-2.5 flex cursor-pointer items-start gap-2">
                <input
                  type="radio"
                  name="payMode"
                  value="ONLINE"
                  checked={payMode === "ONLINE"}
                  onChange={() => setPayMode("ONLINE")}
                  className="mt-0.5"
                />
                <span className="min-w-0 flex-1">
                  <span className="block text-xs font-medium">{t.payOnline}</span>
                  <span className="block text-[11px] text-muted">{t.payOnlineHint}</span>
                  {payMode === "ONLINE" && (
                    <input
                      value={payPhone}
                      onChange={(event) => setPayPhone(event.target.value)}
                      inputMode="tel"
                      autoComplete="tel"
                      placeholder={t.payPhonePlaceholder}
                      className="mt-1.5 w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-foreground placeholder:text-muted"
                    />
                  )}
                </span>
              </label>
            </fieldset>
          )}
          <button
            type="submit"
            disabled={sending || lines.length === 0}
            className="w-full rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold hover:bg-brand-dark disabled:cursor-not-allowed disabled:bg-surface-2"
          >
            {sending ? t.ordering : t.checkout}
          </button>
          <button
            type="button"
            onClick={() => setStep("cart")}
            className="w-full rounded-xl border border-line px-4 py-2 text-[11px] font-medium text-muted hover:border-brand/40"
          >{t.backToCart}</button>
        </form>
      </aside>
    </div>
  );
}

function Field({
  label,
  name,
  type = "text",
  required,
}: {
  label: string;
  name: string;
  type?: string;
  required?: boolean;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-[11px] font-medium text-muted">
        {label}
        {required ? " *" : ""}
      </span>
      <input
        name={name}
        type={type}
        required={required}
        className="h-10 w-full rounded-xl border border-line bg-background px-3 text-xs"
      />
    </label>
  );
}
