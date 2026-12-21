"use client";

import { useAdminText } from "@/lib/i18n/screens/use-admin-text";

import { useActionState, useState, useTransition } from "react";
import { getCountry } from "@mb/shared";
import { CountrySelect } from "@/components/country-select";
import { CURRENCIES } from "@/lib/currencies";
import type { PublicRateCurrency } from "@/lib/api";
import {
  removeCurrencyAction,
  saveCurrencyAction,
  type RateState,
} from "./actions";

const input =
  "mt-1 h-9 w-full rounded-lg border border-line bg-surface px-2 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/25";
const label = "block text-[11px] font-medium text-muted";

function countryLabel(code: string, text: (key: string) => string): string {
  if (!code || code === "*") return text("tarifs/tous-les-pays");
  const country = getCountry(code);
  return country ? `${country.name} (${code})` : code;
}

/**
 * Devise publiée par corridor.
 *
 * Un prix au kilo libellé en dollars n'a pas le même sens pour un client de
 * Pointe-Noire que pour un client de Dubaï : la direction choisit ici, pays
 * d'arrivée par pays d'arrivée, la devise dans laquelle la vitrine publie la
 * grille. Les montants **stockés** ne changent pas — seul l'affichage change,
 * et le supplément fixe de chaque catégorie garde sa propre devise.
 */
export function CurrencyGrid({ rows }: { rows: PublicRateCurrency[] }) {
  const text = useAdminText();
  const [state, formAction, saving] = useActionState<RateState, FormData>(
    saveCurrencyAction,
    { error: null, ok: null },
  );
  const [fromCountry, setFromCountry] = useState("*");
  const [toCountry, setToCountry] = useState("*");

  return (
    <div className="space-y-4">
      <form
        action={formAction}
        className="grid gap-3 rounded-xl border border-line bg-surface p-4 sm:grid-cols-3"
      >
        <p className="text-sm font-semibold sm:col-span-3">{text("tarifs/devise-corridor")}</p>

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
          />
        </div>
        <label className={label}>{text("tarifs/devise-affichee")}<select name="currency" defaultValue="XAF" className={input}>
            {CURRENCIES.map((currency) => (
              <option key={currency.code} value={currency.code}>
                {currency.code} — {currency.name}
              </option>
            ))}
          </select>
        </label>

        <div className="flex items-end sm:col-span-3">
          <button
            type="submit"
            disabled={saving}
            className="h-9 rounded-lg bg-brand px-3 text-xs font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
          >
            {saving ? text("tarifs/saving") : text("tarifs/btn-publier-devise")}
          </button>
        </div>

        {state.error && (
          <p className="rounded-lg bg-rose-500/15 px-3 py-2 text-[11px] text-rose-300 sm:col-span-3">
            {state.error}
          </p>
        )}
        {state.ok && (
          <p className="rounded-lg bg-emerald-500/15 px-3 py-2 text-[11px] text-emerald-300 sm:col-span-3">
            {state.ok}
          </p>
        )}
      </form>

      <div className="overflow-x-auto rounded-xl border border-line bg-surface">
        <table className="w-full min-w-[420px] text-left text-xs">
          <thead className="bg-background text-[11px] uppercase tracking-wide text-muted">
            <tr>
              <th className="px-3 py-2">{text("tarifs/corridor")}</th>
              <th className="px-3 py-2">{text("tarifs/devise-publiee")}</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={3} className="px-3 py-6 text-center text-muted">{text("tarifs/aucun-choix-devise")}</td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={`${row.fromCountry}-${row.toCountry}`} className="border-t border-line">
                  <td className="px-3 py-2 font-medium">
                    {countryLabel(row.fromCountry, text)} → {countryLabel(row.toCountry, text)}
                  </td>
                  <td className="px-3 py-2">
                    <span className="rounded bg-brand-soft px-2 py-0.5 font-semibold text-brand-dark">
                      {row.currency}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-right">
                    <Remove row={row} />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Remove({ row }: { row: PublicRateCurrency }) {
  const text = useAdminText();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        start(() =>
          void removeCurrencyAction({
            fromCountry: row.fromCountry,
            toCountry: row.toCountry,
          }),
        )
      }
      className="text-[11px] text-muted underline-offset-2 hover:text-red-700 hover:underline disabled:opacity-50"
    >{text("integrations/retirer")}</button>
  );
}
