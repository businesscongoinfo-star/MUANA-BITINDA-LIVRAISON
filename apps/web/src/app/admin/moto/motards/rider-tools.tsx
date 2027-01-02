"use client";

import Link from "next/link";
import { useState } from "react";
import { button, card, fieldLabel, ghost, input } from "@/app/fournisseur/styles";
import { Message } from "@/components/moto/bits";
import { telHref } from "@/lib/contact";
import { useMoto, useSend } from "@/lib/moto/client";
import type { Rider } from "@/lib/moto/types";
import { AddPerson, Field, PersonActions, TransferForm } from "../people-tools";

type City = { id: string; name: string };
const text = (form: FormData, name: string) => String(form.get(name) ?? "").trim() || null;
const number = (form: FormData, name: string) => (text(form, name) === null ? null : Number(text(form, name)));
const read = (form: FormData) => ({
  name: text(form, "name"),
  phone: text(form, "phone"),
  plate: text(form, "plate"),
  zoneId: text(form, "zoneId"),
  percent: number(form, "percent"),
});

function Fields({ rider, zones, usual }: { rider?: Rider; zones: City[]; usual: number }) {
  const { t } = useMoto();
  return (
    <>
      <Field name="name" label={t("full-name")} required minLength={2} maxLength={120} defaultValue={rider?.name} />
      <Field name="phone" type="tel" label={t("phone")} required minLength={6} maxLength={24} defaultValue={rider?.phone} />
      {!rider && <Field name="email" type="email" label={t("email")} required maxLength={160} hint={t("email-access")} />}
      <Field name="plate" label={t("plate")} maxLength={40} defaultValue={rider?.plate ?? ""} />
      <label className="block">
        <span className={fieldLabel}>{t("city")}</span>
        <select name="zoneId" defaultValue={rider?.zoneId ?? ""} className={input}>
          <option value="">{t("all-cities")}</option>
          {zones.map((zone) => <option key={zone.id} value={zone.id}>{zone.name}</option>)}
        </select>
        <span className="mt-1 block text-sm text-muted">{t("no-city-hint")}</span>
      </label>
      <Field name="percent" type="number" label={t("rider-percent")} hint={t("rider-percent-hint", { n: usual })} min={0} max={100} step="any" inputMode="decimal" defaultValue={rider?.percent ?? ""} />
    </>
  );
}

export function AddRider({ zones, usual }: { zones: City[]; usual: number }) {
  const { t } = useMoto();
  return (
    <AddPerson path="team/riders" label={t("add-rider")} read={(form) => ({ ...read(form), email: text(form, "email") })}>
      <Fields zones={zones} usual={usual} />
    </AddPerson>
  );
}

export function RiderCard({ rider, zones, usual, superAdmin, figures, currency }: {
  rider: Rider;
  zones: City[];
  usual: number;
  superAdmin: boolean;
  figures: [string, string][];
  currency: string;
}) {
  const { t } = useMoto();
  const { busy, feedback, send } = useSend();
  const [open, setOpen] = useState<"edit" | "transfer" | null>(null);
  return (
    <article className={`${card} p-5`}>
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h2 className="flex flex-wrap items-center gap-2.5 text-lg normal-case">
            {rider.name}
            <span className={`rounded-md px-2 py-1 text-[13px] font-semibold ${!rider.active ? "bg-rose-500/15 text-danger" : rider.available ? "bg-emerald-500/15 text-ok" : "bg-surface-2 text-muted"}`}>
              {t(!rider.active ? "blocked" : rider.available ? "available" : "paused")}
            </span>
          </h2>
          <p className="mt-1 text-[15px] text-muted">
            <a href={telHref(rider.phone)} className="font-medium text-brand-dark underline-offset-4 hover:underline">{rider.phone}</a>, {rider.email}
            {rider.plate && `, ${rider.plate}`}
          </p>
        </div>
        <p className="text-right">
          <span className="block text-2xl font-bold tabular-nums">{rider.effectivePercent} %</span>
          <span className="text-sm text-muted">{t("commission")}</span>
        </p>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 border-t border-line pt-4 lg:grid-cols-4">
        {figures.map(([label, value]) => (
          <div key={label}>
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-4 flex flex-wrap gap-2">
        <Link href={`/admin/moto/courses?motard=${rider.id}&periode=30`} className={ghost}>{t("his-rides")}</Link>
        {superAdmin && (
          <>
            <button type="button" aria-expanded={open === "edit"} onClick={() => setOpen(open === "edit" ? null : "edit")} className={ghost}>{t("manage")}</button>
            <button type="button" aria-expanded={open === "transfer"} onClick={() => setOpen(open === "transfer" ? null : "transfer")} className={ghost}>{t("credit-wallet")}</button>
          </>
        )}
      </div>
      {open === "edit" && (
        <div className="mt-5 space-y-6 border-t border-line pt-5">
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void send(`team/riders/${rider.id}`, { method: "PATCH", body: read(new FormData(event.currentTarget)), done: t("saved") });
            }}
          >
            <div className="grid gap-4 sm:grid-cols-2"><Fields rider={rider} zones={zones} usual={usual} /></div>
            {feedback && <div className="mt-4"><Message tone={feedback.tone}>{feedback.text}</Message></div>}
            <button type="submit" disabled={busy} className={`${button} mt-4`}>{t("save")}</button>
          </form>
          <PersonActions path={`team/riders/${rider.id}`} active={rider.active} />
        </div>
      )}
      {open === "transfer" && (
        <div className="mt-5 border-t border-line pt-5">
          <TransferForm kind="RIDER" partyId={rider.id} currency={currency} />
        </div>
      )}
    </article>
  );
}
