"use client";

import { useState } from "react";
import { button, card, fieldLabel, input } from "@/app/fournisseur/styles";
import { Message } from "@/components/moto/bits";
import { useMoto, useSend } from "@/lib/moto/client";
import type { Merchant } from "@/lib/moto/types";
import { AddPerson, Field } from "../people-tools";

type City = { id: string; name: string };
const text = (form: FormData, name: string) => String(form.get(name) ?? "").trim() || null;
const number = (form: FormData, name: string) => (text(form, name) === null ? null : Number(text(form, name)));
const read = (form: FormData) => ({
  name: text(form, "name"),
  contactName: text(form, "contactName"),
  phone: text(form, "phone"),
  country: text(form, "country"),
  city: text(form, "city"),
  zoneId: text(form, "zoneId"),
  flatFee: number(form, "flatFee"),
  feePayer: text(form, "feePayer"),
  closing: form.get("closing") === "on",
  closingFee: number(form, "closingFee") ?? 0,
  note: text(form, "note"),
});

function Fields({ merchant, zones }: { merchant?: Merchant; zones: City[] }) {
  const { t } = useMoto();
  const [closing, setClosing] = useState(merchant?.closing ?? false);
  return (
    <>
      <Field name="name" label={t("business-name")} required minLength={2} maxLength={120} defaultValue={merchant?.name} />
      <Field name="contactName" label={t("contact-name")} required minLength={2} maxLength={120} defaultValue={merchant?.contactName} />
      <Field name="phone" type="tel" label={t("phone")} required minLength={6} maxLength={24} defaultValue={merchant?.phone} />
      {!merchant && <Field name="email" type="email" label={t("email")} required maxLength={160} hint={t("email-access")} />}
      <Field name="country" label={t("country")} maxLength={60} defaultValue={merchant?.country ?? ""} />
      <Field name="city" label={t("home-city")} maxLength={120} defaultValue={merchant?.city ?? ""} />
      <label className="block">
        <span className={fieldLabel}>{t("delivery-city")}</span>
        <select name="zoneId" defaultValue={merchant?.zoneId ?? zones[0]?.id ?? ""} className={input}>
          <option value="">{t("all-cities")}</option>
          {zones.map((zone) => <option key={zone.id} value={zone.id}>{zone.name}</option>)}
        </select>
        <span className="mt-1 block text-sm text-muted">{t("no-city-hint")}</span>
      </label>
      <label className="block">
        <span className={fieldLabel}>{t("who-pays")}</span>
        <select name="feePayer" defaultValue={merchant?.feePayer ?? "RECIPIENT"} className={input}>
          <option value="RECIPIENT">{t("pays-RECIPIENT")}</option>
          <option value="MERCHANT">{t("pays-MERCHANT")}</option>
        </select>
      </label>
      <Field name="flatFee" type="number" label={t("flat-fee")} hint={t("flat-fee-hint")} min={0} step="any" inputMode="decimal" defaultValue={merchant?.flatFee ?? ""} />
      <div>
        <label className="flex min-h-11 items-center gap-3 text-[15px]">
          <input type="checkbox" name="closing" checked={closing} onChange={(event) => setClosing(event.target.checked)} className="size-5 accent-[var(--brand)]" />
          {t("closing-on")}
        </label>
        <p className="text-sm text-muted">{t("closing-on-hint")}</p>
      </div>
      {closing && <Field name="closingFee" type="number" label={t("closing-fee-each")} min={0} step="any" inputMode="decimal" defaultValue={merchant?.closingFee ?? ""} />}
      <Field name="note" label={t("team-note")} maxLength={600} defaultValue={merchant?.note ?? ""} wide />
    </>
  );
}

export function AddMerchant({ zones }: { zones: City[] }) {
  const { t } = useMoto();
  return (
    <AddPerson path="team/merchants" label={t("add-merchant")} read={(form) => ({ ...read(form), email: text(form, "email") })}>
      <Fields zones={zones} />
    </AddPerson>
  );
}

export function EditMerchant({ merchant, zones }: { merchant: Merchant; zones: City[] }) {
  const { t } = useMoto();
  const { busy, feedback, send } = useSend();
  return (
    <form
      className={`${card} p-5`}
      onSubmit={(event) => {
        event.preventDefault();
        void send(`team/merchants/${merchant.id}`, { method: "PATCH", body: read(new FormData(event.currentTarget)), done: t("saved") });
      }}
    >
      <h2 className="text-lg normal-case">{t("account-terms")}</h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-2"><Fields merchant={merchant} zones={zones} /></div>
      {feedback && <div className="mt-4"><Message tone={feedback.tone}>{feedback.text}</Message></div>}
      <button type="submit" disabled={busy} className={`${button} mt-4`}>{t("save")}</button>
    </form>
  );
}
