"use client";

import { button, card, fieldLabel, input } from "@/app/fournisseur/styles";
import { Message } from "@/components/moto/bits";
import { useMoto, useSend } from "@/lib/moto/client";
import type { MotoSettings } from "@/lib/moto/types";
import { Field } from "../people-tools";

const lines = (value: FormDataEntryValue | null) =>
  String(value ?? "").split(/[\n,;]+/).map((item) => item.trim()).filter(Boolean);

/** Commission, alertes de l'équipe, code de remise et retraits. */
export function RulesForm({ settings, editable }: { settings: MotoSettings; editable: boolean }) {
  const { t } = useMoto();
  const { busy, feedback, send } = useSend();
  const check = (name: "requireCode" | "smsCustomers" | "instantPayouts", label: string, hint: string) => (
    <label className="flex items-start gap-3 py-2 text-[15px]">
      <input type="checkbox" name={name} defaultChecked={settings[name]} className="mt-0.5 size-5 shrink-0 accent-[var(--brand)]" />
      <span>{label}<span className="block text-sm text-muted">{hint}</span></span>
    </label>
  );
  return (
    <form
      className={`${card} p-5 sm:p-6`}
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        void send("team/settings", {
          method: "PATCH",
          done: t("saved"),
          body: {
            riderPercent: Number(form.get("riderPercent")),
            notifyEmails: lines(form.get("notifyEmails")),
            notifyPhones: lines(form.get("notifyPhones")),
            requireCode: form.get("requireCode") === "on",
            smsCustomers: form.get("smsCustomers") === "on",
            instantPayouts: form.get("instantPayouts") === "on",
            instantLimit: Math.round(Number(form.get("instantLimit")) || 0),
          },
        });
      }}
    >
      <fieldset disabled={!editable} className="space-y-7">
        <div>
          <h2 className="text-lg normal-case">{t("commission")}</h2>
          <div className="mt-3 max-w-xs">
            <Field name="riderPercent" type="number" label={t("usual-percent")} hint={t("usual-percent-hint")} required min={0} max={100} step="any" defaultValue={settings.riderPercent} />
          </div>
        </div>
        <div>
          <h2 className="text-lg normal-case">{t("new-orders")}</h2>
          <p className="mt-1 text-sm text-muted">{t("new-orders-text")}</p>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className={fieldLabel}>{t("notify-emails")}</span>
              <textarea name="notifyEmails" rows={3} defaultValue={settings.notifyEmails.join("\n")} className={input} />
            </label>
            <label className="block">
              <span className={fieldLabel}>{t("notify-phones")}</span>
              <textarea name="notifyPhones" rows={3} defaultValue={settings.notifyPhones.join("\n")} className={input} />
            </label>
          </div>
          <p className="mt-1 text-sm text-muted">{t("one-per-line")}</p>
        </div>
        <div>
          <h2 className="text-lg normal-case">{t("delivery-rules")}</h2>
          <div className="mt-2">
            {check("requireCode", t("rule-code"), t("rule-code-hint"))}
            {check("smsCustomers", t("rule-sms"), t("rule-sms-hint"))}
          </div>
        </div>
        <div>
          <h2 className="text-lg normal-case">{t("withdrawals")}</h2>
          <div className="mt-2">{check("instantPayouts", t("rule-instant"), t("rule-instant-hint"))}</div>
          <div className="mt-2 max-w-xs">
            <Field name="instantLimit" type="number" label={t("instant-limit")} min={0} max={10_000_000} step={1} defaultValue={settings.instantLimit} />
          </div>
        </div>
      </fieldset>
      {feedback && <div className="mt-5"><Message tone={feedback.tone}>{feedback.text}</Message></div>}
      {editable && <button type="submit" disabled={busy} className={`${button} mt-6`}>{t("save-rules")}</button>}
    </form>
  );
}
