"use client";

import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import { useActionState, useState } from "react";
import { getCountry } from "@mb/shared";
import { CountrySelect } from "@/components/country-select";
import { submitAgency, type FormState } from "./actions";

const initial: FormState = { error: null, ok: null };
const inputClass =
  "mt-1 h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/25";

export function AgencyForm({ canAddManager }: { canAddManager: boolean }) {
  const text = useAdminText();
  const [state, action, pending] = useActionState(submitAgency, initial);
  const [country, setCountry] = useState("CG");

  return (
    <form
      action={action}
      className="rounded-xl border border-line bg-surface p-5"
    >
      <h2 className="text-sm font-semibold">{text("agencies/ajouter-une-agence")}</h2>
      <p className="mt-1 text-xs text-muted">{text("agencies/le-pays-situe")}</p>

      {state.error && (
        <p role="alert" className="mt-3 whitespace-pre-line rounded-lg bg-rose-500/15 p-2 text-xs text-rose-300">
          {state.error}
        </p>
      )}
      {state.ok && (
        <p role="status" className="mt-3 whitespace-pre-line rounded-lg bg-emerald-500/15 p-2 text-xs text-emerald-300">
          {state.ok}
        </p>
      )}

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-medium text-muted">
          Code *
          <input
            name="code"
            required
            maxLength={8}
            placeholder="GOM"
            className={`${inputClass} uppercase`}
          />
        </label>
        <label className="text-xs font-medium text-muted">{text("agencies/ville-etoile")}<input
            name="city"
            required
            placeholder="Goma"
            className={inputClass}
          />
        </label>
        <div className="text-xs font-medium text-muted sm:col-span-2">
          <span>{text("agencies/pays-etoile")}</span>
          <CountrySelect
            name="country"
            value={country}
            onChange={setCountry}
            label={text("agencies/pays-agence")}
            placeholder={text("agencies/choisir-pays")}
            required
          />
          <p className="mt-1 text-[13px] font-normal text-muted">
            {country
              ? text("agencies/agence-au").replace("{country}", getCountry(country)?.name ?? country)
              : text("agencies/sans-pays-l-agence-ne-peut-pas-etre-situee-sur")}
          </p>
        </div>
        <label className="text-xs font-medium text-muted sm:col-span-2">{text("agencies/nom-etoile")}<input
            name="name"
            required
            placeholder={text("agencies/agence-goma")}
            className={inputClass}
          />
        </label>
        <label className="text-xs font-medium text-muted">{text("agencies/telephone-agence")}<input name="phone" className={inputClass} />
        </label>
        <label className="text-xs font-medium text-muted">{text("agencies/adresse")}<input name="address" className={inputClass} />
        </label>
      </div>

      {/*
        Le responsable est **facultatif**. L'API accepte une agence sans
        responsable (et l'écran sait déjà l'afficher : « Aucun responsable »).
        Les champs étaient pourtant marqués `required` : le navigateur bloquait
        la création sans rien expliquer, alors que le métier l'autorise — un
        dépôt peut ouvrir avant que son responsable ne soit nommé.
      */}
      {canAddManager && (
      <div className="mt-5 rounded-lg border border-line/80 bg-black/[0.015] p-3">
        <h3 className="text-xs font-semibold">
          Responsable de l&apos;agence{" "}
          <span className="font-normal text-muted">(facultatif)</span>
        </h3>
        <p className="mt-1 text-[13px] text-muted">
          {text("agencies/il-recoit-un-acces-de-connexion-avec-le-role-r")}
        </p>

        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          <label className="text-xs font-medium text-muted">{text("agencies/nom-complet")}<input
              name="adminName"
              placeholder={text("agencies/nom-responsable")}
              className={inputClass}
            />
          </label>
          <label className="text-xs font-medium text-muted">
            E-mail
            <input
              name="adminEmail"
              type="email"
              placeholder="responsable@exemple.com"
              className={inputClass}
            />
          </label>
          <label className="text-xs font-medium text-muted">
            {text("agencies/telephone")}
            <input name="adminPhone" className={inputClass} />
          </label>
          <label className="text-xs font-medium text-muted">{text("agencies/mot-de-passe-initial")}<input
              name="adminPassword"
              type="text"
              minLength={8}
              maxLength={72}
              placeholder={text("agencies/laisser-vide-genere")}
              className={inputClass}
            />
          </label>
        </div>
      </div>
      )}

      <button
        type="submit"
        disabled={pending}
        className="mt-4 rounded-xl bg-brand px-4 py-2 text-sm font-semibold hover:bg-brand-dark disabled:opacity-50"
      >
        {pending ? text("agencies/creation") : text("agencies/creer-l-agence")}
      </button>
    </form>
  );
}
