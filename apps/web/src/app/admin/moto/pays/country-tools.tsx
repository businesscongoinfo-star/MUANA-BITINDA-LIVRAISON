"use client";

import { useState } from "react";
import { button, card, ghost } from "@/app/fournisseur/styles";
import { Message } from "@/components/moto/bits";
import { useMoto, useSend } from "@/lib/moto/client";
import type { ServiceCountry } from "@/lib/moto/types";
import { CountryField } from "../country-field";
import { Field } from "../people-tools";

const numbers = (form: FormData) => {
  const read = (name: string) => String(form.get(name) ?? "").trim() || null;
  return { phone: read("phone"), whatsapp: read("whatsapp") };
};

/** Numéros montrés aux clients de ce pays, ou retrait du pays. */
export function CountryContact({ code, countries }: { code: string; countries: ServiceCountry[] }) {
  const { t } = useMoto();
  const { busy, feedback, send } = useSend();
  const declared = countries.find((item) => item.code === code);
  const others = countries.filter((item) => item.code !== code);
  return (
    <details className="group mt-5">
      <summary className={`${ghost} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>{t("country-contact")}</summary>
      <form
        className="mt-2 space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          const next = { code, ...numbers(new FormData(event.currentTarget)) };
          void send("team/settings", {
            method: "PATCH",
            done: t("saved"),
            body: { countries: declared ? countries.map((item) => (item.code === code ? next : item)) : [...countries, next] },
          });
        }}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field name="phone" type="tel" label={t("phone")} minLength={6} maxLength={24} defaultValue={declared?.phone ?? ""} />
          <Field name="whatsapp" type="tel" label="WhatsApp" minLength={6} maxLength={24} defaultValue={declared?.whatsapp ?? ""} />
        </div>
        <p className="text-sm text-muted">{t("country-contact-hint")}</p>
        {feedback && <Message tone={feedback.tone}>{feedback.text}</Message>}
        <div className="flex flex-wrap gap-2">
          <button type="submit" disabled={busy} className={ghost}>{t("save")}</button>
          {declared && (
            <button type="button" disabled={busy} className={`${ghost} text-danger`} onClick={() => void send("team/settings", { method: "PATCH", body: { countries: others } })}>
              {t("remove-country")}
            </button>
          )}
        </div>
      </form>
    </details>
  );
}

export function AddCountry({ countries }: { countries: ServiceCountry[] }) {
  const { t } = useMoto();
  const { busy, feedback, send } = useSend();
  const [round, setRound] = useState(0);
  return (
    <form
      key={round}
      className={`${card} p-5`}
      onSubmit={async (event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const next = { code: String(form.get("code")), ...numbers(form) };
        if (await send("team/settings", { method: "PATCH", body: { countries: [...countries, next] }, done: t("saved") })) setRound(round + 1);
      }}
    >
      <h2 className="text-lg normal-case">{t("add-country")}</h2>
      <p className="mt-1 text-sm text-muted">{t("add-country-hint")}</p>
      <div className="mt-4 grid items-end gap-4 sm:grid-cols-3">
        <CountryField name="code" label={t("country")} required defaultValue="" hide={countries.map((item) => item.code)} />
        <Field name="phone" type="tel" label={t("phone")} minLength={6} maxLength={24} />
        <Field name="whatsapp" type="tel" label="WhatsApp" minLength={6} maxLength={24} />
      </div>
      {feedback && <div className="mt-4"><Message tone={feedback.tone}>{feedback.text}</Message></div>}
      <button type="submit" disabled={busy} className={`${button} mt-5`}>{t("add-country")}</button>
    </form>
  );
}
