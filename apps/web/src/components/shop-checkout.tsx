"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  createShopOrder,
  flushPendingOrders,
  newClientKey,
  pendingOrders,
  type ShopProduct,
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
export function ShopCheckout({
  locale,
  t,
  products,
  fromCache,
  offices,
}: {
  locale: Locale;
  t: ShopText;
  products: ShopProduct[];
  fromCache: boolean;
  offices: Office[];
}) {
  const [lines, setLines] = useState<Line[]>([]);
  const [pending, setPending] = useState(0);
  // `useSyncExternalStore` plutôt qu'un `setState` dans un effet : l'état du
  // réseau est une donnée extérieure, lue au bon moment par React.
  const online = useSyncExternalStore(subscribeOnline, getOnline, () => true);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [justAdded, setJustAdded] = useState<string | null>(null);
  const [mode, setMode] = useState<"pickup" | "delivery">("pickup");
  const [error, setError] = useState<string | null>(null);

  const total = useMemo(
    () => lines.reduce((sum, line) => sum + line.product.priceCents * line.quantity, 0),
    [lines],
  );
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
          onClick={() => setResult(null)}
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
          <ul className="grid gap-4 sm:grid-cols-2">
            {products.map((product) => (
              <li
                key={product.id}
                className="flex flex-col rounded-2xl border border-line bg-surface p-4"
              >
                {product.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- images saisies par l'équipe, domaines inconnus
                  <img
                    src={product.imageUrl}
                    alt={product.name}
                    className="mb-3 h-36 w-full rounded-xl object-cover"
                  />
                ) : null}
                <h3 className="text-sm font-semibold">{product.name}</h3>
                {product.description && (
                  <p className="mt-1 line-clamp-3 text-xs text-muted">{product.description}</p>
                )}
                <div className="mt-auto pt-3">
                  <p className="text-base font-semibold text-brand-dark">
                    {money(product.priceCents, product.currency, locale)}
                  </p>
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
              </li>
            ))}
          </ul>
        )}
      </section>

      <aside className="h-fit rounded-2xl border border-line bg-surface p-5">
        <h2 className="text-sm font-semibold">{t.cart}</h2>
        {lines.length === 0 ? (
          <p className="mt-3 text-xs text-muted">
            {t.empty} {t.emptyHint}
          </p>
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
        <p className="mt-2 text-[11px] text-muted">{t.paymentLater}</p>
        <p className="mt-1 text-[11px] text-muted">{t.deviceNotice}</p>

        <form action={submit} className="mt-4 space-y-3">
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
