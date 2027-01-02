"use client";

import { useEffect, useState } from "react";
import { ApiError } from "@/lib/api";
import { callMoto, useMoto } from "@/lib/moto/client";
import type { MotoKey } from "@/lib/moto/text";
import type { Draft, Payer } from "@/lib/moto/types";

/**
 * Prix tenu à jour pendant la saisie.
 *
 * `request` est le corps envoyé, en texte : vide, rien n'est demandé. C'est
 * l'API qui calcule, avec la grille de la direction ; l'écran ne fait
 * qu'afficher.
 */
export function useQuote<T extends Draft>(path: string, request: string) {
  const { t } = useMoto();
  const [answer, setAnswer] = useState<{ request: string; quote: T | null; problem: string | null } | null>(null);
  const [pricing, setPricing] = useState(false);
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (!request) return;
    let left = false;
    const timer = setTimeout(async () => {
      setPricing(true);
      try {
        const quote = await callMoto<T>(path, JSON.parse(request));
        if (!left) setAnswer({ request, quote, problem: null });
      } catch (cause) {
        if (left) return;
        const problem = cause instanceof ApiError && cause.status === 400 ? cause.message : t("quote-failed");
        setAnswer({ request, quote: null, problem });
      } finally {
        if (!left) setPricing(false);
      }
    }, 250);
    return () => {
      left = true;
      clearTimeout(timer);
    };
  }, [path, request, round, t]);
  return {
    /** Dernier prix connu : il reste affiché, atténué, pendant le calcul suivant. */
    quote: request ? (answer?.quote ?? null) : null,
    problem: request && answer?.request === request ? answer.problem : null,
    /** Vrai tant que le prix affiché n'est pas celui de la saisie actuelle. */
    pricing: Boolean(request) && (pricing || answer?.request !== request),
    again: () => setRound((value) => value + 1),
  };
}

/** Le prix en grand, la distance, et chaque majoration. */
export function PriceView({
  quote,
  pricing,
  empty,
}: {
  quote: Draft | null;
  pricing: boolean;
  empty: { title: string; text: string };
}) {
  const { t, money, km } = useMoto();
  return (
    <div aria-live="polite" aria-busy={pricing}>
      {quote && quote.price !== null ? (
        <div className={pricing ? "opacity-60" : ""}>
          <p className="text-4xl font-bold tabular-nums tracking-tight">{money(quote.price, quote.currency)}</p>
          {quote.distanceKm !== null && (
            <p className="mt-1 text-[15px] text-muted">
              {t("distance-time", { km: km(quote.distanceKm), min: quote.durationMin ?? 0 })}
            </p>
          )}
          {quote.breakdown.length > 1 && (
            <dl className="mt-4 space-y-1.5 border-t border-line pt-4 text-[15px]">
              {quote.breakdown.map((line) => (
                <div key={line.kind} className="flex justify-between gap-4">
                  <dt className="text-muted">{t(`line-${line.kind}` as MotoKey)}</dt>
                  <dd className="tabular-nums">{money(line.amount, quote.currency)}</dd>
                </div>
              ))}
            </dl>
          )}
          {quote.distanceSource === "ESTIMATE" && <p className="mt-3 text-sm text-muted">{t("estimate")}</p>}
        </div>
      ) : (
        <>
          <p className="text-lg font-semibold">{pricing ? t("pricing") : empty.title}</p>
          {!pricing && <p className="mt-1 text-[15px] text-muted">{empty.text}</p>}
        </>
      )}
    </div>
  );
}

/**
 * Qui paie quoi sur une livraison d'e-commerçant : ce que le motard encaisse
 * chez le client, puis ce qui revient à la boutique.
 */
export function MerchantSplit({
  goods,
  price,
  closingFee,
  payer,
  currency,
  own,
}: {
  goods: number;
  /** `null` : pas encore calculé. */
  price: number | null;
  closingFee: number;
  payer: Payer;
  currency: string;
  /** L'e-commerçant lit ses propres comptes. */
  own: boolean;
}) {
  const { t, money } = useMoto();
  const charged = payer === "MERCHANT";
  const later = t("price-later");
  const collect = charged ? goods : price === null ? null : goods + price;
  const net = charged ? (price === null ? null : goods - price - closingFee) : goods - closingFee;
  const rows: [string, string, boolean?][] = [
    [t("split-collect"), collect === null ? later : money(collect, currency)],
    [t("split-goods"), money(goods, currency), true],
    [
      t(charged ? "split-fee-merchant" : "split-fee-client"),
      charged ? (price === null ? later : `− ${money(price, currency)}`) : t("split-not-deducted"),
    ],
    ...(closingFee > 0 ? [[t("closing-fee"), `− ${money(closingFee, currency)}`] as [string, string]] : []),
  ];
  return (
    <div aria-live="polite">
      <dl className="space-y-1.5 text-[15px]">
        {rows.map(([label, value, line]) => (
          <div key={label} className={`flex justify-between gap-4 ${line ? "border-t border-line pt-2.5" : ""}`}>
            <dt className="text-muted">{label}</dt>
            <dd className="text-right tabular-nums">{value}</dd>
          </div>
        ))}
        <div className="flex items-baseline justify-between gap-4 border-t border-line pt-2.5">
          <dt className="font-semibold">{t(net !== null && net < 0 ? (own ? "split-owe-own" : "split-owe") : own ? "split-net-own" : "split-net")}</dt>
          <dd className="text-right text-xl font-bold tabular-nums">{net === null ? later : money(Math.abs(net), currency)}</dd>
        </div>
      </dl>
    </div>
  );
}

/** Le payeur, et ce que ce choix change pour la boutique. */
export function PayerChoice({
  value,
  options,
  own,
  onChange,
}: {
  value: Payer;
  options: readonly Payer[];
  own: boolean;
  onChange: (payer: Payer) => void;
}) {
  const { t } = useMoto();
  const withMerchant = options.includes("MERCHANT");
  const label = (payer: Payer) =>
    payer === "MERCHANT" ? t(own ? "payer-you" : "pays-MERCHANT") : t(withMerchant ? "payer-client" : (`pays-${payer}` as MotoKey));
  return (
    <fieldset>
      <legend className="text-[15px] font-semibold">{t("who-pays")}</legend>
      <div className="mt-2 grid grid-cols-[repeat(auto-fit,minmax(min(100%,14rem),1fr))] gap-2">
        {options.map((payer) => (
          <label
            key={payer}
            className={`flex min-h-12 cursor-pointer items-start gap-3 rounded-lg border px-4 py-3 text-[15px] has-focus-visible:ring-2 has-focus-visible:ring-brand ${
              value === payer ? "border-brand bg-brand-soft font-semibold text-brand-dark" : "border-line bg-surface"
            }`}
          >
            <input
              type="radio"
              name="payer"
              value={payer}
              checked={value === payer}
              onChange={() => onChange(payer)}
              className="mt-1 size-4 shrink-0 accent-[var(--brand)]"
            />
            <span>
              {label(payer)}
              {withMerchant && (
                <span className="block text-sm font-normal text-muted">
                  {t(payer === "MERCHANT" ? (own ? "payer-you-hint" : "payer-merchant-hint") : own ? "payer-client-hint-own" : "payer-client-hint")}
                </span>
              )}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
