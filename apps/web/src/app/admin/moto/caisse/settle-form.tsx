"use client";

import Link from "next/link";
import { useState } from "react";
import { button, fieldLabel, ghost, input } from "@/app/fournisseur/styles";
import { Message } from "@/components/moto/bits";
import { useMoto, useSend } from "@/lib/moto/client";
import type { Due } from "@/lib/moto/types";

const round = (value: number) => Math.round(value * 100) / 100;

/**
 * Régler une personne : les livraisons cochées font le montant.
 *
 * Par défaut l'argent va sur son portefeuille, d'où elle le retire elle-même ;
 * on peut aussi payer de la main à la main et garder la référence.
 */
export function SettleForm({ due, since, superAdmin }: { due: Due; since: string; superAdmin: boolean }) {
  const { t, money, date } = useMoto();
  const { busy, feedback, send } = useSend();
  const isRider = due.kind === "RIDER";
  const [open, setOpen] = useState(false);
  const [off, setOff] = useState<Set<string>>(new Set());
  const [toWallet, setToWallet] = useState(true);
  const [adjustment, setAdjustment] = useState("");
  const [paid, setPaid] = useState<string | null>(null);
  const lines = due.rides.filter((ride) => !off.has(ride.id));
  const sum = (pick: (ride: Due["rides"][number]) => number) => round(lines.reduce((total, ride) => total + pick(ride), 0));
  const cash = sum((ride) => ride.cash);
  const earnings = sum((ride) => ride.earning);
  const goods = sum((ride) => ride.goods);
  const fees = sum((ride) => (ride.payer === "MERCHANT" ? ride.price : 0));
  const closing = sum((ride) => ride.closingFee);
  const extra = Number(adjustment) || 0;
  const net = round(isRider ? cash - earnings + extra : goods - fees - closing + extra);
  const credit = isRider ? round(earnings + extra) : net;
  // Vers le portefeuille, le motard remet tout l'encaissé et touche sa part à part.
  const expected = toWallet && isRider ? cash : net;
  const given = paid === null ? expected : Number(paid) || 0;
  // Les frais d'un e-commerçant peuvent se prendre sur son portefeuille ; l'API en vérifie le solde.
  const taken = !isRider && credit < 0;
  const blocked = toWallet && isRider && credit < 0;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h3 className="text-lg font-bold">{due.partyName}</h3>
          <p className="text-sm text-muted">{t("due-since", { n: due.rides.length, date: since })}</p>
        </div>
        <p className="text-right">
          <span className="block text-2xl font-bold tabular-nums">{money(due.expected, due.currency)}</span>
          <span className="text-sm text-muted">{t(isRider ? "he-hands-over" : "we-pay")}</span>
        </p>
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={open ? ghost : button}>
          {t(open ? "close" : "settle")}
        </button>
      </div>

      {open && (
        <form
          className="mt-5 grid gap-6 border-t border-line pt-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            const read = (name: string) => String(form.get(name) ?? "").trim() || null;
            void send("team/settlements", {
              body: {
                kind: due.kind,
                partyId: due.partyId,
                currency: due.currency,
                rideIds: lines.map((ride) => ride.id),
                paid: given,
                toWallet,
                adjustment: extra,
                adjustmentLabel: read("adjustmentLabel"),
                method: read("method"),
                reference: read("reference"),
                note: read("note"),
              },
            });
          }}
        >
          <fieldset className="min-w-0">
            <legend className={fieldLabel}>{t("rides")}</legend>
            <ul className="mt-2 max-h-96 divide-y divide-line overflow-y-auto rounded-lg border border-line">
              {due.rides.map((ride) => (
                <li key={ride.id} className="flex items-center gap-3 px-3 py-2">
                  <label className="flex min-h-11 min-w-0 flex-1 items-center gap-3 text-[15px]">
                    <input
                      type="checkbox"
                      checked={!off.has(ride.id)}
                      onChange={() => {
                        const next = new Set(off);
                        if (!next.delete(ride.id)) next.add(ride.id);
                        setOff(next);
                        setPaid(null);
                      }}
                      className="size-5 shrink-0 accent-[var(--brand)]"
                    />
                    <span className="min-w-0">
                      <span className="block font-medium tabular-nums">{ride.reference}</span>
                      <span className="text-sm text-muted">{date(ride.day)}</span>
                    </span>
                  </label>
                  <span className="text-right text-sm tabular-nums">
                    <span className="block font-semibold">{money(isRider ? ride.cash : ride.goods, due.currency)}</span>
                    <span className="text-muted">
                      {isRider
                        ? t("share-of", { amount: money(ride.earning, due.currency) })
                        : t("fees-of", { amount: money((ride.payer === "MERCHANT" ? ride.price : 0) + ride.closingFee, due.currency) })}
                    </span>
                  </span>
                  <Link href={`/admin/moto/courses/${ride.id}`} className="inline-flex min-h-11 items-center px-1 text-sm text-brand-dark underline underline-offset-4">{t("see")}</Link>
                </li>
              ))}
            </ul>
          </fieldset>

          <div className="min-w-0 space-y-4">
            <dl className="space-y-1.5 text-[15px]">
              {(isRider
                ? [[t("collected"), cash], [t("rider-commission"), -earnings]]
                : [[t("goods-in"), goods], [t("fees-yours"), -fees], [t("closing-fees"), -closing]]
              )
                .filter(([, value], index) => index === 0 || value !== 0)
                .map(([label, value]) => (
                  <div key={String(label)} className="flex justify-between gap-4">
                    <dt className="text-muted">{label}</dt>
                    <dd className="tabular-nums">{money(Number(value), due.currency)}</dd>
                  </div>
                ))}
            </dl>
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className={fieldLabel}>{t("adjustment")}</span>
                <input type="number" step="any" inputMode="decimal" value={adjustment} max={toWallet && !superAdmin ? 0 : undefined} onChange={(event) => { setAdjustment(event.target.value); setPaid(null); }} className={`${input} tabular-nums`} />
              </label>
              <label className="block">
                <span className={fieldLabel}>{t("reason")}</span>
                <input name="adjustmentLabel" maxLength={160} required={extra !== 0} className={input} />
              </label>
            </div>
            <label className={`flex cursor-pointer items-start gap-3 rounded-lg border px-4 py-3 ${toWallet ? "border-brand bg-brand-soft" : "border-line"}`}>
              <input type="checkbox" checked={toWallet} onChange={(event) => { setToWallet(event.target.checked); setPaid(null); }} className="mt-0.5 size-5 shrink-0 accent-[var(--brand)]" />
              <span className="text-[15px]">
                <span className="block font-semibold">{taken ? t("from-wallet", { amount: money(-credit, due.currency) }) : t("to-wallet", { amount: money(Math.max(0, credit), due.currency) })}</span>
                <span className="block text-sm text-muted">{t(taken ? "from-wallet-text" : isRider ? "to-wallet-rider" : "to-wallet-merchant")}</span>
              </span>
            </label>
            {(isRider || !toWallet) && (
              <label className="block">
                <span className={fieldLabel}>{t(isRider ? "received-from-rider" : "paid-amount", { currency: due.currency })}</span>
                <input type="number" step="any" inputMode="decimal" required value={paid ?? String(expected)} onChange={(event) => setPaid(event.target.value)} className={`${input} text-lg font-bold tabular-nums`} />
                {given !== expected && <span className="mt-1 block text-sm text-warn">{t("gap", { amount: money(round(given - expected), due.currency) })}</span>}
              </label>
            )}
            {!toWallet && (
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className={fieldLabel}>{t("method")}</span>
                  <input name="method" maxLength={60} list="moto-methods" className={input} />
                  <datalist id="moto-methods">
                    <option value={t("method-cash")} />
                    <option value="MTN MoMo" />
                    <option value="Airtel Money" />
                    <option value={t("method-bank")} />
                  </datalist>
                </label>
                <label className="block">
                  <span className={fieldLabel}>{t("payment-ref")}</span>
                  <input name="reference" maxLength={120} className={input} />
                </label>
              </div>
            )}
            <label className="block">
              <span className={fieldLabel}>{t("note")}</span>
              <input name="note" maxLength={400} className={input} />
            </label>
            {blocked && <Message tone="warn">{t("wallet-negative")}</Message>}
            {feedback && <Message tone={feedback.tone}>{feedback.text}</Message>}
            <button type="submit" disabled={busy || lines.length === 0 || blocked} className={`${button} min-h-13 w-full text-base`}>
              {t(isRider ? "confirm-closing" : "confirm-payment")}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

export function CancelSettlement({ id }: { id: string }) {
  const { t } = useMoto();
  const { busy, feedback, send } = useSend();
  const [asking, setAsking] = useState(false);
  return (
    <div>
      {asking ? (
        <span role="group" aria-label={t("cancel-closing")} className="flex gap-2">
          <button type="button" autoFocus disabled={busy} onClick={() => void send(`team/settlements/${id}/cancel`)} className="inline-flex min-h-11 items-center rounded-lg bg-[#b3261e] px-4 text-sm font-semibold text-white disabled:opacity-60">
            {t("cancel-closing")}
          </button>
          <button type="button" onClick={() => setAsking(false)} className={ghost}>{t("back")}</button>
        </span>
      ) : (
        <button type="button" onClick={() => setAsking(true)} className={`${ghost} text-danger`}>{t("cancel-short")}</button>
      )}
      {feedback && <div className="mt-2"><Message tone={feedback.tone}>{feedback.text}</Message></div>}
    </div>
  );
}
