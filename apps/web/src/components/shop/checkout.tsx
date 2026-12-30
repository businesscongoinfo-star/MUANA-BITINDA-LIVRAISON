"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { COUNTRIES, PRIORITY_COUNTRIES, type Locale } from "@mb/shared";
import {
  ApiError,
  createShopOrder,
  getShopProducts,
  newClientKey,
  type PayCountry,
  type PaymentOffer,
  type ShopProduct,
  type ShopSettings,
} from "@/lib/api";
import type { Dictionary } from "@/lib/i18n";
import {
  maxQuantity,
  removeFromCart,
  setCartQuantity,
  useCart,
  type CartGroup,
} from "@/lib/shop-cart";
import { articleCount, deliveryQuote, localeTag, productPhotos, shopMoney } from "@/lib/shop-format";
import { countryName, payableFrom, usePaymentQuote } from "@/lib/use-payment-quote";
import { CartIcon } from "./cart-bar";
import { OrderOutcome, type Outcome } from "./order-outcome";
import { ProductImage } from "./product-image";
import { QuantityStepper } from "./quantity-stepper";
import { QueueNotice } from "./queue-notice";

type ShopText = Dictionary["shop"];
type Office = { id: string; name: string; city: string };

/** Coordonnées de la dernière commande, pour ne pas les ressaisir. */
const CONTACT_KEY = "mb_shop_contact_v1";
type Contact = {
  fullName?: string;
  phone?: string;
  email?: string;
  address?: string;
  city?: string;
  country?: string;
};

function readContact(): Contact {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(CONTACT_KEY) ?? "{}");
    return parsed && typeof parsed === "object" ? (parsed as Contact) : {};
  } catch {
    return {};
  }
}

/** Paiement Mobile Money en attente : survit à un rechargement de la page. */
const PENDING_KEY = "mb_shop_pending_v1";

function readPending(): Outcome | null {
  try {
    const parsed: unknown = JSON.parse(window.sessionStorage.getItem(PENDING_KEY) ?? "null");
    return parsed && typeof parsed === "object" && "ids" in parsed && "reference" in parsed
      ? (parsed as Outcome)
      : null;
  } catch {
    return null;
  }
}

const field =
  "mt-1.5 h-12 w-full rounded-lg border border-line bg-background px-3.5 text-[15px] outline-none focus:border-brand";

/** Vrai une fois la page reprise par le navigateur : le panier est lisible. */
function useHydrated(): boolean {
  return useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
}

/**
 * Panier et commande, sur une seule page.
 *
 * Deux règles tenues depuis l'origine de la boutique :
 *  - la commande ne porte que des identifiants et des quantités ; les montants
 *    affichés sont indicatifs jusqu'à la réponse du serveur, qui fait foi ;
 *  - une coupure de réseau ne perd rien, et ne crée jamais de doublon : la même
 *    clé accompagne toutes les tentatives d'une même commande.
 */
export function ShopCheckout({
  locale,
  t,
  products: initial,
  failed,
  offices,
  settings,
  offer,
}: {
  locale: Locale;
  t: ShopText;
  products: ShopProduct[];
  failed: boolean;
  offices: Office[];
  settings: ShopSettings | null;
  /** Pays d'où l'on peut payer en ligne ; `null` = passerelle fermée. */
  offer: PaymentOffer | null;
}) {
  const hydrated = useHydrated();
  const [refetched, setRefetched] = useState<ShopProduct[] | null>(null);
  const products = refetched ?? initial;
  const { groups, count, missing } = useCart(products);
  const [currency, setCurrency] = useState<string | null>(null);
  // `undefined` : rien ne s'est encore passé sur cette page.
  const [settled, setSettled] = useState<Outcome | null | undefined>(undefined);
  const restored = useMemo(() => (hydrated ? readPending() : null), [hydrated]);
  const outcome = settled === undefined ? restored : settled;

  const setOutcome = useCallback((next: Outcome | null) => {
    try {
      if (next?.kind === "pending") {
        window.sessionStorage.setItem(PENDING_KEY, JSON.stringify(next));
      } else {
        window.sessionStorage.removeItem(PENDING_KEY);
      }
    } catch {
      // Stockage refusé : l'attente ne survivra pas à un rechargement.
    }
    setSettled(next);
  }, []);

  // Next conserve la page quand on la quitte : sans ceci, revenir au panier
  // réaffichait la confirmation de la commande précédente.
  useEffect(
    () => () => setSettled((now) => (now?.kind === "pending" ? now : undefined)),
    [],
  );

  useEffect(() => {
    if (!failed) return;
    let cancelled = false;
    getShopProducts()
      .then((value) => {
        if (!cancelled) setRefetched(value.products);
      })
      .catch(() => {
        // Ni réseau ni catalogue mémorisé : l'écran dit que rien ne répond.
      });
    return () => {
      cancelled = true;
    };
  }, [failed]);

  if (outcome) {
    return (
      <OrderOutcome
        key={"reference" in outcome ? outcome.reference : outcome.kind}
        outcome={outcome}
        locale={locale}
        t={t}
        settings={settings}
        onChange={setOutcome}
      />
    );
  }

  const group = groups.find((item) => item.currency === currency) ?? groups[0];

  return (
    <div>
      <h1 className="text-3xl">{t.cartTitle}</h1>
      <div className="mt-5">
        <QueueNotice t={t} />
        {missing.length > 0 && (
          <p className="mb-4 rounded-lg bg-amber-500/12 px-4 py-3 text-sm text-warn">
            {t.cartMissing.replace("{count}", String(missing.length))}{" "}
            <button
              type="button"
              onClick={() => removeFromCart(missing)}
              className="font-semibold underline underline-offset-4"
            >
              {t.cartMissingRemove}
            </button>
          </p>
        )}
      </div>

      {!hydrated || (failed && products.length === 0) ? (
        <div className="py-16 text-center text-muted">
          {hydrated ? (
            <>
              <p className="text-lg font-semibold text-foreground">{t.loadFailed}</p>
              <p className="mt-1 text-sm">{t.loadFailedHint}</p>
            </>
          ) : (
            t.loading
          )}
        </div>
      ) : count === 0 || !group ? (
        <div className="py-16 text-center">
          <CartIcon className="mx-auto size-10 text-muted" />
          <p className="mt-4 text-lg font-semibold">{t.emptyCartTitle}</p>
          <Link
            href="/boutique"
            className="shop-button mt-6 inline-flex h-12 items-center rounded-lg px-6 font-semibold"
          >
            {t.keepBrowsing}
          </Link>
        </div>
      ) : (
        <>
          {groups.length > 1 && (
            <div className="mb-6">
              <p className="text-sm text-muted">{t.currencySplit}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {groups.map((item) => (
                  <button
                    key={item.currency}
                    type="button"
                    aria-pressed={item === group}
                    onClick={() => setCurrency(item.currency)}
                    className={`h-11 rounded-lg border px-4 text-sm font-semibold ${
                      item === group ? "border-foreground" : "border-line text-muted"
                    }`}
                  >
                    {shopMoney(item.subtotalCents, item.currency, locale)} ({item.count})
                  </button>
                ))}
              </div>
            </div>
          )}
          <CheckoutForm
            key={group.currency}
            group={group}
            locale={locale}
            t={t}
            offices={offices}
            settings={settings}
            payCountries={payableFrom(offer, group.currency)}
            onDone={setOutcome}
          />
        </>
      )}
    </div>
  );
}

function CheckoutForm({
  group,
  locale,
  t,
  offices,
  settings,
  payCountries,
  onDone,
}: {
  group: CartGroup;
  locale: Locale;
  t: ShopText;
  offices: Office[];
  settings: ShopSettings | null;
  payCountries: PayCountry[];
  onDone: (outcome: Outcome) => void;
}) {
  // Lu une fois au montage : ce composant n'existe que côté navigateur.
  const [contact] = useState(readContact);
  const [mode, setMode] = useState<"pickup" | "delivery">("pickup");
  const [payMode, setPayMode] = useState<"RETRAIT" | "ONLINE">("RETRAIT");
  const [phone, setPhone] = useState(contact.phone ?? "");
  const [payPhone, setPayPhone] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  // Une clé par commande, pas par clic : si la réponse se perd, le nouvel essai
  // retrouve la commande déjà créée.
  const clientKey = useRef<string | null>(null);

  const closed = settings?.enabled === false;
  const mobileMoney = payCountries.length > 0;
  const online = mobileMoney && payMode === "ONLINE";
  const [payCountry, setPayCountry] = useState(
    () =>
      (
        payCountries.find((item) => item.code === contact.country) ??
        payCountries.find((item) => item.code === "CG") ??
        payCountries[0]
      )?.code ?? null,
  );
  const quote = mode === "delivery" ? deliveryQuote(group.subtotalCents, group.currency, settings) : 0;
  const total = group.subtotalCents + (quote ?? 0);
  // Au Congo, la demande arrive sur le téléphone ; ailleurs, une page de
  // paiement s'ouvre et demande elle-même l'opérateur et le numéro.
  const hosted = online && payCountry !== "CG";
  const { quote: toPay, error: payError } = usePaymentQuote(
    total,
    group.currency,
    online ? payCountry : null,
  );
  const freeFrom =
    settings?.defaultCurrency === group.currency && settings.deliveryFeeCents > 0
      ? settings.freeDeliveryFromCents
      : 0;
  const leftForFree = mode === "delivery" ? freeFrom - group.subtotalCents : 0;

  const countries = useMemo(() => {
    const name = (code: string) => {
      const country = COUNTRIES.find((item) => item.code === code);
      return country ? (locale === "en" ? country.nameEn : country.name) : code;
    };
    const rest = COUNTRIES.filter((item) => !PRIORITY_COUNTRIES.includes(item.code))
      .map((item) => ({ code: item.code, name: name(item.code) }))
      .sort((a, b) => a.name.localeCompare(b.name));
    return {
      first: PRIORITY_COUNTRIES.map((code) => ({ code, name: name(code) })),
      rest,
    };
  }, [locale]);

  function fail(message: string) {
    setError(message);
    window.requestAnimationFrame(() => errorRef.current?.focus());
  }

  async function submit(formData: FormData) {
    if (sending || closed) return;
    setError(null);
    const value = (name: string) => String(formData.get(name) ?? "").trim();
    const fullName = value("fullName");
    if (fullName.length < 2 || phone.replace(/\D/g, "").length < 6) return fail(t.required);
    if (mode === "delivery" && (value("address").length < 3 || value("city").length < 2)) {
      return fail(t.addressRequired);
    }
    if (mode === "pickup" && offices.length > 0 && !value("pickupAgencyId")) {
      return fail(t.officeRequired);
    }
    const momo = (payPhone ?? phone).trim();
    if (online && !hosted && momo.replace(/\D/g, "").length < 6) return fail(t.payPhoneRequired);
    if (online && !toPay) return fail(payError || t.payQuoteFailed);

    clientKey.current ??= newClientKey();
    const office = offices.find((item) => item.id === value("pickupAgencyId"));
    setSending(true);
    try {
      const response = await createShopOrder({
        locale,
        fullName,
        phone: phone.trim(),
        email: value("email") || undefined,
        paymentMethod: online ? "ONLINE" : "RETRAIT",
        paymentPhone: online && !hosted ? momo : undefined,
        paymentCountry: online ? (payCountry ?? undefined) : undefined,
        paymentAmount: online ? toPay?.amount : undefined,
        pickupAgencyId: mode === "pickup" ? office?.id : undefined,
        address: mode === "delivery" ? value("address") : undefined,
        city: (mode === "delivery" ? value("city") : office?.city)?.slice(0, 40) || undefined,
        country: mode === "delivery" ? value("country") || undefined : undefined,
        note: value("note") || undefined,
        clientKey: clientKey.current,
        lines: group.lines.map((line) => ({
          productId: line.product.id,
          quantity: line.quantity,
        })),
      });

      try {
        const kept: Contact = {
          ...readContact(),
          fullName,
          phone: phone.trim(),
          email: value("email"),
          ...(mode === "delivery"
            ? { address: value("address"), city: value("city"), country: value("country") }
            : {}),
        };
        window.localStorage.setItem(CONTACT_KEY, JSON.stringify(kept));
      } catch {
        // Navigation privée : les coordonnées seront à ressaisir, sans plus.
      }

      const ids = group.lines.map((line) => line.product.id);
      const summary = {
        reference: response.reference,
        phone: phone.trim(),
        totalCents: response.totalCents,
        currency: response.currency,
      };
      if (response.queued) {
        removeFromCart(ids);
        onDone({ kind: "queued" });
      } else if (response.paymentStatus === "PENDING") {
        // Le panier reste entier : il ne se vide qu'une fois payé.
        onDone({
          kind: "pending",
          ...summary,
          ids,
          message: response.paymentHint?.message ?? null,
          ussd: response.paymentHint?.ussdCode ?? null,
          payment: response.payment ?? null,
        });
        if (response.payment?.url) window.location.assign(response.payment.url);
      } else if (response.paymentStatus === "FAILED" || response.paymentStatus === "EXPIRED") {
        onDone({ kind: "failed", ...summary, ids });
      } else {
        removeFromCart(ids);
        onDone({ kind: "ok", ...summary, paid: response.paymentStatus === "PAID" });
      }
      window.scrollTo({ top: 0 });
    } catch (cause) {
      const refused = cause instanceof ApiError && cause.status >= 400 && cause.status < 500;
      // Refus net : la prochaine tentative est une nouvelle commande.
      if (refused) clientKey.current = null;
      fail(refused ? cause.message : online ? t.orderNetwork : t.submitError);
    } finally {
      setSending(false);
    }
  }

  const choice = (active: boolean) =>
    `flex min-h-12 cursor-pointer items-start gap-3 rounded-lg border px-4 py-3 ${
      active ? "border-foreground bg-surface" : "border-line hover:border-muted"
    }`;

  return (
    <form
      onSubmit={(event) => {
        // `onSubmit` plutôt que `action` : React vide le formulaire après une
        // action, et le client devait tout ressaisir au premier refus.
        event.preventDefault();
        void submit(new FormData(event.currentTarget));
      }}
      className="grid items-start gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,1fr)_24rem]"
    >
      <div className="space-y-10">
        <ul className="divide-y divide-line border-y border-line">
          {group.lines.map(({ product, quantity }) => (
            <li key={product.id} className="flex gap-4 py-4">
              <Link
                href={`/boutique/article/${encodeURIComponent(product.id)}`}
                className="relative size-20 shrink-0 overflow-hidden rounded-lg bg-surface-2 sm:size-24"
                tabIndex={-1}
                aria-hidden
              >
                <ProductImage src={productPhotos(product)[0]} iconClass="size-7" />
              </Link>
              <div className="flex min-w-0 flex-1 flex-col">
                <div className="flex justify-between gap-3">
                  <div className="min-w-0">
                    <Link
                      href={`/boutique/article/${encodeURIComponent(product.id)}`}
                      className="line-clamp-2 font-semibold leading-snug underline-offset-2 hover:underline"
                    >
                      {product.name}
                    </Link>
                    {product.vendorName && (
                      <p className="mt-0.5 truncate text-sm text-muted">{product.vendorName}</p>
                    )}
                  </div>
                  <p className="shrink-0 font-semibold tabular-nums">
                    {shopMoney(product.priceCents * quantity, product.currency, locale)}
                  </p>
                </div>
                <div className="mt-auto flex items-center gap-4 pt-3">
                  <QuantityStepper
                    value={quantity}
                    max={maxQuantity(product)}
                    onChange={(next) => setCartQuantity(product.id, next)}
                    labels={{
                      quantity: `${t.quantity} : ${product.name}`,
                      decrease: t.decrease,
                      increase: t.increase,
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => removeFromCart([product.id])}
                    aria-label={`${t.remove} : ${product.name}`}
                    className="h-10 text-sm text-muted underline underline-offset-4 hover:text-danger"
                  >
                    {t.remove}
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>

        <fieldset>
          <legend className="text-xl font-bold">{t.yourDetails}</legend>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-medium">
              {t.fullName}
              <input
                name="fullName"
                required
                minLength={2}
                maxLength={120}
                autoComplete="name"
                defaultValue={contact.fullName ?? ""}
                className={field}
              />
            </label>
            <label className="block text-sm font-medium">
              {t.phone}
              <input
                name="phone"
                type="tel"
                required
                maxLength={32}
                autoComplete="tel"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                className={field}
                aria-describedby="phone-hint"
              />
              <span id="phone-hint" className="mt-1.5 block font-normal text-muted">
                {t.phoneHint}
              </span>
            </label>
            <label className="block text-sm font-medium sm:col-span-2">
              {t.email}
              <input
                name="email"
                type="email"
                maxLength={160}
                autoComplete="email"
                defaultValue={contact.email ?? ""}
                className={field}
                aria-describedby="email-hint"
              />
              <span id="email-hint" className="mt-1.5 block font-normal text-muted">
                {t.emailHint}
              </span>
            </label>
          </div>
        </fieldset>

        <fieldset>
          <legend className="text-xl font-bold">{t.receiveTitle}</legend>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {(
              [
                ["pickup", t.pickup, t.pickupFree],
                [
                  "delivery",
                  t.delivery,
                  (() => {
                    const fee = deliveryQuote(group.subtotalCents, group.currency, settings);
                    if (fee === null) return t.deliveryToConfirm;
                    return fee === 0 ? t.deliveryFree : shopMoney(fee, group.currency, locale);
                  })(),
                ],
              ] as const
            ).map(([id, label, price]) => (
              <label key={id} className={choice(mode === id)}>
                <input
                  type="radio"
                  name="mode"
                  value={id}
                  checked={mode === id}
                  onChange={() => setMode(id)}
                  className="mt-1 size-4 accent-[var(--brand)]"
                />
                <span>
                  <span className="block font-semibold">{label}</span>
                  <span className="block text-sm text-muted">{price}</span>
                </span>
              </label>
            ))}
          </div>

          {mode === "pickup" ? (
            <div className="mt-4">
              {offices.length > 0 && (
                <label className="block text-sm font-medium">
                  {t.pickupOffice}
                  <select
                    name="pickupAgencyId"
                    required
                    defaultValue={offices.length === 1 ? offices[0].id : ""}
                    className={field}
                  >
                    {offices.length > 1 && <option value="">—</option>}
                    {offices.map((office) => (
                      <option key={office.id} value={office.id}>
                        {office.name}, {office.city}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {(settings?.pickupInfo || settings?.pickupHours) && (
                <p className="mt-2 text-sm text-muted">
                  {[settings.pickupInfo, settings.pickupHours].filter(Boolean).join(" ")}
                </p>
              )}
            </div>
          ) : (
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <label className="block text-sm font-medium sm:col-span-2">
                {t.address}
                <input
                  name="address"
                  required
                  maxLength={500}
                  autoComplete="street-address"
                  placeholder={t.addressHint}
                  defaultValue={contact.address ?? ""}
                  className={field}
                />
              </label>
              <label className="block text-sm font-medium">
                {t.city}
                <input
                  name="city"
                  required
                  maxLength={40}
                  autoComplete="address-level2"
                  defaultValue={contact.city ?? ""}
                  className={field}
                />
              </label>
              <label className="block text-sm font-medium">
                {t.country}
                <select
                  name="country"
                  autoComplete="country"
                  defaultValue={contact.country || "CG"}
                  className={field}
                >
                  <optgroup label="—">
                    {countries.first.map((item) => (
                      <option key={item.code} value={item.code}>
                        {item.name}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="——">
                    {countries.rest.map((item) => (
                      <option key={item.code} value={item.code}>
                        {item.name}
                      </option>
                    ))}
                  </optgroup>
                </select>
              </label>
            </div>
          )}

          <label className="mt-4 block text-sm font-medium">
            {t.note}
            <textarea
              name="note"
              rows={2}
              maxLength={1000}
              className={`${field} h-auto py-3`}
            />
          </label>
        </fieldset>

        {mobileMoney ? (
          <fieldset>
            <legend className="text-xl font-bold">{t.payTitle}</legend>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {(
                [
                  ["RETRAIT", t.payRetrait, t.payReceiptHint],
                  ["ONLINE", t.payOnline, t.payOnlineHint],
                ] as const
              ).map(([id, label, hint]) => (
                <label key={id} className={choice(payMode === id)}>
                  <input
                    type="radio"
                    name="payMode"
                    value={id}
                    checked={payMode === id}
                    onChange={() => setPayMode(id)}
                    className="mt-1 size-4 accent-[var(--brand)]"
                  />
                  <span>
                    <span className="block font-semibold">{label}</span>
                    <span className="block text-sm text-muted">{hint}</span>
                  </span>
                </label>
              ))}
            </div>
            {online && payCountries.length > 1 && (
              <label className="mt-4 block text-sm font-medium">
                {t.payCountry}
                <select
                  value={payCountry ?? ""}
                  onChange={(event) => setPayCountry(event.target.value)}
                  className={field}
                >
                  {payCountries.map((item) => (
                    <option key={item.code} value={item.code}>
                      {countryName(item.code, locale)}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {hosted && <p className="mt-3 text-sm text-muted">{t.payHostedHint}</p>}
            {online && !hosted && (
              <label className="mt-4 block text-sm font-medium">
                {t.payPhonePlaceholder}
                <input
                  type="tel"
                  inputMode="tel"
                  maxLength={24}
                  value={payPhone ?? phone}
                  onChange={(event) => setPayPhone(event.target.value)}
                  className={field}
                />
              </label>
            )}
          </fieldset>
        ) : null}
      </div>

      {/* Récapitulatif : le bordereau de la commande. */}
      <aside className="waybill lg:sticky lg:top-24">
        <div className="space-y-3 p-5 text-[15px]">
          <h2 className="text-lg normal-case">{t.cartSummary}</h2>
          <dl className="space-y-2.5">
            <div className="flex justify-between gap-4">
              <dt className="text-muted">{articleCount(group.count, t)}</dt>
              <dd className="tabular-nums">
                {shopMoney(group.subtotalCents, group.currency, locale)}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted">{mode === "pickup" ? t.factPickup : t.deliveryFee}</dt>
              <dd className="tabular-nums">
                {mode === "pickup"
                  ? t.pickupFree
                  : quote === null
                    ? t.deliveryToConfirm
                    : quote === 0
                      ? t.deliveryFree
                      : shopMoney(quote, group.currency, locale)}
              </dd>
            </div>
          </dl>
          {mode === "delivery" && quote === null && (
            <p className="text-sm text-muted">{t.deliveryToConfirmHint}</p>
          )}
          {leftForFree > 0 && (
            <p className="text-sm text-muted">
              {t.freeDeliveryLeft.replace(
                "{amount}",
                shopMoney(leftForFree, group.currency, locale),
              )}
            </p>
          )}
        </div>
        <div className="waybill__tear" aria-hidden />
        <div className="p-5">
          <p className="flex items-baseline justify-between gap-4">
            <span className="font-semibold">{t.total}</span>
            <span className="text-2xl font-bold tabular-nums">
              {shopMoney(total, group.currency, locale)}
            </span>
          </p>
          {online && (toPay || payError !== null) && (
            <div className="mt-3 text-[15px]" aria-live="polite">
              {toPay ? (
                (toPay.currency !== group.currency || toPay.fee > 0) && (
                  <dl className="space-y-2 border-t border-line pt-3">
                    {toPay.currency !== group.currency && (
                      <div className="flex justify-between gap-4">
                        <dt className="text-muted">{t.payConverted}</dt>
                        <dd className="tabular-nums">
                          {shopMoney(toPay.base * 100, toPay.currency, locale)}
                        </dd>
                      </div>
                    )}
                    {toPay.fee > 0 && (
                      <div className="flex justify-between gap-4">
                        <dt className="text-muted">{t.payFee}</dt>
                        <dd className="tabular-nums">
                          {shopMoney(toPay.fee * 100, toPay.currency, locale)}
                        </dd>
                      </div>
                    )}
                    <div className="flex items-baseline justify-between gap-4 font-semibold">
                      <dt>{t.payYouPay}</dt>
                      <dd className="text-xl font-bold tabular-nums">
                        {shopMoney(toPay.amount * 100, toPay.currency, locale)}
                      </dd>
                    </div>
                    {toPay.currency !== group.currency && (
                      <p className="text-[13px] text-muted">
                        {rateText(toPay.rate, group.currency, toPay.currency, locale)}
                      </p>
                    )}
                  </dl>
                )
              ) : (
                <p className="text-sm text-danger">{payError || t.payQuoteFailed}</p>
              )}
            </div>
          )}

          {error && (
            <p
              ref={errorRef}
              role="alert"
              tabIndex={-1}
              className="mt-4 rounded-lg bg-rose-500/12 px-4 py-3 text-sm text-danger outline-none"
            >
              {error}
            </p>
          )}

          {closed ? (
            <div className="mt-4 rounded-lg bg-amber-500/12 px-4 py-3 text-sm">
              <p className="font-semibold text-warn">{t.closedTitle}</p>
              <p className="mt-0.5">{t.closedText}</p>
            </div>
          ) : (
            <button
              type="submit"
              disabled={sending || (online && !toPay)}
              className="shop-button mt-4 h-13 min-h-13 w-full rounded-lg px-5 text-base font-bold"
            >
              {sending ? t.ordering : online ? t.placeOrderPay : t.placeOrder}
            </button>
          )}
          {!mobileMoney && (
            <p className="mt-3 text-sm text-muted">{settings?.paymentNote || t.paymentLater}</p>
          )}
          {settings?.terms && (
            <details className="mt-3 text-sm text-muted">
              <summary className="cursor-pointer underline underline-offset-4">{t.terms}</summary>
              <p className="mt-2 whitespace-pre-line">{settings.terms}</p>
            </details>
          )}
        </div>
      </aside>
    </form>
  );
}

/** « 1 NGN = 0,4 FCFA », ou l'inverse quand le taux est plus parlant ainsi. */
function rateText(rate: number, from: string, to: string, locale: Locale): string {
  const [value, one, other] = rate >= 1 ? [rate, from, to] : [1 / rate, to, from];
  const amount = value.toLocaleString(localeTag(locale), { maximumFractionDigits: 4 });
  return `1 ${one} = ${amount} ${other}`;
}
