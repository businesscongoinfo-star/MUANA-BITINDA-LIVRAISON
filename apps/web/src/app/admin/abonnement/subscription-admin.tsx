"use client";

import { useActionState, useState } from "react";
import type { Locale } from "@mb/shared";
import { button, card, cardTitle, fieldLabel, ghost, input } from "@/app/fournisseur/styles";
import { Notice } from "@/app/fournisseur/ui";
import { EMPTY_ACTION_STATE } from "@/lib/action-state";
import type { AdminSubscriptionView } from "@/lib/api";
import { adminText } from "@/lib/i18n/screens";
import { localeTag } from "@/lib/shop-format";
import { saveSubscriptionConfigAction, validateSubscriptionRowAction } from "./actions";

const CURRENCIES = ["XAF", "XOF", "CDF", "NGN", "USD", "EUR"];

export function SubscriptionAdmin({
  locale,
  view,
}: {
  locale: Locale;
  view: AdminSubscriptionView;
}) {
  const text = adminText(locale);
  const [state, save, saving] = useActionState(saveSubscriptionConfigAction, EMPTY_ACTION_STATE);
  const [amount, setAmount] = useState(String(view.config.amountCents / 100).replace(".", ","));
  const [currency, setCurrency] = useState(view.config.currency);
  const [instructions, setInstructions] = useState(view.config.instructions);
  const [active, setActive] = useState(view.config.active);
  const [enforce, setEnforce] = useState(view.config.enforce);
  const [trialDays, setTrialDays] = useState(String(view.config.trialDays));
  const [graceDays, setGraceDays] = useState(String(view.config.graceDays));

  return (
    <div className="mt-5 space-y-5">
      <form
        action={() =>
          save({
            amountCents: Math.max(0, Math.round(Number(amount.replace(/\s/g, "").replace(",", ".")) * 100)) || 0,
            currency,
            instructions,
            active,
            enforce,
            trialDays: Math.min(365, Number(trialDays) || 0),
            graceDays: Math.min(60, Number(graceDays) || 0),
          })
        }
        className={`${card} grid gap-4 p-5 sm:grid-cols-2`}
      >
        <h2 className={`${cardTitle} sm:col-span-2`}>{text("abonnement/config-titre")}</h2>
        <label className="block">
          <span className={fieldLabel}>{text("abonnement/montant")}</span>
          <input
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            inputMode="decimal"
            maxLength={12}
            className={`${input} tabular-nums`}
          />
        </label>
        <label className="block">
          <span className={fieldLabel}>{text("abonnement/devise")}</span>
          <select value={currency} onChange={(event) => setCurrency(event.target.value)} className={input}>
            {[...new Set([...CURRENCIES, view.config.currency])].map((code) => (
              <option key={code}>{code}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className={fieldLabel}>{text("abonnement/essai")}</span>
          <input
            value={trialDays}
            onChange={(event) => setTrialDays(event.target.value.replace(/\D/g, ""))}
            inputMode="numeric"
            maxLength={3}
            className={`${input} tabular-nums`}
          />
        </label>
        <label className="block">
          <span className={fieldLabel}>{text("abonnement/delai")}</span>
          <input
            value={graceDays}
            onChange={(event) => setGraceDays(event.target.value.replace(/\D/g, ""))}
            inputMode="numeric"
            maxLength={2}
            className={`${input} tabular-nums`}
          />
        </label>
        <label className="block sm:col-span-2">
          <span className={fieldLabel}>{text("abonnement/instructions")}</span>
          <textarea
            value={instructions}
            onChange={(event) => setInstructions(event.target.value)}
            rows={3}
            maxLength={600}
            className={input}
          />
        </label>
        {(
          [
            [active, setActive, text("abonnement/actif"), text("abonnement/actif-aide")],
            [enforce, setEnforce, text("abonnement/fermer"), text("abonnement/fermer-aide")],
          ] as const
        ).map(([checked, set, label, help]) => (
          <label key={label} className="flex cursor-pointer items-start gap-3 sm:col-span-2">
            <input
              type="checkbox"
              checked={checked}
              onChange={(event) => set(event.target.checked)}
              className="mt-0.5 size-5 shrink-0 accent-[var(--brand)]"
            />
            <span>
              <span className="block text-[15px] font-medium">{label}</span>
              <span className="block text-sm text-muted">{help}</span>
            </span>
          </label>
        ))}
        <div className="space-y-3 sm:col-span-2">
          {state.error && <Notice tone="danger">{state.error}</Notice>}
          {state.ok && <Notice tone="ok">{state.ok}</Notice>}
          <button type="submit" disabled={saving} className={button}>
            {saving ? "…" : text("abonnement/enregistrer")}
          </button>
        </div>
      </form>

      <section className={card}>
        {view.shops.length === 0 ? (
          <p className="p-5 text-sm text-muted">{text("abonnement/vide")}</p>
        ) : (
          <ul className="divide-y divide-line">
            {view.shops.map((shop) => (
              <ShopRow key={shop.id} shop={shop} active={view.config.active} locale={locale} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function ShopRow({
  shop,
  active,
  locale,
}: {
  shop: AdminSubscriptionView["shops"][number];
  active: boolean;
  locale: Locale;
}) {
  const text = adminText(locale);
  const [state, run, busy] = useActionState(validateSubscriptionRowAction, EMPTY_ACTION_STATE);
  const late = active && shop.dueOn < new Date().toISOString().slice(0, 10);
  const [label, tone] =
    shop.status === "PENDING"
      ? [text("abonnement/etat-pending"), "bg-amber-500/15 text-warn"]
      : shop.status !== "ACTIVE"
        ? [text("abonnement/etat-suspended"), "bg-rose-500/15 text-danger"]
        : shop.blocked
          ? [text("abonnement/fermee"), "bg-rose-500/15 text-danger"]
          : late
            ? [text("abonnement/en-retard"), "bg-amber-500/15 text-warn"]
            : [text("abonnement/etat-active"), "bg-emerald-500/15 text-ok"];

  return (
    <li className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-4">
      <div className="min-w-0">
        <p className="font-semibold">{shop.name}</p>
        <p className="break-words text-sm text-muted">
          {active && (
            <>
              {text("abonnement/echance")}{" "}
              {new Date(`${shop.dueOn}T00:00:00Z`).toLocaleDateString(localeTag(locale), {
                dateStyle: "medium",
                timeZone: "UTC",
              })}
            </>
          )}
          {shop.pending && `. ${text("abonnement/paiement")} : ${shop.pending.reference}`}
        </p>
        {state.error && <p role="alert" className="mt-1 text-sm text-danger">{state.error}</p>}
        {state.ok && <p role="status" className="mt-1 text-sm text-ok">{state.ok}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className={`rounded-md px-2 py-1 text-xs font-semibold ${tone}`}>{label}</span>
        {shop.pending && (
          <form action={run} className="flex gap-2">
            <input type="hidden" name="vendorId" value={shop.id} />
            <button name="action" value="validate" disabled={busy} className={button}>
              {text("abonnement/valider")}
            </button>
            <button name="action" value="reject" disabled={busy} className={ghost}>
              {text("abonnement/refuser")}
            </button>
          </form>
        )}
      </div>
    </li>
  );
}
