"use client";

import { useState } from "react";
import { button, card, fieldLabel, ghost, input } from "@/app/fournisseur/styles";
import { AddressField, nameOf, type Spot } from "@/components/moto/address-field";
import { Message } from "@/components/moto/bits";
import { RideMap } from "@/components/moto/map";
import { useMoto, useSend } from "@/lib/moto/client";
import type { Point, Zone } from "@/lib/moto/types";
import { CountryField } from "../country-field";
import { Field } from "../people-tools";

/** Villes proposées d'office. Seuls la carte et les paliers de distance sont préremplis : les prix restent à la direction. */
type City = { name: string; country: string; currency: string; center: Point };
const CITIES: City[] = [
  { name: "Brazzaville", country: "CG", currency: "XAF", center: { lat: -4.2634, lng: 15.2429 } },
  { name: "Pointe-Noire", country: "CG", currency: "XAF", center: { lat: -4.7974, lng: 11.8503 } },
  { name: "Kinshasa", country: "CD", currency: "CDF", center: { lat: -4.325, lng: 15.3222 } },
  { name: "Lubumbashi", country: "CD", currency: "CDF", center: { lat: -11.6647, lng: 27.4794 } },
  { name: "Luanda", country: "AO", currency: "AOA", center: { lat: -8.8383, lng: 13.2344 } },
  { name: "Douala", country: "CM", currency: "XAF", center: { lat: 4.0511, lng: 9.7043 } },
  { name: "Yaoundé", country: "CM", currency: "XAF", center: { lat: 3.8667, lng: 11.5167 } },
  { name: "Libreville", country: "GA", currency: "XAF", center: { lat: 0.3901, lng: 9.4544 } },
  { name: "Port-Gentil", country: "GA", currency: "XAF", center: { lat: -0.7193, lng: 8.7815 } },
];
const STEPS = ["3", "6", "10", "15"];

export function Zones({ zones, editable, country }: {
  zones: Zone[];
  editable: boolean;
  /** Pays choisi dans « Pays et responsables » : le formulaire s'ouvre dessus. */
  country?: string;
}) {
  const { t, money, km, country: countryOf } = useMoto();
  const [open, setOpen] = useState<string | null>(country ? "new" : null);
  const left = CITIES.filter(({ name }) => !zones.some((zone) => zone.name.toLowerCase() === name.toLowerCase()));
  const [city, setCity] = useState<City | undefined>(() => left.find((item) => item.country === country));
  return (
    <section>
      <h2 className="text-xl normal-case">{t("cities-rates")}</h2>
      {zones.length === 0 && open !== "new" && <p className={`${card} mt-3 p-5 text-[15px] leading-relaxed text-muted`}>{t("no-zones-yet")}</p>}
      <ul className="mt-3 space-y-4">
        {zones.map((zone) => (
          <li key={zone.id} className={`${card} p-5`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="flex items-center gap-2.5 text-lg font-bold">
                  {zone.name}
                  <span className={`rounded-md px-2 py-1 text-[13px] font-semibold ${zone.active ? "bg-emerald-500/15 text-ok" : "bg-surface-2 text-muted"}`}>{t(zone.active ? "open-online" : "closed-online")}</span>
                </h3>
                <p className="text-sm text-muted">{zone.country ? `${countryOf(zone.country)}, ` : ""}{zone.depot.address}, {t("around", { km: km(zone.radiusKm) })}</p>
              </div>
              {editable && (
                <button type="button" aria-expanded={open === zone.id} onClick={() => setOpen(open === zone.id ? null : zone.id)} className={ghost}>
                  {t(open === zone.id ? "close" : "edit")}
                </button>
              )}
            </div>
            {open === zone.id ? (
              <ZoneForm zone={zone} onDone={() => setOpen(null)} />
            ) : (
              <dl className="mt-4 flex flex-wrap gap-x-8 gap-y-2 border-t border-line pt-4 text-[15px]">
                {zone.tiers.map((tier, index) => (
                  <div key={tier.upToKm}>
                    <dt className="text-sm text-muted">{index === 0 ? t("rate-first", { km: km(tier.upToKm) }) : t("rate-next", { from: km(zone.tiers[index - 1].upToKm), km: km(tier.upToKm) })}</dt>
                    <dd className="font-semibold tabular-nums">{money(tier.price, zone.currency)}</dd>
                  </div>
                ))}
                <div>
                  <dt className="text-sm text-muted">{t("rate-extra")}</dt>
                  <dd className="font-semibold tabular-nums">{money(zone.extraPerKm, zone.currency)}</dd>
                </div>
              </dl>
            )}
          </li>
        ))}
      </ul>
      {editable &&
        (open === "new" ? (
          <div className={`${card} mt-4 p-5`}>
            <h3 className="text-lg font-bold">{t("new-city")}</h3>
            {left.length > 0 && (
              <div role="group" aria-label={t("city-start")} className="mt-3 flex flex-wrap items-center gap-2 text-[15px]">
                <span className="text-muted">{t("city-start")}</span>
                {left.map((item) => (
                  <button key={item.name} type="button" aria-pressed={city === item} onClick={() => setCity(item)} className={`${ghost} ${city === item ? "border-brand bg-brand-soft text-brand-dark" : ""}`}>
                    {item.name}
                  </button>
                ))}
              </div>
            )}
            <ZoneForm key={city?.name ?? ""} city={city} country={country} onDone={() => setOpen(null)} />
          </div>
        ) : (
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" onClick={() => { setCity(left[0]); setOpen("new"); }} className={button}>{t("new-city")}</button>
            {zones.some((zone) => zone.active) && <a href="/course-moto" target="_blank" className={ghost}>{t("see-order-page")}</a>}
          </div>
        ))}
    </section>
  );
}

function ZoneForm({ zone, city, country, onDone }: { zone?: Zone; city?: City; country?: string; onDone: () => void }) {
  const { t, locale } = useMoto();
  const { busy, feedback, setFeedback, send } = useSend();
  const center = zone?.depot ?? city?.center ?? CITIES[0].center;
  const [depot, setDepot] = useState<Spot>({
    address: zone?.depot.address ?? "",
    details: "",
    point: zone ? { lat: zone.depot.lat, lng: zone.depot.lng } : null,
  });
  const [tiers, setTiers] = useState(
    zone ? zone.tiers.map((tier) => ({ upToKm: String(tier.upToKm), price: String(tier.price) })) : STEPS.map((upToKm) => ({ upToKm, price: "" })),
  );
  const [asking, setAsking] = useState(false);
  const amount = (name: string, label: string, value?: number, hint?: string) => (
    <Field name={name} type="number" label={label} hint={hint} min={0} step="any" inputMode="decimal" defaultValue={value ?? 0} />
  );
  return (
    <form
      className="mt-5 space-y-7 border-t border-line pt-5"
      onSubmit={async (event) => {
        event.preventDefault();
        if (!depot.point) return setFeedback({ tone: "danger", text: t("depot-missing") });
        const form = new FormData(event.currentTarget);
        const number = (name: string) => Number(form.get(name)) || 0;
        const answer = await send(zone ? `team/zones/${zone.id}` : "team/zones", {
          method: zone ? "PUT" : "POST",
          body: {
            name: String(form.get("name")).trim(),
            country: String(form.get("country")),
            currency: String(form.get("currency")).trim().toUpperCase(),
            active: form.get("active") === "on",
            depotAddress: depot.address.trim(),
            depotLat: depot.point.lat,
            depotLng: depot.point.lng,
            radiusKm: number("radiusKm"),
            tiers: tiers.filter((tier) => tier.upToKm && tier.price).map((tier) => ({ upToKm: Number(tier.upToKm), price: Number(tier.price) })),
            extraPerKm: number("extraPerKm"),
            mediumFee: number("mediumFee"),
            largeFee: number("largeFee"),
            expressFee: number("expressFee"),
            nightPercent: number("nightPercent"),
            nightFrom: number("nightFrom"),
            nightTo: number("nightTo"),
            roundTo: number("roundTo"),
          },
        });
        if (answer) onDone();
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field name="name" label={t("city")} required minLength={2} maxLength={80} defaultValue={zone?.name ?? city?.name} />
        <CountryField name="country" label={t("country")} required defaultValue={zone?.country ?? city?.country ?? country ?? ""} />
        <Field name="currency" label={t("currency")} required minLength={3} maxLength={3} pattern="[A-Za-z]{3}" defaultValue={zone?.currency ?? city?.currency ?? "XAF"} />
        <Field name="radiusKm" type="number" label={t("radius")} required min={1} max={200} step="any" defaultValue={zone?.radiusKm ?? 20} />
      </div>

      <div>
        <h4 className="text-base font-bold">{t("depot")}</h4>
        <p className="mt-1 text-sm text-muted">{t("depot-text")}</p>
        <div className="mt-3">
          <AddressField which="pickup" label={t("address")} zoneId={zone?.id ?? ""} near={center} details={false} value={depot} active onFocus={() => undefined} onChange={setDepot} />
        </div>
        <div className="mt-3 overflow-hidden rounded-lg border border-line">
          <RideMap
            label={t("depot")}
            center={depot.point ?? center}
            pickup={depot.point}
            onPick={async (point) => {
              setDepot((current) => ({ ...current, point }));
              const found = await nameOf(point, locale);
              if (found) setDepot((current) => ({ ...current, address: found }));
            }}
            className="h-64"
          />
        </div>
      </div>

      <fieldset>
        <legend className="text-base font-bold">{t("tiers")}</legend>
        <p className="mt-1 text-sm text-muted">{t("tiers-text")}</p>
        <div className="mt-3 space-y-2">
          {tiers.map((tier, index) => (
            <div key={index} className="flex items-end gap-3">
              {(["upToKm", "price"] as const).map((name) => (
                <label key={name} className="block min-w-0 flex-1">
                  <span className={index === 0 ? fieldLabel : "sr-only"}>{t(name === "upToKm" ? "tier-km" : "tier-price")}</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    required
                    min={name === "upToKm" ? 0.1 : 0}
                    step="any"
                    value={tier[name]}
                    onChange={(event) => setTiers(tiers.map((row, at) => (at === index ? { ...row, [name]: event.target.value } : row)))}
                    className={`${input} tabular-nums`}
                  />
                </label>
              ))}
              <button type="button" disabled={tiers.length === 1} onClick={() => setTiers(tiers.filter((_, at) => at !== index))} className={ghost}>{t("remove")}</button>
            </div>
          ))}
        </div>
        <button type="button" onClick={() => setTiers([...tiers, { upToKm: "", price: "" }])} className={`${ghost} mt-3`}>{t("add-tier")}</button>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {amount("extraPerKm", t("extra-km"), zone?.extraPerKm, t("extra-km-hint"))}
        {amount("mediumFee", t("fee-medium"), zone?.sizeFees.MEDIUM)}
        {amount("largeFee", t("fee-large"), zone?.sizeFees.LARGE)}
        {amount("expressFee", t("fee-express"), zone?.expressFee)}
        {amount("nightPercent", t("fee-night"), zone?.nightPercent)}
        <div className="grid grid-cols-2 gap-3">
          <Field name="nightFrom" type="number" label={t("night-from")} min={0} max={23} step={1} defaultValue={zone?.nightFrom ?? 21} />
          <Field name="nightTo" type="number" label={t("night-to")} min={0} max={23} step={1} defaultValue={zone?.nightTo ?? 6} />
        </div>
        {amount("roundTo", t("round-to"), zone?.roundTo, t("round-to-hint"))}
      </div>
      <label className="flex items-start gap-3 text-[15px]">
        <input type="checkbox" name="active" defaultChecked={zone?.active ?? true} className="mt-0.5 size-5 accent-[var(--brand)]" />
        <span>{t("city-active")}<span className="block text-sm text-muted">{t("city-active-hint")}</span></span>
      </label>
      {feedback && <Message tone={feedback.tone}>{feedback.text}</Message>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className={button}>{t("save-rates")}</button>
        <button type="button" onClick={onDone} className={ghost}>{t("back")}</button>
        {zone &&
          (asking ? (
            <span role="group" aria-label={t("delete-sure")} className="flex flex-wrap items-center gap-2">
              <span className="text-sm">{t("delete-sure")}</span>
              <button type="button" autoFocus disabled={busy} onClick={() => void send(`team/zones/${zone.id}`, { method: "DELETE" })} className="inline-flex min-h-11 items-center rounded-lg bg-[#b3261e] px-4 text-sm font-semibold text-white">{t("delete")}</button>
              <button type="button" onClick={() => setAsking(false)} className={ghost}>{t("back")}</button>
            </span>
          ) : (
            <button type="button" onClick={() => setAsking(true)} className={`${ghost} text-danger`}>{t("delete")}</button>
          ))}
      </div>
    </form>
  );
}
