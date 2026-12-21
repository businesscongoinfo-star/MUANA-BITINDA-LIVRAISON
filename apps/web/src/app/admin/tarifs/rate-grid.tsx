"use client";

import { useAdminText } from "@/lib/i18n/screens/use-admin-text";

import { useActionState, useState, useTransition } from "react";
import { getCountry } from "@mb/shared";
import { CountrySelect } from "@/components/country-select";
import { saveRate, removeRate, type RateState } from "./actions";

export type RateRow = {
  id: string;
  fromCountry: string;
  toCountry: string;
  perKgCents: number;
  perM3Cents: number;
  minimumCents: number;
  minimumKg: number;
  currency: string;
  leadTime: string;
  mode: string;
  active: boolean;
  note: string;
};

const input =
  "mt-1 h-9 w-full rounded-lg border border-line bg-surface px-2 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/25";
const label = "block text-[11px] font-medium text-muted";

/** Nom lisible d'un pays de corridor ; `*` reste « tous les pays ». */
function countryLabel(code: string, text: (key: string) => string): string {
  if (!code || code === "*") return text("tarifs/tous-les-pays");
  const country = getCountry(code);
  return country ? `${country.name} (${code})` : code;
}

/** Montant en centimes → saisie lisible (« 15,00 »). */
function toMajor(cents: number): string {
  return (cents / 100).toFixed(2).replace(".", ",");
}

/**
 * Grille tarifaire par corridor.
 *
 * Pourquoi une saisie par corridor plutôt qu'un prix à la main sur chaque
 * colis : le prix saisi au guichet variait d'un agent à l'autre, et le client
 * ne pouvait rien anticiper. Ici, la direction fixe une fois pour toutes le
 * prix au kilo, le prix au mètre cube et le minimum de facturation ; le colis
 * applique la grille, et l'estimation publique en découle.
 */
export function RateGrid({ rates }: { rates: RateRow[] }) {
  const text = useAdminText();
  const [state, formAction, saving] = useActionState<RateState, FormData>(saveRate, {
    error: null,
    ok: null,
  });

  // Le corridor se choisit dans la **liste des pays**, pas en tapant un code à
  // deux lettres : « CG », « Congo » et « Congo-Brazzaville » sont la même
  // chose, mais un code saisi de travers créait un corridor fantôme qui ne
  // s'appliquait à aucun colis. Le `*` reste accessible par une entrée dédiée.
  // « Tous les pays » par défaut et explicitement affiché : un tarif général
  // (`* → *`) est le cas le plus fréquent, et une valeur vide laissée dans un
  // champ caché devenait un `*` silencieux.
  const [fromCountry, setFromCountry] = useState("*");
  const [toCountry, setToCountry] = useState("*");

  return (
    <div className="space-y-4">
      <form
        action={formAction}
        className="grid gap-3 rounded-xl border border-line bg-surface p-4 sm:grid-cols-3 lg:grid-cols-4"
      >
        <p className="text-sm font-semibold sm:col-span-3 lg:col-span-4">{text("tarifs/ajouter-corridor")}</p>

        <div className="min-w-0">
          <span className={label}>{text("tarifs/pays-depart")}</span>
          <CountrySelect
            name="fromCountry"
            value={fromCountry}
            onChange={setFromCountry}
            label={text("tarifs/pays-depart")}
            placeholder={text("tarifs/tous-les-pays")}
            allowAny
            anyLabel={text("tarifs/tous-les-pays")}
            compact
            required
          />
        </div>
        <div className="min-w-0">
          <span className={label}>{text("tarifs/pays-arrivee")}</span>
          <CountrySelect
            name="toCountry"
            value={toCountry}
            onChange={setToCountry}
            label={text("tarifs/pays-arrivee")}
            placeholder={text("tarifs/tous-les-pays")}
            allowAny
            anyLabel={text("tarifs/tous-les-pays")}
            compact
            required
          />
        </div>
        <label className={label}>{text("tarifs/prix-kilo")}<input name="perKgCents" inputMode="decimal" placeholder="15,00" className={input} />
        </label>
        <label className={label}>{text("tarifs/prix-m3")}<input name="perM3Cents" inputMode="decimal" placeholder="450,00" className={input} />
        </label>
        <label className={label}>{text("tarifs/min-kilos")}<input name="minimumKg" inputMode="decimal" defaultValue="1" className={input} />
        </label>
        <label className={label}>{text("tarifs/min-montant")}<input name="minimumCents" inputMode="decimal" placeholder="25,00" className={input} />
        </label>
        <label className={label}>{text("tarifs/delai-indicatif")}<input name="leadTime" placeholder={text("tarifs/ex-3-5-jours")} className={input} />
        </label>
        <label className={label}>{text("shipments-new/mode")}<select name="mode" defaultValue="MIXED" className={input}>
            <option value="AIR">{text("tarifs/aerien")}</option>
            <option value="SEA">{text("shipments-new/maritime")}</option>
            <option value="ROAD">{text("shipments-new/routier")}</option>
            <option value="RAIL">{text("shipments-new/ferroviaire")}</option>
            <option value="MIXED">{text("tarifs/mixte")}</option>
          </select>
        </label>
        <label className={label}>{text("finance/devise")}<select name="currency" defaultValue="USD" className={input}>
            {["USD", "EUR", "CDF", "XAF", "XOF"].map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </select>
        </label>

        <div className="flex items-end sm:col-span-2">
          <button
            type="submit"
            disabled={saving}
            className="h-9 rounded-lg bg-brand px-3 text-xs font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
          >
            {saving ? text("tarifs/saving") : text("tarifs/btn-enregistrer")}
          </button>
        </div>

        {state.error && (
          <p className="rounded-lg bg-rose-500/15 px-3 py-2 text-[11px] text-rose-300 sm:col-span-3 lg:col-span-4">
            {state.error}
          </p>
        )}
        {state.ok && (
          <p className="rounded-lg bg-emerald-500/15 px-3 py-2 text-[11px] text-emerald-300 sm:col-span-3 lg:col-span-4">
            {state.ok}
          </p>
        )}
      </form>

      <div className="overflow-x-auto rounded-xl border border-line bg-surface">
        <table className="w-full text-left text-xs">
          <thead className="bg-background text-[11px] uppercase tracking-wide text-muted">
            <tr>
              <th className="px-3 py-2">{text("tarifs/corridor")}</th>
              <th className="px-3 py-2">{text("tarifs/au-kilo")}</th>
              <th className="px-3 py-2">{text("tarifs/au-m3")}</th>
              <th className="px-3 py-2">{text("tarifs/minimum")}</th>
              <th className="px-3 py-2">{text("finance/delai")}</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {rates.length === 0 && (
              <tr>
                <td colSpan={6} className="px-3 py-6 text-center text-muted">{text("tarifs/aucun-tarif")}</td>
              </tr>
            )}
            {rates.map((rate) => (
              <tr key={rate.id} className="border-t border-line">
                <td className="px-3 py-2 font-medium">
                  {countryLabel(rate.fromCountry, text)} → {countryLabel(rate.toCountry, text)}
                  {!rate.active && (
                    <span className="ml-2 rounded bg-surface-2 px-1.5 py-0.5 text-[10px] text-muted">{text("tarifs/inactif")}</span>
                  )}
                </td>
                <td className="px-3 py-2 tabular-nums">
                  {toMajor(rate.perKgCents)} {rate.currency}
                </td>
                <td className="px-3 py-2 tabular-nums">
                  {rate.perM3Cents ? `${toMajor(rate.perM3Cents)} ${rate.currency}` : "—"}
                </td>
                <td className="px-3 py-2 tabular-nums">
                  {rate.minimumKg} kg / {toMajor(rate.minimumCents)}
                </td>
                <td className="px-3 py-2 text-muted">{rate.leadTime || "—"}</td>
                <td className="px-3 py-2 text-right">
                  <RemoveRate id={rate.id} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function RemoveRate({ id }: { id: string }) {
  const text = useAdminText();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => start(() => void removeRate(id))}
      className="text-[11px] text-muted underline-offset-2 hover:text-red-700 hover:underline disabled:opacity-50"
    >{text("integrations/retirer")}</button>
  );
}
