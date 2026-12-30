"use client";

import { startTransition, useActionState, useState } from "react";
import { PayoutPill, RecipientFields, phoneText } from "@/components/payout-fields";
import { EMPTY_ACTION_STATE } from "@/lib/action-state";
import type { VendorWallet } from "@/lib/api";
import { useLocale } from "@/lib/i18n/client";
import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import { localeTag, shopMoney } from "@/lib/shop-format";
import { button, card, cardTitle, fieldLabel, input } from "../styles";
import { Notice } from "../ui";
import { withdraw } from "./actions";

/** Solde de la boutique, demande de retrait et historique. */
export function WalletClient({
  wallet,
  phone,
  holder,
}: {
  wallet: VendorWallet;
  phone: string;
  holder: string;
}) {
  const text = useAdminText();
  const locale = useLocale();
  const money = (francs: number) => shopMoney(francs * 100, "XAF", locale);
  const [state, action, busy] = useActionState(withdraw, EMPTY_ACTION_STATE);
  const canWithdraw = wallet.configured && wallet.available >= wallet.minimum;

  return (
    <div className="space-y-5">
      <section className={`${card} p-5 sm:p-6`}>
        <p className="text-sm text-muted">{text("portefeuille/disponible")}</p>
        <p className="mt-1 text-4xl font-bold tabular-nums tracking-tight">
          {money(wallet.available)}
        </p>
        <p className="mt-1 text-sm text-muted">{text("portefeuille/disponible-aide")}</p>
        <dl className="mt-5 grid gap-4 border-t border-line pt-4 sm:grid-cols-3">
          <div>
            <dt className="text-sm text-muted">{text("portefeuille/attente")}</dt>
            <dd className="mt-0.5 text-lg font-semibold tabular-nums">{money(wallet.pending)}</dd>
            <dd className="text-[13px] text-muted">{text("portefeuille/attente-aide")}</dd>
          </div>
          <div>
            <dt className="text-sm text-muted">{text("portefeuille/en-cours")}</dt>
            <dd className="mt-0.5 text-lg font-semibold tabular-nums">{money(wallet.inProgress)}</dd>
          </div>
          <div>
            <dt className="text-sm text-muted">{text("portefeuille/verse")}</dt>
            <dd className="mt-0.5 text-lg font-semibold tabular-nums">{money(wallet.paid)}</dd>
          </div>
        </dl>
      </section>

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
        <section className={`${card} p-5`}>
          <h2 className={cardTitle}>{text("portefeuille/retirer")}</h2>
          <div className="mt-3 space-y-4">
            {state.ok && <Notice tone="ok">{state.ok}</Notice>}
            {state.error && <Notice tone="danger">{state.error}</Notice>}
            {!wallet.configured ? (
              <Notice>{text("portefeuille/inactif")}</Notice>
            ) : canWithdraw ? (
              // Remonté après chaque demande : nouvelle clé, champs remis à zéro.
              <WithdrawForm
                key={wallet.items[0]?.id ?? "first"}
                action={action}
                busy={busy}
                wallet={wallet}
                phone={phone}
                holder={holder}
                minimum={money(wallet.minimum)}
              />
            ) : (
              !state.ok && <p className="text-sm text-muted">{text("portefeuille/rien")}</p>
            )}
          </div>
        </section>

        <section className={card}>
          <h2 className={`${cardTitle} px-5 pt-5`}>{text("portefeuille/historique")}</h2>
          {wallet.items.length === 0 ? (
            <p className="px-5 pb-5 pt-2 text-sm text-muted">{text("portefeuille/vide")}</p>
          ) : (
            <ul className="mt-2 divide-y divide-line">
              {wallet.items.map((item) => (
                <li key={item.id} className="flex items-start justify-between gap-3 px-5 py-3.5">
                  <div className="min-w-0">
                    <p className="font-semibold tabular-nums">{money(item.amount)}</p>
                    <p className="text-[13px] text-muted">
                      {phoneText(item.phone)},{" "}
                      {new Date(item.createdAt).toLocaleDateString(localeTag(locale), {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })}
                    </p>
                    {item.note && <p className="mt-1 text-[13px] text-danger">{item.note}</p>}
                  </div>
                  <PayoutPill status={item.status} vendor />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      <p className="max-w-2xl text-sm text-muted">{text("portefeuille/comptant")}</p>
    </div>
  );
}

function WithdrawForm({
  action,
  busy,
  wallet,
  phone,
  holder,
  minimum,
}: {
  action: (formData: FormData) => void;
  busy: boolean;
  wallet: VendorWallet;
  phone: string;
  holder: string;
  minimum: string;
}) {
  const text = useAdminText();
  const [amount, setAmount] = useState("");
  const [clientKey] = useState(() => crypto.randomUUID());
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
      <div>
        <label className="block">
          <span className={fieldLabel}>{text("portefeuille/montant")}</span>
          <input
            name="amount"
            value={amount}
            onChange={(event) => setAmount(event.target.value.replace(/\D/g, ""))}
            required
            inputMode="numeric"
            maxLength={8}
            className={`${input} tabular-nums`}
          />
        </label>
        <div className="mt-1 flex items-center justify-between gap-3 text-[13px] text-muted">
          <span>
            {text("portefeuille/minimum")} {minimum}
          </span>
          <button
            type="button"
            onClick={() => setAmount(String(wallet.available))}
            className="min-h-11 font-semibold text-foreground underline underline-offset-2"
          >
            {text("portefeuille/tout")}
          </button>
        </div>
      </div>
      <RecipientFields nameLabel={text("portefeuille/titulaire")} phone={phone} name={holder} />
      <button type="submit" disabled={busy} className={`${button} w-full sm:w-auto`}>
        {busy ? text("portefeuille/envoi") : text("portefeuille/envoyer")}
      </button>
    </form>
  );
}
