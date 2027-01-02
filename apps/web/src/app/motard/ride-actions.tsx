"use client";

import { useState } from "react";
import { button, fieldLabel, ghost, input } from "@/app/fournisseur/styles";
import { Message } from "@/components/moto/bits";
import { useMoto, useSend } from "@/lib/moto/client";
import type { MotoKey } from "@/lib/moto/text";
import type { RiderRide } from "@/lib/moto/types";

const REASONS = ["absent", "refused", "address", "phone", "damaged"] as const;
const big = "min-h-14 w-full text-base";

/** L'étape suivante, en gros, et rien d'autre : on s'en sert à un feu rouge. */
export function RideActions({ ride, requireCode }: { ride: RiderRide; requireCode: boolean }) {
  const { t, money } = useMoto();
  const { busy, feedback, send } = useSend();
  const [form, setForm] = useState<"deliver" | "fail" | null>(null);
  const move = (body: Record<string, unknown>) => send(`rider/rides/${ride.id}/status`, { body });

  if (ride.status === "ASSIGNED") {
    return (
      <div className="space-y-3">
        {ride.payer === "SENDER" && ride.price !== null && ride.price > 0 && (
          <Message tone="warn">{t("collect-pickup", { amount: money(ride.price, ride.currency) })}</Message>
        )}
        <button type="button" disabled={busy} onClick={() => void move({ status: "PICKED_UP" })} className={`${button} ${big}`}>
          {t("do-pickup")}
        </button>
        {feedback && <Message tone={feedback.tone}>{feedback.text}</Message>}
      </div>
    );
  }
  if (ride.status !== "PICKED_UP") return null;

  const atDoor = ride.goodsAmount + (ride.payer === "RECIPIENT" ? (ride.price ?? 0) : 0);
  if (form === null) {
    return (
      <div className="space-y-3">
        {atDoor > 0 && <Message tone="warn">{t("collect-door", { amount: money(atDoor, ride.currency) })}</Message>}
        <button type="button" onClick={() => setForm("deliver")} className={`${button} ${big}`}>
          {t("do-deliver")}
        </button>
        <button type="button" onClick={() => setForm("fail")} className={`${ghost} w-full`}>
          {t("do-fail")}
        </button>
      </div>
    );
  }

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const read = (name: string) => String(data.get(name) ?? "").trim();
        void move(
          form === "deliver"
            ? {
                status: "DELIVERED",
                receivedBy: read("receivedBy") || null,
                ...(requireCode ? { code: read("code") } : {}),
                ...(ride.goodsAmount > 0 ? { goodsCollected: Number(read("goodsCollected")) } : {}),
              }
            : { status: "FAILED", reason: [read("reason"), read("more")].filter(Boolean).join(". ") },
        );
      }}
    >
      {form === "deliver" ? (
        <>
          {requireCode && (
            <label className="block">
              <span className={fieldLabel}>{t("code")}</span>
              <input name="code" required autoFocus inputMode="numeric" maxLength={8} autoComplete="off" className={`${input} text-2xl font-bold tabular-nums tracking-[0.2em]`} />
              <span className="mt-1 block text-sm text-muted">{t("code-ask")}</span>
            </label>
          )}
          <label className="block">
            <span className={fieldLabel}>{t("received-who")}</span>
            <input name="receivedBy" maxLength={120} defaultValue={ride.dropoff.contactName} className={input} />
          </label>
          {ride.goodsAmount > 0 && (
            <label className="block">
              <span className={fieldLabel}>{t("goods-collected", { currency: ride.currency })}</span>
              <input name="goodsCollected" type="number" required min={0} step="any" inputMode="decimal" defaultValue={ride.goodsAmount} className={`${input} tabular-nums`} />
              {ride.payer === "RECIPIENT" && ride.price ? (
                <span className="mt-1 block text-sm text-muted">{t("plus-ride", { amount: money(ride.price, ride.currency) })}</span>
              ) : null}
            </label>
          )}
        </>
      ) : (
        <>
          <label className="block">
            <span className={fieldLabel}>{t("reason")}</span>
            <select name="reason" required className={input}>
              {REASONS.map((reason) => (
                <option key={reason}>{t(`reason-${reason}` as MotoKey)}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className={fieldLabel}>{t("more")}</span>
            <input name="more" maxLength={300} className={input} />
          </label>
        </>
      )}
      {feedback && <Message tone={feedback.tone}>{feedback.text}</Message>}
      <button type="submit" disabled={busy} className={`${button} ${big}`}>
        {t(form === "deliver" ? "confirm-deliver" : "confirm-fail")}
      </button>
      <button type="button" onClick={() => setForm(null)} className={`${ghost} w-full`}>
        {t("back")}
      </button>
    </form>
  );
}
