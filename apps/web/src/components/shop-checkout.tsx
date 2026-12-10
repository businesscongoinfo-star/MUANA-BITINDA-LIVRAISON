"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  createShopOrder,
  flushPendingOrders,
  newClientKey,
  pendingOrders,
  type PublicVendor,
  type ShopProduct,
  type ShopSettings,
} from "@/lib/api";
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
  | { kind: "error"; message: string };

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
      <div className="absolute inset-0 flex items-center justify-center text-[11px] text-muted">
        {product.category ?? label}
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
                className={`size-1.5 rounded-full ${i === index ? "bg-white" : "bg-white/50"}`}
              />
            ))}
          </div>
          <button
            type="button"
            aria-label={label}
            onClick={() => setIndex((i) => (i - 1 + photos.length) % photos.length)}
            className="absolute left-1 top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded-full bg-white/85 text-xs font-semibold text-slate-700 shadow-sm hover:bg-white"
          >
            ‹
          </button>
          <button
            type="button"
            aria-label={label}
            onClick={() => setIndex((i) => (i + 1) % photos.length)}
            className="absolute right-1 top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded-full bg-white/85 text-xs font-semibold text-slate-700 shadow-sm hover:bg-white"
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

  const categories = useMemo(() => {
    const all = new Set<string>();
    for (const product of products) {
      if (product.category) all.add(product.category);
    }
    return Array.from(all).sort((a, b) => a.localeCompare(b));
  }, [products]);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return products.filter((product) => {
      if (vendorFilter !== "all" && product.vendorSlug !== vendorFilter) return false;
      if (category !== "all" && product.category !== category) return false;
      if (!needle) return true;
      return `${product.name} ${product.description ?? ""} ${product.category ?? ""}`
        .toLowerCase()
        .includes(needle);
    });
  }, [products, category, query, vendorFilter]);

  const total = useMemo(
    () => lines.reduce((sum, line) => sum + line.product.priceCents * line.quantity, 0),
    [lines],
  );
  const articleCount = lines.reduce((sum, line) => sum + line.quantity, 0);
  const currency = lines[0]?.product.currency ?? "USD";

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

    setSending(true);
    try {
      const response = await createShopOrder({
        fullName,
        phone,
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

      if (response.queued) {
        setResult({ kind: "queued" });
      } else {
        setResult({ kind: "ok", reference: response.reference });
      }
      setLines([]);
      setPending(pendingOrders().length);
    } catch (cause) {
      // Le message du serveur dit *quoi* (article épuisé, devise mélangée…) :
      // on l'affiche tel quel plutôt qu'un « erreur » générique.
      setError(cause instanceof Error ? cause.message : t.submitError);
    } finally {
      setSending(false);
    }
  }

  if (result) {
    return (
      <div className="mt-8 rounded-2xl border border-brand/30 bg-brand/5 p-6">
        <h2 className="text-lg font-semibold">
          {result.kind === "queued" ? t.queuedTitle : t.successTitle}
        </h2>
        <p className="mt-2 text-sm text-muted">
          {result.kind === "queued" ? t.queuedText : t.successText}
        </p>
        {result.kind === "ok" && (
          <p className="mt-3 font-mono text-lg font-semibold text-brand-dark">
            {result.reference}
          </p>
        )}
        <button
          type="button"
          onClick={() => {
            setResult(null);
            setStep("cart");
          }}
          className="mt-5 rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-dark"
        >
          {t.add}
        </button>
      </div>
    );
  }

  return (
    <div className="mt-8 grid gap-8 lg:grid-cols-[1.2fr_0.8fr]">
      <section>
        {(!online || fromCache || pending > 0) && (
          <p className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
            <strong className="mr-1">{t.offline}.</strong>
            {fromCache ? t.cached : null}
            {pending > 0 ? ` ${pending} · ${t.queuedText}` : null}
          </p>
        )}

        {products.length === 0 ? (
          <p className="rounded-xl border border-dashed border-line bg-surface p-8 text-center text-sm text-muted">
            {t.emptyCatalog}
          </p>
        ) : (
          <>
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t.searchPlaceholder}
                aria-label={t.searchPlaceholder}
                className="min-w-40 flex-1 rounded-xl border border-line bg-surface px-3 py-2 text-xs outline-none focus:border-brand focus:ring-2 focus:ring-brand/25"
              />
              {/* Filtre par boutique : utile dès qu'un fournisseur a rejoint
                  la place de marché. Masqué sur la page d'une seule boutique,
                  où la question ne se pose pas. */}
              {!vendorSlug && vendors.length > 0 && (
                <select
                  value={vendorFilter}
                  onChange={(event) => setVendorFilter(event.target.value)}
                  aria-label={t.vendorSwitch}
                  className="rounded-xl border border-line bg-surface px-3 py-2 text-xs outline-none focus:border-brand"
                >
                  <option value="all">{t.allVendors}</option>
                  {vendors.map((vendor) => (
                    <option key={vendor.id} value={vendor.slug}>
                      {vendor.name}
                    </option>
                  ))}
                </select>
              )}
              {categories.length > 1 && (
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setCategory("all")}
                    className={`rounded-full px-3 py-1.5 text-[11px] font-medium transition ${
                      category === "all"
                        ? "bg-brand text-white"
                        : "border border-line bg-surface text-muted hover:border-brand"
                    }`}
                  >
                    {t.allCategories}
                  </button>
                  {categories.map((name) => (
                    <button
                      key={name}
                      type="button"
                      onClick={() => setCategory(name)}
                      className={`rounded-full px-3 py-1.5 text-[11px] font-medium transition ${
                        category === name
                          ? "bg-brand text-white"
                          : "border border-line bg-surface text-muted hover:border-brand"
                      }`}
                    >
                      {name}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {visible.length === 0 ? (
              <p className="rounded-xl border border-dashed border-line bg-surface p-8 text-center text-sm text-muted">
                {t.noMatch}
              </p>
            ) : (
          <ul className="grid gap-4 sm:grid-cols-2">
            {visible.map((product) => {
              const promo =
                product.compareAtCents && product.compareAtCents > product.priceCents
                  ? Math.round(
                      ((product.compareAtCents - product.priceCents) / product.compareAtCents) * 100,
                    )
                  : null;

              return (
              <li
                key={product.id}
                className="group flex flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-sm transition hover:border-brand/40 hover:shadow-md"
              >
                <div className="relative h-40 w-full overflow-hidden bg-slate-100">
                  <ProductPhoto product={product} label={t.title} />
                  {promo && (
                    <span className="absolute left-2 top-2 rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-semibold text-white">
                      −{promo}%
                    </span>
                  )}
                  {product.stock === 0 && (
                    <span className="absolute inset-x-0 bottom-0 bg-slate-900/75 py-1 text-center text-[10px] font-semibold uppercase tracking-wide text-white">
                      {t.outOfStock}
                    </span>
                  )}
                </div>

                <div className="flex flex-1 flex-col p-4">
                  {(product.category || product.vendorName) && (
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-brand">
                      {product.category ?? product.vendorName}
                    </p>
                  )}
                  {product.category && product.vendorName && (
                    <p className="text-[10px] text-muted">{product.vendorName}</p>
                  )}
                  <h3 className="mt-1 text-sm font-semibold">{product.name}</h3>
                  {product.description && (
                    <p className="mt-1 line-clamp-3 text-xs text-muted">{product.description}</p>
                  )}
                  <div className="mt-auto pt-3">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <p className="text-base font-semibold text-brand-dark">
                        {money(product.priceCents, product.currency, locale)}
                      </p>
                      {product.compareAtCents && product.compareAtCents > product.priceCents && (
                        <p className="text-xs text-muted line-through">
                          {money(product.compareAtCents, product.currency, locale)}
                        </p>
                      )}
                    </div>
                  <p className="mt-0.5 text-[11px] text-muted">
                    {product.stock === null
                      ? t.notTouched
                      : product.stock > 0
                        ? t.stockLeft.replace("{count}", String(product.stock))
                        : t.outOfStock}
                  </p>
                  <button
                    type="button"
                    disabled={!product.available}
                    onClick={() => add(product)}
                    className="mt-3 w-full rounded-xl bg-brand px-3 py-2 text-xs font-semibold text-white hover:bg-brand-dark disabled:cursor-not-allowed disabled:bg-slate-300"
                  >
                    {justAdded === product.id ? t.added : t.add}
                  </button>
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

      <aside id="panier" className="h-fit scroll-mt-24 rounded-2xl border border-line bg-surface p-5">
        {/* Fil du parcours : où l'on en est, et ce qu'il reste à faire. */}
        <ol className="mb-4 flex items-center gap-2 text-[11px]">
          {[
            { key: "cart" as const, label: `1 · ${t.cart}` },
            { key: "details" as const, label: `2 · ${t.checkout}` },
          ].map((item, index) => {
            const active = step === item.key;
            const done = item.key === "cart" && step === "details";
            return (
              <li key={item.key} className="flex flex-1 items-center gap-2">
                <span
                  className={`flex-1 rounded-full px-2 py-1 text-center font-medium ${
                    active
                      ? "bg-brand text-white"
                      : done
                        ? "bg-brand/10 text-brand-dark"
                        : "bg-slate-100 text-muted"
                  }`}
                >
                  {item.label}
                </span>
                {index === 0 && <span className="text-muted">→</span>}
              </li>
            );
          })}
        </ol>
        <h2 className="text-sm font-semibold">
          {step === "cart" ? t.cart : t.checkout}
        </h2>
        {lines.length === 0 ? (
          <p className="mt-3 text-xs text-muted">
            {t.empty} {t.emptyHint}
          </p>
        ) : step === "details" ? (
          // Résumé compact : la place est prise par le formulaire de livraison.
          <ul className="mt-3 space-y-1 text-[11px] text-muted">
            {lines.map((line) => (
              <li key={line.product.id} className="flex justify-between gap-2">
                <span>
                  {line.quantity} × {line.product.name}
                </span>
                <span className="tabular-nums">
                  {money(
                    line.product.priceCents * line.quantity,
                    line.product.currency,
                    locale,
                  )}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <ul className="mt-3 divide-y divide-line">
            {lines.map((line) => (
              <li key={line.product.id} className="py-3">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-xs font-medium">{line.product.name}</p>
                  <p className="text-xs font-semibold">
                    {money(line.product.priceCents * line.quantity, line.product.currency, locale)}
                  </p>
                </div>
                <div className="mt-2 flex items-center gap-2">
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
                    className="h-8 w-16 rounded-lg border border-line bg-background px-2 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => setQuantity(line.product.id, 0)}
                    className="text-[11px] text-muted underline hover:text-rose-700"
                  >
                    {t.remove}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}

        <div className="mt-4 flex items-center justify-between border-t border-line pt-3">
          <span className="text-sm font-semibold">{t.total}</span>
          <span className="text-sm font-semibold text-brand-dark">
            {money(total, currency, locale)}
          </span>
        </div>
        <p className="mt-2 text-[11px] text-muted">
          {settings?.paymentNote || t.paymentLater}
        </p>
        {settings?.terms && (
          <p className="mt-1 text-[11px] leading-relaxed text-muted">{settings.terms}</p>
        )}
        <p className="mt-1 text-[11px] text-muted">{t.deviceNotice}</p>

        {step === "cart" ? (
          <div className="mt-4 space-y-2">
            <button
              type="button"
              disabled={lines.length === 0}
              onClick={() => {
                setStep("details");
                // Le formulaire est dans la colonne de droite sur grand écran,
                // sous le catalogue sur téléphone : on y amène la personne.
                document
                  .getElementById("panier")
                  ?.scrollIntoView({ behavior: "smooth", block: "start" });
              }}
              className="w-full rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-dark disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              {articleCount > 0
                ? `${t.checkout} · ${articleCount} article${articleCount > 1 ? "s" : ""}`
                : t.checkout}
            </button>
            <p className="text-center text-[11px] text-muted">
              Vous pourrez encore modifier votre panier à l&apos;étape suivante.
            </p>
          </div>
        ) : null}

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
            <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-[11px] text-rose-800">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={sending || lines.length === 0}
            className="w-full rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-dark disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            {sending ? t.ordering : t.checkout}
          </button>
          <button
            type="button"
            onClick={() => setStep("cart")}
            className="w-full rounded-xl border border-line px-4 py-2 text-[11px] font-medium text-muted hover:border-brand/40"
          >
            ← Modifier le panier
          </button>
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
