"use client";

import { useState } from "react";
import { button, card, fieldLabel, ghost, input } from "@/app/fournisseur/styles";
import { Message } from "@/components/moto/bits";
import { flag } from "@/lib/flag";
import { useMoto, useSend } from "@/lib/moto/client";
import type { Areas, Candidate, Manager } from "@/lib/moto/types";
import { CountryField } from "../country-field";
import { Access, Field } from "../people-tools";

export type AreaChoice = { code: string; zones: { id: string; name: string }[] };
type Created = Manager & { initialPassword: string | null };

const NOWHERE: Areas = { countries: [], zoneIds: [] };
const isEmpty = (areas: Areas) => areas.countries.length + areas.zoneIds.length === 0;
const toggled = (list: string[], item: string) => (list.includes(item) ? list.filter((other) => other !== item) : [...list, item]);

/** Un pays entier, ou certaines de ses villes. Cocher le pays rend ses villes inutiles. */
function AreaPicker({ areas, value, onChange }: { areas: AreaChoice[]; value: Areas; onChange: (next: Areas) => void }) {
  const { t, country } = useMoto();
  const extra = value.countries.filter((code) => !areas.some((item) => item.code === code));
  const rows = [...areas, ...extra.map((code) => ({ code, zones: [] }))];
  const box = "mt-0.5 size-5 shrink-0 accent-[var(--brand)]";
  return (
    <div>
      <div className="divide-y divide-line rounded-lg border border-line px-4">
        {rows.map(({ code, zones }) => {
          const whole = value.countries.includes(code);
          return (
            <fieldset key={code} className="grid gap-x-6 py-3 sm:grid-cols-[minmax(0,13rem)_minmax(0,1fr)]">
              <legend className="contents">
                <span className="flex items-center gap-2 py-1.5 text-[15px] font-semibold"><span aria-hidden>{flag(code)}</span>{country(code)}</span>
              </legend>
              <div>
                <label className="flex min-h-10 items-center gap-3 text-[15px]">
                  <input
                    type="checkbox"
                    className={box}
                    checked={whole}
                    onChange={() =>
                      onChange({
                        countries: toggled(value.countries, code),
                        zoneIds: value.zoneIds.filter((id) => !zones.some((zone) => zone.id === id)),
                      })
                    }
                  />
                  {t("whole-country")}
                </label>
                {!whole &&
                  zones.map((zone) => (
                    <label key={zone.id} className="flex min-h-10 items-center gap-3 text-[15px]">
                      <input type="checkbox" className={box} checked={value.zoneIds.includes(zone.id)} onChange={() => onChange({ ...value, zoneIds: toggled(value.zoneIds, zone.id) })} />
                      {zone.name}
                    </label>
                  ))}
              </div>
            </fieldset>
          );
        })}
      </div>
      <div className="mt-3 max-w-sm">
        <CountryField
          label={t("other-country")}
          hide={rows.map((row) => row.code)}
          value=""
          onChange={(event) => event.target.value && onChange({ ...value, countries: [...value.countries, event.target.value] })}
        />
      </div>
    </div>
  );
}

/** Nomination : une personne de l'équipe, ou quelqu'un de nouveau qui reçoit ses accès. */
export function Appoint({ areas, candidates }: { areas: AreaChoice[]; candidates: Candidate[] }) {
  const { t } = useMoto();
  const { busy, feedback, setFeedback, send } = useSend();
  const [open, setOpen] = useState(false);
  const [known, setKnown] = useState(false);
  const [where, setWhere] = useState<Areas>(NOWHERE);
  const [done, setDone] = useState<Created | null>(null);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isEmpty(where)) return setFeedback({ tone: "danger", text: t("areas-needed") });
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim() || undefined;
    const answer = await send<Created>("team/managers", {
      body: known ? { memberId: text("memberId"), ...where } : { fullName: text("fullName"), email: text("email"), phone: text("phone"), ...where },
    });
    if (!answer) return;
    setDone(answer);
    setOpen(false);
    setWhere(NOWHERE);
    setKnown(false);
  }

  return (
    <div className="space-y-4">
      {done && (
        <>
          <Message tone="ok">{t("appoint-done", { name: done.name })}</Message>
          {done.initialPassword && <Access created={done} onClose={() => setDone(null)} />}
        </>
      )}
      {open ? (
        <form className={`${card} space-y-6 p-5 sm:p-6`} onSubmit={submit}>
          <h2 className="text-lg normal-case">{t("appoint")}</h2>
          <fieldset>
            <legend className={fieldLabel}>{t("appoint-who")}</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {[false, true].map((value) => (
                <label
                  key={String(value)}
                  className={`inline-flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg border px-4 text-[15px] has-focus-visible:outline-2 has-focus-visible:outline-brand ${known === value ? "border-brand bg-brand-soft font-semibold text-brand-dark" : "border-line"}`}
                >
                  <input type="radio" name="known" checked={known === value} onChange={() => setKnown(value)} className="size-4 accent-[var(--brand)]" />
                  {t(value ? "appoint-member" : "appoint-new")}
                </label>
              ))}
            </div>
            {known ? (
              <label className="mt-4 block max-w-xl">
                <span className={fieldLabel}>{t("full-name")}</span>
                <select name="memberId" required defaultValue="" className={input}>
                  <option value="" disabled>{t("appoint-choose")}</option>
                  {candidates.map((item) => <option key={item.id} value={item.id}>{item.name} ({item.role})</option>)}
                </select>
                <span className="mt-1 block text-sm text-muted">{t("appoint-member-hint")}</span>
              </label>
            ) : (
              <div className="mt-4 grid gap-4 sm:grid-cols-3">
                <Field name="fullName" label={t("full-name")} required minLength={2} maxLength={120} />
                <Field name="email" type="email" label={t("email")} required maxLength={160} hint={t("email-access")} />
                <Field name="phone" type="tel" label={t("phone")} minLength={6} maxLength={24} />
              </div>
            )}
          </fieldset>
          <div>
            <p className={fieldLabel}>{t("appoint-where")}</p>
            <div className="mt-2"><AreaPicker areas={areas} value={where} onChange={setWhere} /></div>
          </div>
          {feedback && <Message tone={feedback.tone}>{feedback.text}</Message>}
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={busy} className={button}>{t("appoint")}</button>
            <button type="button" onClick={() => setOpen(false)} className={ghost}>{t("back")}</button>
          </div>
        </form>
      ) : (
        <button type="button" onClick={() => { setDone(null); setOpen(true); }} className={button}>{t("appoint")}</button>
      )}
    </div>
  );
}

export function ManagerCard({ manager, here, areas, superAdmin }: { manager: Manager; here: string; areas: AreaChoice[]; superAdmin: boolean }) {
  const { t } = useMoto();
  const { busy, feedback, setFeedback, send } = useSend();
  const [mode, setMode] = useState<"change" | "end" | null>(null);
  const [where, setWhere] = useState(manager.areas);
  const [access, setAccess] = useState<{ email: string; initialPassword: string | null } | null>(null);
  const cities = areas.find((item) => item.code === here)?.zones.filter((zone) => manager.areas.zoneIds.includes(zone.id)) ?? [];
  const initials = manager.name.split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("");
  const path = `team/managers/${manager.id}`;
  return (
    <div className="space-y-3">
      <div className="flex gap-3.5">
        <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-full bg-brand-soft text-sm font-bold text-brand-dark">{initials}</span>
        <div className="min-w-0 text-[15px]">
          <p className="font-semibold">{manager.name}</p>
          <p className="text-muted">{manager.areas.countries.includes(here) ? t("whole-country-short") : cities.map((zone) => zone.name).join(", ")}</p>
          <p className="mt-1 flex flex-wrap gap-x-4 text-sm">
            {manager.phone && <a href={`tel:${manager.phone.replace(/[^\d+]/g, "")}`} className="py-1 tabular-nums underline-offset-4 hover:underline">{manager.phone}</a>}
            {manager.email && <a href={`mailto:${manager.email}`} className="break-all py-1 underline-offset-4 hover:underline">{manager.email}</a>}
          </p>
        </div>
      </div>
      {superAdmin && mode === null && (
        <div className="flex flex-wrap gap-2">
          <button type="button" className={ghost} onClick={() => { setWhere(manager.areas); setMode("change"); }}>{t("change-area")}</button>
          <button
            type="button"
            disabled={busy}
            className={ghost}
            onClick={async () => setAccess(await send(`${path}/access`, { refresh: false }))}
          >
            {t("new-password")}
          </button>
          <button type="button" className={`${ghost} text-danger`} onClick={() => setMode("end")}>{t("end-mission")}</button>
        </div>
      )}
      {mode === "change" && (
        <form
          className="space-y-4"
          onSubmit={async (event) => {
            event.preventDefault();
            if (isEmpty(where)) return setFeedback({ tone: "danger", text: t("areas-needed") });
            if (await send(path, { method: "PATCH", body: where, done: t("saved") })) setMode(null);
          }}
        >
          <AreaPicker areas={areas} value={where} onChange={setWhere} />
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={busy} className={button}>{t("save-area")}</button>
            <button type="button" onClick={() => setMode(null)} className={ghost}>{t("back")}</button>
          </div>
        </form>
      )}
      {mode === "end" && (
        <div role="group" aria-label={t("end-mission")}>
          <p className="text-[15px]">{t("end-mission-sure", { name: manager.name })}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" autoFocus disabled={busy} onClick={() => void send(path, { method: "DELETE" })} className="inline-flex min-h-11 items-center rounded-lg bg-[#b3261e] px-4 text-sm font-semibold text-white disabled:opacity-60">{t("end-mission-yes")}</button>
            <button type="button" onClick={() => setMode(null)} className={ghost}>{t("back")}</button>
          </div>
        </div>
      )}
      {feedback && <Message tone={feedback.tone}>{feedback.text}</Message>}
      {access && <Access created={access} onClose={() => setAccess(null)} />}
    </div>
  );
}
