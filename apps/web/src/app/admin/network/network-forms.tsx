"use client";

import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import { useActionState } from "react";
import {
  SITE_TYPE_LABELS,
  type NetworkCity,
  type NetworkCountry,
  type NetworkSite,
  type SiteType,
} from "@/lib/api";
import {
  addCity,
  addCountry,
  addSite,
  addZone,
  type NetworkFormState,
} from "./actions";

const initial: NetworkFormState = { error: null, ok: null };

const inputClass =
  "mt-1 h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/25";

const SITE_TYPES = Object.keys(SITE_TYPE_LABELS) as SiteType[];

function Message({ state }: { state: NetworkFormState }) {
  if (state.error) {
    return (
      <p className="mt-3 whitespace-pre-line rounded-lg bg-rose-50 p-2 text-xs text-rose-800">
        {state.error}
      </p>
    );
  }
  if (state.ok) {
    return (
      <p className="mt-3 rounded-lg bg-emerald-50 p-2 text-xs text-emerald-800">
        {state.ok}
      </p>
    );
  }
  return null;
}

function CountryOptions({ countries }: { countries: NetworkCountry[] }) {
  return (
    <>
      {countries.map((country) => (
        <option key={country.id} value={country.code}>
          {country.code} — {country.name}
        </option>
      ))}
    </>
  );
}

/** Ouvre un pays d'opération (Turquie, Sénégal, Côte d'Ivoire…). */
export function CountryForm({ countries }: { countries: NetworkCountry[] }) {
  const text = useAdminText();
  const [state, action, pending] = useActionState(addCountry, initial);
  const known = new Set(countries.map((country) => country.code));

  return (
    <form action={action} className="rounded-xl border border-line bg-surface p-4">
      <h2 className="text-sm font-semibold">{text("network/ouvrir-un-pays")}</h2>
      <p className="mt-1 text-[11px] text-muted">
        {text("network/un-pays-ouvert-peut-recevoir-des-sites-des-zon")}es colis.
      </p>
      <Message state={state} />

      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <label className="text-xs font-medium text-muted">
          Code ISO *
          <input
            name="code"
            required
            maxLength={2}
            placeholder="TG"
            className={`${inputClass} uppercase`}
          />
        </label>
        <label className="text-xs font-medium text-muted">
          Nom *
          <input name="name" required placeholder="Togo" className={inputClass} />
        </label>
        <label className="text-xs font-medium text-muted">
          Indicatif
          <input name="dialCode" placeholder="+228" className={inputClass} />
        </label>
        <label className="text-xs font-medium text-muted">
          Devise
          <input
            name="currency"
            maxLength={3}
            placeholder="XOF"
            className={`${inputClass} uppercase`}
          />
        </label>
      </div>

      <button
        type="submit"
        disabled={pending}
        className="mt-3 w-full rounded-lg bg-brand px-3 py-2 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
      >
        {pending ? "Ouverture…" : "Ouvrir le pays"}
      </button>

      {known.size > 0 && (
        <p className="mt-2 text-[11px] text-muted">
          {known.size} pays déjà ouverts : {[...known].sort().join(", ")}
        </p>
      )}
    </form>
  );
}

/** Ajoute une ville desservie dans un pays ouvert. */
export function CityForm({ countries }: { countries: NetworkCountry[] }) {
  const text = useAdminText();
  const [state, action, pending] = useActionState(addCity, initial);

  return (
    <form action={action} className="rounded-xl border border-line bg-surface p-4">
      <h2 className="text-sm font-semibold">{text("network/ajouter-une-ville")}</h2>
      <Message state={state} />

      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        <label className="text-xs font-medium text-muted">
          Pays *
          <select name="country" required className={inputClass}>
            <CountryOptions countries={countries} />
          </select>
        </label>
        <label className="text-xs font-medium text-muted">
          Ville *
          <input name="name" required placeholder={text("network/lome")} className={inputClass} />
        </label>
        <label className="text-xs font-medium text-muted">
          {text("network/region")}
          <input name="region" placeholder="Maritime" className={inputClass} />
        </label>
      </div>

      <button
        type="submit"
        disabled={pending}
        className="mt-3 rounded-lg border border-brand px-3 py-2 text-sm font-semibold text-brand-dark hover:bg-brand/5 disabled:opacity-50"
      >
        {pending ? "Ajout…" : "Ajouter la ville"}
      </button>
    </form>
  );
}

/** Crée un site : bureau, agence, entrepôt, point de collecte, hub. */
export function SiteForm({
  countries,
  cities,
}: {
  countries: NetworkCountry[];
  cities: NetworkCity[];
}) {
  const text = useAdminText();
  const [state, action, pending] = useActionState(addSite, initial);

  return (
    <form action={action} className="rounded-xl border border-line bg-surface p-4">
      <h2 className="text-sm font-semibold">{text("network/ajouter-un-site")}</h2>
      <p className="mt-1 text-[11px] text-muted">
        Bureau international, agence, entrepôt, point de collecte ou centre de
        transit : le même formulaire, le type décide de l&apos;usage.
      </p>
      <Message state={state} />

      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <label className="text-xs font-medium text-muted">
          Code *
          <input
            name="code"
            required
            maxLength={8}
            placeholder="LOM"
            className={`${inputClass} uppercase`}
          />
        </label>
        <label className="text-xs font-medium text-muted">
          Type *
          <select name="type" required defaultValue="AGENCY" className={inputClass}>
            {SITE_TYPES.map((type) => (
              <option key={type} value={type}>
                {SITE_TYPE_LABELS[type]}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs font-medium text-muted sm:col-span-2">
          Nom *
          <input
            name="name"
            required
            placeholder={text("network/bureau-international-de-lome")}
            className={inputClass}
          />
        </label>
        <label className="text-xs font-medium text-muted">
          Pays *
          <select name="country" required className={inputClass}>
            <CountryOptions countries={countries} />
          </select>
        </label>
        <label className="text-xs font-medium text-muted">
          Ville *
          <input
            name="city"
            required
            list="network-cities"
            placeholder={text("network/lome")}
            className={inputClass}
          />
          <datalist id="network-cities">
            {cities.map((city) => (
              <option key={city.id} value={city.name} />
            ))}
          </datalist>
        </label>
        <label className="text-xs font-medium text-muted sm:col-span-2">
          Adresse
          <input name="address" className={inputClass} />
        </label>
        <label className="text-xs font-medium text-muted">
          {text("network/telephone")}
          <input name="phone" className={inputClass} />
        </label>
        <label className="text-xs font-medium text-muted">
          E-mail
          <input name="email" type="email" className={inputClass} />
        </label>
      </div>

      <button
        type="submit"
        disabled={pending}
        className="mt-3 w-full rounded-lg bg-brand px-3 py-2 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
      >
        {pending ? text("network/creation") : text("network/creer-le-site")}
      </button>
    </form>
  );
}

/** Découpe une ville en zones de livraison (utile à l'affectation des livreurs). */
export function ZoneForm({
  countries,
  cities,
  sites,
}: {
  countries: NetworkCountry[];
  cities: NetworkCity[];
  sites: NetworkSite[];
}) {
  const text = useAdminText();
  const [state, action, pending] = useActionState(addZone, initial);

  return (
    <form action={action} className="rounded-xl border border-line bg-surface p-4">
      <h2 className="text-sm font-semibold">{text("network/ajouter-une-zone-de-livraison")}</h2>
      <Message state={state} />

      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <label className="text-xs font-medium text-muted sm:col-span-2">
          {text("network/nom-de-la-zone")}e la zone *
          <input
            name="name"
            required
            placeholder={text("network/centre-ville-marche-total")}
            className={inputClass}
          />
        </label>
        <label className="text-xs font-medium text-muted">
          Pays *
          <select name="country" required className={inputClass}>
            <CountryOptions countries={countries} />
          </select>
        </label>
        <label className="text-xs font-medium text-muted">
          Ville
          <input
            name="city"
            list="network-cities"
            placeholder="Brazzaville"
            className={inputClass}
          />
        </label>
        <label className="text-xs font-medium text-muted">
          Site responsable
          <select name="agencyId" className={inputClass}>
            <option value="">Aucun</option>
            {sites.map((site) => (
              <option key={site.id} value={site.id}>
                {site.code} — {site.city}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs font-medium text-muted">
          Supplément (facultatif)
          <input
            name="surcharge"
            type="number"
            min={0}
            step={100}
            placeholder="0"
            className={inputClass}
          />
        </label>
      </div>

      <button
        type="submit"
        disabled={pending}
        className="mt-3 rounded-lg border border-brand px-3 py-2 text-sm font-semibold text-brand-dark hover:bg-brand/5 disabled:opacity-50"
      >
        {pending ? text("network/creation") : text("network/creer-la-zone")}
      </button>
      <p className="mt-2 text-[11px] text-muted">
        Villes déjà référencées : {cities.length}. Le supplément sera appliqué
        par le moteur de tarification (vague suivante).
      </p>
    </form>
  );
}
