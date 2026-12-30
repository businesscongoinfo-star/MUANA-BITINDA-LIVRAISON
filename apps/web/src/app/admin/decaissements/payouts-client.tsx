"use client";

import { startTransition, useActionState, useState } from "react";
import { button, card, cardTitle, fieldLabel, ghost, input } from "@/app/fournisseur/styles";
import { Notice } from "@/app/fournisseur/ui";
import {
  PayoutMethods,
  PayoutPill,
  RecipientFields,
  payoutTarget,
  type PayoutMethod,
} from "@/components/payout-fields";
import { EMPTY_ACTION_STATE } from "@/lib/action-state";
import type { Payout, PayoutsView } from "@/lib/api";
import { useLocale } from "@/lib/i18n/client";
import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import { localeTag, shopMoney } from "@/lib/shop-format";
import { decidePayout, preparePayout } from "./actions";

export function PayoutsClient({ view }: { view: PayoutsView }) {
  const text = useAdminText();
  const locale = useLocale();
  const money = (amount: number, currency = "XAF") => shopMoney(amount * 100, currency, locale);
  const [state, action, busy] = useActionState(preparePayout, EMPTY_ACTION_STATE);
  const waiting = view.items.filter((item) => item.status === "REQUESTED");

  return (
    <div className="mt-5 space-y-5">
      {!view.configured ? (
        <Notice>{text("decaissement/non-configure")}</Notice>
      ) : (
        !view.live && <Notice>{text("decaissement/test")}</Notice>
      )}

      <dl className={`${card} grid gap-4 p-5 sm:grid-cols-2`}>
        <div>
          <dt className="text-sm text-muted">{text("decaissement/solde")}</dt>
          <dd className="mt-0.5 text-2xl font-bold tabular-nums">
            {view.balance === null ? (
              <span className="text-base font-medium text-muted">
                {text("decaissement/solde-illisible")}
              </span>
            ) : (
              money(view.balance)
            )}
          </dd>
        </div>
        <div>
          <dt className="text-sm text-muted">{text("decaissement/a-valider")}</dt>
          <dd className="mt-0.5 text-2xl font-bold tabular-nums">
            {waiting.length === 0
              ? money(0)
              : [...new Set(waiting.map((item) => item.currency ?? "XAF"))].map((currency) => (
                  <span key={currency} className="block">
                    {money(
                      waiting
                        .filter((item) => (item.currency ?? "XAF") === currency)
                        .reduce((sum, item) => sum + item.amount, 0),
                      currency,
                    )}
                  </span>
                ))}
          </dd>
        </div>
      </dl>

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <section className={card}>
          <h2 className={`${cardTitle} px-5 pt-5`}>{text("decaissement/liste")}</h2>
          {view.items.length === 0 ? (
            <p className="px-5 pb-5 pt-2 text-sm text-muted">{text("decaissement/vide")}</p>
          ) : (
            <ul className="mt-2 divide-y divide-line">
              {view.items.map((item) => (
                <PayoutRow key={item.id} item={item} money={money} />
              ))}
            </ul>
          )}
        </section>

        <section className={`${card} p-5`}>
          <h2 className={cardTitle}>{text("decaissement/nouveau")}</h2>
          <div className="mt-3 space-y-4">
            {state.ok && <Notice tone="ok">{state.ok}</Notice>}
            {state.error && <Notice tone="danger">{state.error}</Notice>}
            <PrepareForm
              key={view.items[0]?.id ?? "first"}
              action={action}
              busy={busy}
              mobile={view.configured}
            />
          </div>
        </section>
      </div>
    </div>
  );
}

function PrepareForm({
  action,
  busy,
  mobile,
}: {
  action: (data: FormData) => void;
  busy: boolean;
  mobile: boolean;
}) {
  const text = useAdminText();
  const [clientKey] = useState(() => crypto.randomUUID());
  const [method, setMethod] = useState<PayoutMethod>(mobile ? "MOBILE" : "BANK");
  return (
    <form
      onSubmit={(event) => {
        // Envoi manuel : React viderait les champs après une erreur.
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        data.set("clientKey", clientKey);
        startTransition(() => action(data));
      }}
      className="space-y-4"
    >
      <PayoutMethods value={method} onChange={setMethod} mobile={mobile} />
      <div className="grid grid-cols-[minmax(0,1fr)_6.5rem] gap-3">
        <label className="block">
          <span className={fieldLabel}>{text("portefeuille/montant-simple")}</span>
          <input name="amount" required inputMode="numeric" maxLength={12} className={`${input} tabular-nums`} />
        </label>
        <label className="block">
          <span className={fieldLabel}>{text("change/devise")}</span>
          <select name="currency" className={input}>
            {(method === "MOBILE" ? ["XAF"] : ["XAF", "NGN", "XOF", "CDF", "USD", "EUR"]).map((code) => (
              <option key={code}>{code}</option>
            ))}
          </select>
        </label>
      </div>
      <RecipientFields method={method} nameLabel={text("decaissement/beneficiaire")} />
      <label className="block">
        <span className={fieldLabel}>{text("decaissement/motif")}</span>
        <input
          name="reason"
          required
          minLength={2}
          maxLength={200}
          placeholder={text("decaissement/motif-ex")}
          className={input}
        />
      </label>
      <button type="submit" disabled={busy} className={`${button} w-full sm:w-auto`}>
        {busy ? text("portefeuille/envoi") : text("decaissement/preparer")}
      </button>
    </form>
  );
}

function PayoutRow({ item, money }: { item: Payout; money: (amount: number, currency?: string) => string }) {
  const text = useAdminText();
  const locale = useLocale();
  const [state, action, busy] = useActionState(decidePayout, EMPTY_ACTION_STATE);
  const [step, setStep] = useState<"send" | "refuse" | null>(null);
  const waiting = item.status === "REQUESTED";
  const bank = item.method === "BANK";
  const open = item.status === "SENDING" || item.status === "PROCESSING";

  return (
    <li className="px-5 py-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-lg font-semibold tabular-nums">{money(item.amount, item.currency)}</p>
          <p className="text-sm">
            {item.recipientName}, {payoutTarget(item)}
            {!bank && (
              <span className="text-muted">
                {" "}
                ({item.operator === "MTN" ? "MTN MoMo" : "Airtel Money"})
              </span>
            )}
          </p>
          <p className="mt-0.5 text-[13px] text-muted">
            {item.reason},{" "}
            {new Date(item.createdAt).toLocaleString(localeTag(locale), {
              dateStyle: "medium",
              timeStyle: "short",
            })}
          </p>
          {(item.reviewedBy || Boolean(item.fee)) && (
            <p className="break-words text-[13px] text-muted">
              {item.reviewedBy && `${text("decaissement/par")} ${item.reviewedBy}`}
              {item.reviewedBy && item.fee ? ". " : ""}
              {item.fee ? `${text("decaissement/frais")} ${money(item.fee)}` : ""}
            </p>
          )}
        </div>
        <PayoutPill status={item.status} />
      </div>

      {item.bankReference && (
        <p className="mt-2 text-sm text-muted">
          {text("decaissement/reference")} {item.bankReference}
        </p>
      )}
      {item.note && <p className="mt-2 text-sm text-danger">{item.note}</p>}
      {item.status === "SENDING" && (
        <p className="mt-2 text-sm text-warn">{text("decaissement/perdue")}</p>
      )}
      {state.error && <p role="alert" className="mt-2 text-sm text-danger">{state.error}</p>}

      {(waiting || open) && (
        <form action={action} onSubmit={() => setStep(null)} className="mt-3">
          <input type="hidden" name="id" value={item.id} />
          {open && (
            <button name="step" value="check" disabled={busy} className={ghost}>
              {text("decaissement/verifier")}
            </button>
          )}
          {waiting && step === null && (
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={busy} onClick={() => setStep("send")} className={button}>
                {busy
                  ? text("portefeuille/envoi")
                  : text(bank ? "decaissement/virement-fait" : "decaissement/envoyer")}
              </button>
              <button type="button" disabled={busy} onClick={() => setStep("refuse")} className={ghost}>
                {text("decaissement/refuser")}
              </button>
            </div>
          )}
          {waiting && step !== null && (
            <div className="rounded-lg bg-surface-2 p-4">
              <input type="hidden" name="step" value={step === "send" && bank ? "settle" : step} />
              {step === "send" ? (
                <>
                  <p className="font-semibold">
                    {money(item.amount, item.currency)} → {payoutTarget(item)}
                  </p>
                  <p className="mt-1 text-sm text-muted">
                    {text(bank ? "decaissement/virement-aide" : "decaissement/confirmer-texte")}
                  </p>
                  {bank && (
                    <label className="mt-3 block">
                      <span className={fieldLabel}>{text("decaissement/virement-reference")}</span>
                      <input name="reference" required minLength={3} maxLength={80} className={input} />
                    </label>
                  )}
                </>
              ) : (
                <label className="block">
                  <span className={fieldLabel}>{text("decaissement/refuser-motif")}</span>
                  <input name="note" required minLength={2} maxLength={200} className={input} />
                </label>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="submit" className={button}>
                  {text(
                    step === "refuse"
                      ? "decaissement/confirmer-refus"
                      : bank
                        ? "decaissement/virement-fait"
                        : "decaissement/confirmer",
                  )}
                </button>
                <button type="button" onClick={() => setStep(null)} className={ghost}>
                  {text("decaissement/annuler")}
                </button>
              </div>
            </div>
          )}
        </form>
      )}
    </li>
  );
}
