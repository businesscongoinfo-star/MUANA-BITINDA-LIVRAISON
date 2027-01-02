"use client";

import { useState } from "react";
import { button, card, fieldLabel, input } from "@/app/fournisseur/styles";
import { PayoutMethods, PayoutPill, RecipientFields, payoutTarget } from "@/components/payout-fields";
import { Message } from "@/components/moto/bits";
import { useMoto, useSend } from "@/lib/moto/client";
import type { PartnerWallet } from "@/lib/moto/types";

/** Portefeuille : ce que l'on peut retirer, le retrait, et tout ce qui a bougé. */
export function WalletView({
  space,
  wallet,
  phone,
  holder,
}: {
  space: "rider" | "merchant";
  wallet: PartnerWallet;
  phone: string;
  holder: string;
}) {
  const { t, money, moment } = useMoto();
  const [currency, setCurrency] = useState(wallet.balances[0]?.currency ?? "XAF");
  const [done, setDone] = useState<string | null>(null);
  const balance = wallet.balances.find((row) => row.currency === currency) ?? wallet.balances[0];
  const mobile = wallet.configured && balance.currency === "XAF" && balance.available >= wallet.minimum;
  const moves = [
    ...wallet.credits.map((row) => ({ ...row, kind: "in" as const })),
    ...wallet.payouts.map((row) => ({ ...row, currency: row.currency ?? "XAF", kind: "out" as const })),
  ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:items-start">
      <div className="space-y-5">
        <section className="rounded-2xl bg-[#0a2a1f] p-6 text-white sm:p-7">
          {wallet.balances.length > 1 && (
            <div role="group" aria-label={t("currency")} className="mb-5 flex flex-wrap gap-2">
              {wallet.balances.map((row) => (
                <button
                  key={row.currency}
                  type="button"
                  aria-pressed={row === balance}
                  onClick={() => setCurrency(row.currency)}
                  className={`min-h-11 rounded-lg border px-4 text-sm font-semibold ${row === balance ? "border-brand bg-white/10" : "border-white/30"}`}
                >
                  {row.currency}
                </button>
              ))}
            </div>
          )}
          <p className="text-[15px] text-white/80">{t("wallet-available")}</p>
          <p className="mt-1 text-4xl font-bold tabular-nums tracking-tight sm:text-5xl">{money(balance.available, balance.currency)}</p>
          <dl className="mt-6 flex flex-wrap gap-x-10 gap-y-3 border-t border-white/15 pt-4">
            <div>
              <dt className="text-sm text-white/75">{t("wallet-progress")}</dt>
              <dd className="text-lg font-semibold tabular-nums">{money(balance.inProgress, balance.currency)}</dd>
            </div>
            <div>
              <dt className="text-sm text-white/75">{t("wallet-paid")}</dt>
              <dd className="text-lg font-semibold tabular-nums">{money(balance.paid, balance.currency)}</dd>
            </div>
          </dl>
        </section>

        <section className={`${card} p-5 sm:p-6`}>
          <h2 className="text-lg normal-case">{t("withdraw")}</h2>
          <div className="mt-3 space-y-4">
            {done && <Message tone="ok">{done}</Message>}
            {balance.available > 0 ? (
              <WithdrawForm
                key={`${wallet.payouts[0]?.id ?? "first"}-${balance.currency}`}
                space={space}
                wallet={wallet}
                balance={balance}
                mobile={mobile}
                phone={phone}
                holder={holder}
                onDone={setDone}
              />
            ) : (
              !done && <p className="text-[15px] leading-relaxed text-muted">{t("wallet-empty")}</p>
            )}
          </div>
        </section>
      </div>

      <section className={card}>
        <h2 className="px-5 pt-5 text-lg normal-case">{t("wallet-moves")}</h2>
        {moves.length === 0 ? (
          <p className="px-5 pb-5 pt-2 text-[15px] text-muted">{t("wallet-no-moves")}</p>
        ) : (
          <ul className="mt-2 divide-y divide-line">
            {moves.map((row) => (
              <li key={`${row.kind}-${row.id}`} className="flex items-start justify-between gap-4 px-5 py-3.5">
                <div className="min-w-0">
                  <p className="text-[15px] font-medium">
                    {row.kind === "in"
                      ? (row.amount < 0 ? t("fees-taken") : row.rides > 0 ? t("credit-rides", { n: row.rides }) : row.label)
                      : t("debit", { to: payoutTarget(row) })}
                  </p>
                  <p className="text-sm text-muted">
                    {moment(row.createdAt)}
                    {row.kind === "in" ? `, ${row.number}` : row.bankReference ? `, ${row.bankReference}` : ""}
                  </p>
                  {row.kind === "out" && row.note && <p className="mt-1 text-sm text-danger">{row.note}</p>}
                </div>
                <div className="shrink-0 text-right">
                  <p className={`font-bold tabular-nums ${row.kind === "in" && row.amount >= 0 ? "text-ok" : ""}`}>
                    {row.kind === "in" && row.amount >= 0 ? "+" : "−"} {money(Math.abs(row.amount), row.currency)}
                  </p>
                  {row.kind === "out" && <div className="mt-1.5"><PayoutPill status={row.status} vendor /></div>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function WithdrawForm({
  space,
  wallet,
  balance,
  mobile,
  phone,
  holder,
  onDone,
}: {
  space: "rider" | "merchant";
  wallet: PartnerWallet;
  balance: PartnerWallet["balances"][number];
  mobile: boolean;
  phone: string;
  holder: string;
  onDone: (text: string | null) => void;
}) {
  const { t, money } = useMoto();
  const { busy, feedback, send } = useSend();
  const [method, setMethod] = useState<"MOBILE" | "BANK">(mobile ? "MOBILE" : "BANK");
  const [amount, setAmount] = useState("");
  const [clientKey] = useState(() => crypto.randomUUID());
  const instant = method === "MOBILE" && wallet.instantLimit > 0;

  return (
    <form
      className="space-y-4"
      onSubmit={async (event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const read = (name: string) => String(form.get(name) ?? "").trim();
        onDone(null);
        const after = await send<PartnerWallet>(`${space}/wallet/payouts`, {
          body: {
            amount: Number(amount),
            currency: balance.currency,
            method,
            recipientName: read("recipientName"),
            clientKey,
            ...(method === "MOBILE"
              ? { phone: read("phone"), operator: read("operator") }
              : { bankName: read("bankName"), accountNumber: read("accountNumber") }),
          },
        });
        const status = after?.payouts[0]?.status;
        if (status) onDone(t(status === "PAID" ? "withdraw-paid" : status === "REQUESTED" ? "withdraw-requested" : "withdraw-sent"));
      }}
    >
      <PayoutMethods value={method} onChange={setMethod} mobile={mobile} />
      {!wallet.configured && <p className="text-sm text-muted">{t("mobile-off")}</p>}
      <div>
        <label className="block">
          <span className={fieldLabel}>{t("amount-in", { currency: balance.currency })}</span>
          <input
            name="amount"
            value={amount}
            onChange={(event) => setAmount(event.target.value.replace(/\D/g, ""))}
            required
            inputMode="numeric"
            maxLength={9}
            className={`${input} text-xl font-bold tabular-nums`}
          />
        </label>
        <button
          type="button"
          onClick={() => setAmount(String(Math.floor(balance.available)))}
          className="min-h-11 text-sm font-medium text-brand-dark underline-offset-4 hover:underline"
        >
          {t("withdraw-all", { amount: money(Math.floor(balance.available), balance.currency) })}
        </button>
      </div>
      <RecipientFields key={method} method={method} nameLabel={t("account-holder")} phone={phone} name={holder} />
      <p className="text-sm text-muted">
        {instant ? t("instant-note", { amount: money(wallet.instantLimit, "XAF") }) : t("review-note")}
      </p>
      {feedback && <Message tone={feedback.tone}>{feedback.text}</Message>}
      <button type="submit" disabled={busy || !Number(amount)} className={`${button} min-h-13 w-full text-base`}>
        {Number(amount) > 0 ? t("withdraw-amount", { amount: money(Number(amount), balance.currency) }) : t("withdraw")}
      </button>
    </form>
  );
}
