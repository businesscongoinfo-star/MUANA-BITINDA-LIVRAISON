"use client";

import { useActionState, useState } from "react";
import { adminText } from "@/lib/i18n/screens";
import { EMPTY_ACTION_STATE } from "@/lib/action-state";
import type { AdminSubscriptionView } from "@/lib/api";
import type { Locale } from "@mb/shared";
import { button, input } from "@/app/fournisseur/styles";
import {
  saveSubscriptionConfigAction,
  validateSubscriptionRowAction,
} from "./actions";

const label = "text-[11px] font-medium text-muted";
const CURRENCIES = ["USD", "EUR", "XAF", "XOF", "CDF", "NGN", "GHS", "KES"];

function RowActions({
  vendorId,
  pending,
  locale,
}: {
  vendorId: string;
  pending: boolean;
  locale: Locale;
}) {
  const text = adminText(locale);
  const [state, run, busy] = useActionState(validateSubscriptionRowAction, EMPTY_ACTION_STATE);
  if (!pending) {
    return <span className="text-[11px] text-muted">—</span>;
  }
  return (
    <div className="space-y-1">
      <div className="flex gap-1.5">
        <form action={run}>
          <input type="hidden" name="vendorId" value={vendorId} />
          <input type="hidden" name="action" value="validate" />
          <button type="submit" disabled={busy} className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2 py-1 text-[11px] font-medium text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50">
            {text("abonnement/valider")}
          </button>
        </form>
        <form action={run}>
          <input type="hidden" name="vendorId" value={vendorId} />
          <input type="hidden" name="action" value="reject" />
          <button type="submit" disabled={busy} className="rounded-lg border border-rose-500/40 bg-rose-500/15 px-2 py-1 text-[11px] font-medium text-rose-200 hover:bg-rose-500/25 disabled:opacity-50">
            {text("abonnement/refuser")}
          </button>
        </form>
      </div>
      {state.error && <p className="text-[10px] text-rose-300">{state.error}</p>}
      {state.ok && <p className="text-[10px] text-emerald-300">{state.ok}</p>}
    </div>
  );
}

export function SubscriptionAdmin({
  locale,
  view,
}: {
  locale: Locale;
  view: AdminSubscriptionView;
}) {
  const text = adminText(locale);
  const [state, save, saving] = useActionState(saveSubscriptionConfigAction, EMPTY_ACTION_STATE);
  const [amount, setAmount] = useState((view.config.amountCents / 100).toFixed(2));
  const [currency, setCurrency] = useState(view.config.currency);
  const [instructions, setInstructions] = useState(view.config.instructions);
  const [active, setActive] = useState(view.config.active);

  const due = view.shops.filter((shop) => shop.status === "ACTIVE").length;

  return (
    <div className="mt-4 space-y-4">
      {/* ------------------------------------------------- configuration */}
      <form
        action={() =>
          save({
            amountCents: Math.max(0, Math.round(Number(amount.replace(",", ".")) * 100)) || 0,
            currency,
            instructions,
            active,
          })
        }
        className="grid gap-3 rounded-xl border border-line bg-surface p-4 sm:grid-cols-2"
      >
        <h2 className="text-[13px] font-semibold sm:col-span-2">
          {text("abonnement/config-titre")}
        </h2>
        <label className="block">
          <span className={label}>{text("abonnement/montant")}</span>
          <input
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            inputMode="decimal"
            className={input}
          />
        </label>
        <label className="block">
          <span className={label}>{text("abonnement/devise")}</span>
          <select value={currency} onChange={(event) => setCurrency(event.target.value)} className={input}>
            {CURRENCIES.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </select>
        </label>
        <label className="block sm:col-span-2">
          <span className={label}>{text("abonnement/instructions")}</span>
          <textarea
            value={instructions}
            onChange={(event) => setInstructions(event.target.value)}
            rows={3}
            maxLength={600}
            className={input}
          />
        </label>
        <label className="flex items-center gap-2 text-[12px]">
          <input
            type="checkbox"
            checked={active}
            onChange={(event) => setActive(event.target.checked)}
            className="h-4 w-4 accent-emerald-500"
          />
          {text("abonnement/actif")}
        </label>
        <div className="flex items-center gap-3 sm:justify-end">
          {state.error && <p className="text-[11px] text-rose-300">{state.error}</p>}
          {state.ok && <p className="text-[11px] text-emerald-300">{state.ok}</p>}
          <button type="submit" disabled={saving} className={button}>
            {saving ? "…" : text("abonnement/enregistrer")}
          </button>
        </div>
      </form>

      {/* ------------------------------------------------------ boutiques */}
      <div className="overflow-x-auto rounded-xl border border-line bg-surface">
        <table className="w-full min-w-[640px] text-left text-[12px]">
          <thead className="border-b border-line text-[11px] text-muted">
            <tr>
              <th className="px-3 py-2 font-medium">{text("abonnement/boutique")}</th>
              <th className="px-3 py-2 font-medium">{text("abonnement/statut")}</th>
              <th className="px-3 py-2 font-medium">{text("abonnement/echance")}</th>
              <th className="px-3 py-2 font-medium">{text("abonnement/paiement")}</th>
            </tr>
          </thead>
          <tbody>
            {view.shops.map((shop) => (
              <tr key={shop.id} className="border-b border-line/60 last:border-0">
                <td className="px-3 py-2">
                  <p className="font-medium">{shop.name}</p>
                  <p className="text-[10px] text-muted">/{shop.slug}</p>
                </td>
                <td className="px-3 py-2">
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] ${
                      shop.status === "ACTIVE"
                        ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
                        : shop.status === "PENDING"
                          ? "border-amber-500/40 bg-amber-500/15 text-amber-200"
                          : "border-rose-500/40 bg-rose-500/15 text-rose-200"
                    }`}
                  >
                    {shop.status === "ACTIVE"
                      ? text("abonnement/etat-active")
                      : shop.status === "PENDING"
                        ? text("abonnement/etat-pending")
                        : text("abonnement/etat-suspended")}
                  </span>
                </td>
                <td className="px-3 py-2 text-muted">{shop.paidUntil ?? "—"}</td>
                <td className="px-3 py-2">
                  {shop.pending ? (
                    <div className="space-y-1">
                      <p className="text-[11px] text-amber-200">
                        {shop.pending.reference}
                      </p>
                      <RowActions vendorId={shop.id} pending locale={locale} />
                    </div>
                  ) : (
                    <RowActions vendorId={shop.id} pending={false} locale={locale} />
                  )}
                </td>
              </tr>
            ))}
            {view.shops.length === 0 && (
              <tr>
                <td colSpan={4} className="px-3 py-6 text-center text-muted">
              Aucune boutique pour l’instant.
                </td>
              </tr>
            )}
          </tbody>
        </table>
        <p className="border-t border-line px-3 py-2 text-[10px] text-muted">
          {due} boutique(s) ACTIVE(S) sur {view.shops.length}.
        </p>
      </div>
    </div>
  );
}
