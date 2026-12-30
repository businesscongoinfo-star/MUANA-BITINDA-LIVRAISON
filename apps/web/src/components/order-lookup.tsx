"use client";

import { useState } from "react";
import type { Locale } from "@mb/shared";
import { ApiError, getShopOrder, type ShopOrderStatus } from "@/lib/api";
import type { Dictionary } from "@/lib/i18n";
import { localeTag, shopMoney } from "@/lib/shop-format";

type ShopText = Dictionary["shop"];
type Found = NonNullable<Awaited<ReturnType<typeof getShopOrder>>>;

const STEPS: ShopOrderStatus[] = ["NEW", "CONFIRMED", "PREPARING", "READY", "DELIVERED"];

/**
 * Suivi d'une commande par sa référence.
 *
 * Panne et refus restent distincts : « le serveur ne répond pas » n'est pas
 * « aucune commande ne correspond ».
 */
export function OrderLookup({
  t,
  locale,
  reference,
}: {
  t: ShopText;
  locale: Locale;
  /** Référence pré-remplie : le lien vient d'une commande du client. */
  reference?: string;
}) {
  const [found, setFound] = useState<Found | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "notfound" | "offline" | "busy">("idle");

  async function lookup(formData: FormData) {
    setState("loading");
    setFound(null);
    try {
      const order = await getShopOrder(
        String(formData.get("reference") ?? "").trim().toUpperCase(),
        String(formData.get("phone") ?? "").trim(),
      );
      setFound(order);
      setState(order ? "idle" : "notfound");
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 429) setState("busy");
      else if (cause instanceof ApiError && cause.status < 500) setState("notfound");
      else setState("offline");
    }
  }

  const field =
    "mt-1.5 h-12 w-full rounded-lg border border-line bg-surface px-3.5 text-[15px] outline-none focus:border-brand";

  return (
    <div className="mt-6">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void lookup(new FormData(event.currentTarget));
        }}
        className="grid gap-4 sm:grid-cols-[1.4fr_1fr_auto] sm:items-end"
      >
        <label className="block text-sm font-medium">
          {t.orderRef}
          <input
            name="reference"
            required
            maxLength={40}
            autoCapitalize="characters"
            defaultValue={reference ?? ""}
            placeholder="CMD-2026-000001"
            className={field}
          />
        </label>
        <label className="block text-sm font-medium">
          {t.last4}
          <input
            name="phone"
            required
            inputMode="numeric"
            minLength={4}
            maxLength={24}
            className={field}
          />
        </label>
        <button
          type="submit"
          disabled={state === "loading"}
          className="shop-button h-12 rounded-lg px-6 font-semibold"
        >
          {state === "loading" ? t.lookupLoading : t.lookup}
        </button>
      </form>

      <div aria-live="polite">
        {state === "notfound" && (
          <p className="mt-6 rounded-lg bg-rose-500/12 px-4 py-3 text-sm text-danger">
            {t.notFound}
          </p>
        )}
        {(state === "offline" || state === "busy") && (
          <p className="mt-6 rounded-lg bg-amber-500/12 px-4 py-3 text-sm text-warn">
            {state === "busy" ? t.lookupTooMany : t.lookupOffline}
          </p>
        )}
        {found && <OrderCard order={found} t={t} locale={locale} />}
      </div>
    </div>
  );
}

function OrderCard({ order, t, locale }: { order: Found; t: ShopText; locale: Locale }) {
  const cancelled = order.status === "CANCELLED";
  const unpaid =
    order.paymentStatus === "FAILED" ||
    order.paymentStatus === "EXPIRED" ||
    order.paymentStatus === "PENDING";
  const current = STEPS.indexOf(order.status);
  const date = new Date(order.createdAt);

  return (
    <div className="waybill mt-8">
      <div className="p-5 sm:p-7">
        <h2 className="text-xl tabular-nums">{order.reference}</h2>
        {!Number.isNaN(date.getTime()) && (
          <p className="mt-1 text-sm text-muted">
            {t.orderedOn.replace(
              "{date}",
              date.toLocaleDateString(localeTag(locale), { dateStyle: "long" }),
            )}
          </p>
        )}
        {order.paymentStatus && !cancelled && (
          <p className={`mt-3 text-sm font-medium ${unpaid ? "text-warn" : ""}`}>
            {t[`pay_${order.paymentStatus}`]}
          </p>
        )}

        {cancelled ? (
          <p className="mt-5 rounded-lg bg-rose-500/12 px-4 py-3 text-sm text-danger">
            {t.cancelledText}
          </p>
        ) : (
          <ol className="mt-6 grid gap-y-0 sm:grid-cols-5">
            {STEPS.map((step, index) => {
              const done = index <= current;
              return (
                <li
                  key={step}
                  aria-current={index === current ? "step" : undefined}
                  className="relative flex items-center gap-3 pb-5 last:pb-0 sm:block sm:pb-0"
                >
                  {/* Trait vers l'étape suivante : vertical sur téléphone. */}
                  {index < STEPS.length - 1 && (
                    <span
                      aria-hidden
                      className={`absolute left-[7px] top-3 h-full w-0.5 sm:left-2 sm:top-[7px] sm:h-0.5 sm:w-full ${
                        index < current ? "bg-brand" : "bg-line"
                      }`}
                    />
                  )}
                  <span
                    aria-hidden
                    className={`relative block size-4 shrink-0 rounded-full border-2 ${
                      done ? "border-brand bg-brand" : "border-line bg-surface"
                    }`}
                  />
                  <span
                    className={`text-sm sm:mt-2 sm:block sm:pr-2 ${
                      index === current ? "font-bold" : done ? "" : "text-muted"
                    }`}
                  >
                    {t.statuses[step]}
                  </span>
                </li>
              );
            })}
          </ol>
        )}
      </div>
      <div className="waybill__tear" aria-hidden />
      <div className="p-5 text-[15px] sm:p-7">
        <ul className="space-y-2.5">
          {order.lines.map((line) => (
            <li key={line.productId ?? line.name} className="flex justify-between gap-4">
              <span>
                {line.quantity} × {line.name}
              </span>
              <span className="shrink-0 tabular-nums">
                {shopMoney(line.lineTotalCents, order.currency, locale)}
              </span>
            </li>
          ))}
          {(order.deliveryCents ?? 0) > 0 && (
            <li className="flex justify-between gap-4">
              <span>{t.deliveryFee}</span>
              <span className="tabular-nums">
                {shopMoney(order.deliveryCents ?? 0, order.currency, locale)}
              </span>
            </li>
          )}
        </ul>
        <p className="mt-4 flex items-baseline justify-between gap-4 border-t border-line pt-4 font-bold">
          <span>{t.total}</span>
          <span className="text-xl tabular-nums">
            {shopMoney(order.totalCents, order.currency, locale)}
          </span>
        </p>
      </div>
    </div>
  );
}
