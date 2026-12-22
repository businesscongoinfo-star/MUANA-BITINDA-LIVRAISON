"use client";

import { useActionState } from "react";
import { adminText } from "@/lib/i18n/screens";
import { EMPTY_ACTION_STATE } from "@/lib/action-state";
import { paySubscription } from "../actions";
import { button, input } from "../ui";
import type { Locale } from "@mb/shared";
import type { VendorSubscriptionView } from "@/lib/api";

const label = "text-[11px] font-medium text-muted";

/**
 * Abonnement manuel de la boutique : montant et instructions viennent de la
 * direction, le vendeur dépose sa référence, l'admin valide. Zéro
 * passerelle.
 */
export function SubscriptionCard({
  locale,
  view,
}: {
  locale: Locale;
  view: VendorSubscriptionView;
}) {
  const text = adminText(locale);
  const [state, pay, paying] = useActionState(paySubscription, EMPTY_ACTION_STATE);
  const amount = (view.config.amountCents / 100).toLocaleString(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  const badge =
    view.status === "current"
      ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
      : view.status === "pending"
        ? "border-amber-500/40 bg-amber-500/15 text-amber-200"
        : "border-rose-500/40 bg-rose-500/15 text-rose-200";
  const badgeText =
    view.status === "current"
      ? text("fournisseur/abonnement-a-jour")
      : view.status === "pending"
        ? text("fournisseur/abonnement-en-attente")
        : text("fournisseur/abonnement-a-regler");

  return (
    <section className="space-y-3 rounded-xl border border-line bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[13px] font-semibold">{text("fournisseur/abonnement-titre")}</h2>
        <span className={`rounded-full border px-2.5 py-0.5 text-[10px] font-medium ${badge}`}>
          {badgeText}
        </span>
      </div>

      {view.status === "current" && view.paidUntil && (
        <p className="text-[12px] text-emerald-200">
          {text("fournisseur/abonnement-valide-jusqu")} <strong>{view.paidUntil}</strong>
        </p>
      )}

      {view.status === "pending" && view.pending && (
        <p className="text-[12px] text-amber-200">
          {text("fournisseur/abonnement-attente-ref")}{" "}
          <strong>{view.pending.reference}</strong>
        </p>
      )}

      {view.config.instructions && view.status !== "current" && (
        <div className="rounded-lg border border-line bg-surface-2 p-3">
          <p className={label}>{text("fournisseur/abonnement-comment-payer")}</p>
          <p className="mt-1 whitespace-pre-line text-[11px] text-muted">
            {view.config.instructions}
          </p>
        </div>
      )}

      {view.status === "due" && (
        <form action={pay} className="flex flex-wrap items-end gap-3">
          <div>
            <p className={label}>{text("fournisseur/abonnement-montant")}</p>
            <p className="text-lg font-semibold text-brand">
              {amount} <span className="text-[12px] font-medium">{view.config.currency}</span>
            </p>
          </div>
          <label className="min-w-[200px] flex-1">
            <span className={label}>{text("fournisseur/abonnement-reference")}</span>
            <input
              name="reference"
              required
              minLength={2}
              maxLength={80}
              placeholder={text("fournisseur/abonnement-reference-ph")}
              className={input}
            />
          </label>
          <button type="submit" disabled={paying} className={button}>
            {paying ? "…" : text("fournisseur/abonnement-envoyer")}
          </button>
        </form>
      )}

      {state.error && <p className="text-[11px] text-rose-300">{state.error}</p>}
      {state.ok && <p className="text-[11px] text-emerald-300">{state.ok}</p>}

      {view.history && view.history.length > 0 && (
        <div>
          <p className={label}>{text("fournisseur/abonnement-historique")}</p>
          <ul className="mt-1 space-y-0.5">
            {view.history.slice(0, 3).map((entry) => (
              <li key={`${entry.at}-${entry.reference}`} className="text-[11px] text-muted">
                {entry.reference} → {text("fournisseur/abonnement-valide-jusqu")}{" "}
                {entry.paidUntil}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
