"use client";

import { COUNTRIES, PRIORITY_COUNTRIES } from "@mb/shared";
import { fieldLabel, input } from "@/app/fournisseur/styles";
import { useMoto } from "@/lib/moto/client";

/** Pays de la région d'abord : ce sont ceux que l'on ouvre. */
const NEAR = [...new Set(["CG", "CD", "AO", "CM", "GA", ...PRIORITY_COUNTRIES])];

/** Liste de pays du système : sur un téléphone, rien n'est plus rapide. */
export function CountryField({ label, hide = [], ...rest }: { label: string; hide?: string[] } & React.SelectHTMLAttributes<HTMLSelectElement>) {
  const { t, country, locale } = useMoto();
  const shown = (codes: string[]) => codes.filter((code) => !hide.includes(code));
  const others = shown(COUNTRIES.map(({ code }) => code).filter((code) => !NEAR.includes(code)))
    .map((code) => [code, country(code)])
    .sort((a, b) => a[1].localeCompare(b[1], locale));
  return (
    <label className="block">
      <span className={fieldLabel}>{label}</span>
      <select {...rest} className={input}>
        <option value="">{t("choose-country")}</option>
        {shown(NEAR).map((code) => <option key={code} value={code}>{country(code)}</option>)}
        <option disabled>──────────</option>
        {others.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
      </select>
    </label>
  );
}
