"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { Locale } from "@mb/shared";
import { getOrderPaymentStatus, type OrderPayment, type ShopSettings } from "@/lib/api";
import type { Dictionary } from "@/lib/i18n";
import { removeFromCart } from "@/lib/shop-cart";
import { shopMoney } from "@/lib/shop-format";

type ShopText = Dictionary["shop"];
type Summary = { reference: string; phone: string; totalCents: number; currency: string };

export type Outcome =
  | { kind: "queued" }
  | ({ kind: "ok"; paid: boolean } & Summary)
  | ({
      kind: "pending";
      ids: string[];
      message: string | null;
      ussd: string | null;
      payment?: OrderPayment | null;
    } & Summary)
  | ({ kind: "failed"; ids: string[] } & Summary);

/**
 * Ce qui s'est passé après « Commander » : la référence à garder, ou ce qui
 * reste à faire. Présenté comme le talon d'un bordereau, parce que c'est ce
 * qu'on montre au guichet.
 */
export function OrderOutcome({
  outcome,
  locale,
  t,
  settings,
  onChange,
}: {
  outcome: Outcome;
  locale: Locale;
  t: ShopText;
  settings: ShopSettings | null;
  onChange: (next: Outcome | null) => void;
}) {
  const [copied, setCopied] = useState(false);

  // Demande Mobile Money partie : on interroge le serveur jusqu'à la réponse.
  useEffect(() => {
    if (outcome.kind !== "pending") return;
    let cancelled = false;
    const { ids, reference, phone, totalCents, currency } = outcome;
    const summary = { reference, phone, totalCents, currency };
    const check = async () => {
      try {
        const { paymentStatus } = await getOrderPaymentStatus(reference, phone);
        if (cancelled) return;
        if (paymentStatus === "PAID") {
          removeFromCart(ids);
          onChange({ kind: "ok", paid: true, ...summary });
        } else if (paymentStatus === "FAILED" || paymentStatus === "EXPIRED") {
          onChange({ kind: "failed", ids, ...summary });
        }
      } catch {
        // Réseau coupé : le prochain tour réessaiera.
      }
    };
    const timer = window.setInterval(() => void check(), 5000);
    void check();
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [outcome, onChange]);

  const payUrl = outcome.kind === "pending" ? (outcome.payment?.url ?? null) : null;
  // Le client compare ce montant à celui de son téléphone : dans sa devise.
  const due = outcome.kind === "pending" ? outcome.payment : null;
  const title = {
    queued: t.queuedTitle,
    ok: t.successTitle,
    pending: payUrl ? t.payHostedTitle : t.payPendingTitle,
    failed: t.payFailedTitle,
  }[outcome.kind];
  const text = {
    queued: t.queuedText,
    ok: settings?.confirmationMessage || t.phoneHint,
    pending: payUrl ? t.payHostedText : t.payPendingText,
    failed: t.payFailedText,
  }[outcome.kind];

  return (
    <div className="mx-auto max-w-xl py-6">
      <div className="waybill">
        <div className="p-6 sm:p-8" role="status">
          <h1 className="text-2xl normal-case">{title}</h1>
          <p className="mt-2 text-[15px] leading-relaxed text-muted">{text}</p>
          {outcome.kind === "pending" && (
            <>
              {outcome.message && <p className="mt-3 text-[15px]">{outcome.message}</p>}
              {outcome.ussd && (
                <p className="mt-3 text-[15px]">
                  {t.payUssd} : <strong className="font-mono text-lg">{outcome.ussd}</strong>
                </p>
              )}
              {payUrl && (
                <a
                  href={payUrl}
                  className="shop-button mt-5 inline-flex h-12 items-center rounded-lg px-6 font-semibold"
                >
                  {t.payHostedOpen}
                </a>
              )}
              <p className="mt-4 flex items-center gap-3 text-sm font-medium">
                <span aria-hidden className="size-2.5 animate-pulse rounded-full bg-brand" />
                {t.waitingPayment}
              </p>
            </>
          )}
        </div>

        {outcome.kind !== "queued" && (
          <>
            <div className="waybill__tear" aria-hidden />
            <div className="p-6 sm:p-8">
              <dl className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
                <div>
                  <dt className="text-sm text-muted">{t.reference}</dt>
                  <dd className="mt-1 text-2xl font-bold tabular-nums tracking-tight">
                    {outcome.reference}
                  </dd>
                </div>
                <div className="sm:text-right">
                  <dt className="text-sm text-muted">
                    {outcome.kind === "ok"
                      ? outcome.paid
                        ? t.pay_PAID
                        : t.pay_COD
                      : t.total}
                  </dt>
                  <dd className="mt-1 text-xl font-bold tabular-nums">
                    {due
                      ? shopMoney(due.amount * 100, due.currency, locale)
                      : shopMoney(outcome.totalCents, outcome.currency, locale)}
                  </dd>
                </div>
              </dl>
              <p className="mt-4 text-sm text-muted">
                {outcome.kind === "pending" ? t.payLaterCheck : t.ticketKeep}
              </p>
            </div>
          </>
        )}
      </div>

      <div className="mt-6 flex flex-wrap gap-3">
        {outcome.kind === "failed" ? (
          <button
            type="button"
            onClick={() => onChange(null)}
            className="shop-button h-12 rounded-lg px-6 font-semibold"
          >
            {t.payRetry}
          </button>
        ) : outcome.kind !== "queued" ? (
          <Link
            href={`/boutique/suivi?reference=${encodeURIComponent(outcome.reference)}`}
            className="shop-button inline-flex h-12 items-center rounded-lg px-6 font-semibold"
          >
            {t.trackThis}
          </Link>
        ) : null}
        {outcome.kind !== "queued" && (
          <button
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(outcome.reference);
                setCopied(true);
                window.setTimeout(() => setCopied(false), 2000);
              } catch {
                // Presse-papiers refusé : la référence reste sélectionnable.
              }
            }}
            className="h-12 rounded-lg border border-line px-5 font-semibold hover:border-foreground"
          >
            <span role="status">{copied ? t.copied : t.copyRef}</span>
          </button>
        )}
        {outcome.kind === "pending" && (
          <button
            type="button"
            onClick={() => onChange(null)}
            className="h-12 px-2 font-semibold underline underline-offset-4"
          >
            {t.backToCart}
          </button>
        )}
        <Link
          href="/boutique"
          className="inline-flex h-12 items-center px-2 font-semibold underline underline-offset-4"
        >
          {t.continueShopping}
        </Link>
      </div>
    </div>
  );
}
