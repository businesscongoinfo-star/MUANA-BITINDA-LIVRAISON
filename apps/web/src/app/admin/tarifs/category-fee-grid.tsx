"use client";

import { useAdminText } from "@/lib/i18n/screens/use-admin-text";

import { useActionState } from "react";
import {
  CARGO_CATEGORIES,
  CARGO_LABELS,
  type CargoCategory,
} from "@mb/shared";
import { CURRENCIES } from "@/lib/currencies";
import type { CategoryFee } from "@/lib/api";
import { saveCategoryFeeAction, type RateState } from "./actions";

const input =
  "mt-1 h-9 w-full rounded-lg border border-line bg-surface px-2 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/25";

/** Centimes → saisie lisible (« 0,50 »). */
function toMajor(cents: number): string {
  return (cents / 100).toFixed(2).replace(".", ",");
}

/**
 * Suppléments de prix par catégorie de marchandise.
 *
 * Un tarif de corridor dit ce que coûte un kilo entre deux pays ; il ne dit pas
 * que ce kilo est un carton de cosmétiques ou une caisse de médicaments. Ce
 * tableau fixe la majoration propre à chaque famille : un pourcentage du fret,
 * un montant fixe au kilo, ou les deux. Les valeurs sont publiées sur le site
 * (page Boutique), pour que le client voie la règle au lieu de découvrir
 * l'écart au guichet.
 *
 * La catégorie dite « standard » (vêtements, documents, autres) n'a pas de
 * supplément : la décocher revient à appliquer le tarif du corridor tel quel.
 */
export function CategoryFeeGrid({
  fees,
  currency,
}: {
  fees: Record<CargoCategory, CategoryFee>;
  currency: string;
}) {
  const text = useAdminText();
  const [state, formAction, saving] = useActionState<RateState, FormData>(
    saveCategoryFeeAction,
    { error: null, ok: null },
  );

  return (
    <form action={formAction} className="space-y-3">
      {/* Le tableau est large (huit colonnes) : sur téléphone il défile
          horizontalement au lieu d'être rogné par un `overflow-hidden`. */}
      <div className="overflow-x-auto rounded-xl border border-line">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="bg-black/[0.03] text-[11px] uppercase tracking-wide text-muted">
            <tr>
              <th className="px-3 py-2 text-left font-semibold">{text("tarifs/categorie")}</th>
              <th className="px-3 py-2 text-left font-semibold">{text("tarifs/majoration")}</th>
              <th className="px-3 py-2 text-left font-semibold">{text("tarifs/fixe-kilo")}</th>
              <th className="px-3 py-2 text-left font-semibold">{text("tarifs/appliquee")}</th>
              <th className="px-3 py-2 text-left font-semibold">{text("boutique/note-interne")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {CARGO_CATEGORIES.map((code) => {
              const fee = fees[code] ?? {
                percent: 0,
                perKgCents: 0,
                active: false,
                note: "",
              };
              return (
                <tr key={code} className={fee.active ? "" : "bg-black/[0.015]"}>
                  <td className="px-3 py-2 font-medium">{CARGO_LABELS[code]}</td>
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-1">
                      <input
                        name={`percent-${code}`}
                        inputMode="decimal"
                        defaultValue={String(fee.percent)}
                        className={`${input} max-w-[90px]`}
                        aria-label={`Majoration de ${CARGO_LABELS[code]}`}
                      />
                      <span className="text-xs text-muted">%</span>
                    </div>
                  </td>
                  <td className="px-3 py-2">
                    {/* Le montant fixe a **sa** devise : 0,50 $ n'est pas
                        0,50 €. La changer convertit la valeur saisie plutôt
                        que de la relire dans la mauvaise unité. */}
                    <div className="flex items-center gap-1">
                      <input
                        name={`perKg-${code}`}
                        inputMode="decimal"
                        defaultValue={toMajor(fee.perKgCents)}
                        className={`${input} max-w-[100px]`}
                        aria-label={`Supplément au kilo de ${CARGO_LABELS[code]}`}
                      />
                      <select
                        name={`currency-${code}`}
                        defaultValue={fee.currency ?? currency}
                        className={`${input} max-w-[92px]`}
                        aria-label={`Devise du supplément de ${CARGO_LABELS[code]}`}
                      >
                        {CURRENCIES.map((item) => (
                          <option key={item.code} value={item.code}>
                            {item.code}
                          </option>
                        ))}
                      </select>
                    </div>
                  </td>
                  <td className="px-3 py-2">
                    <input
                      type="checkbox"
                      name={`active-${code}`}
                      defaultChecked={fee.active}
                      aria-label={`Appliquer le supplément de ${CARGO_LABELS[code]}`}
                    />
                  </td>
                  <td className="px-3 py-2">
                    <input
                      name={`note-${code}`}
                      defaultValue={fee.note}
                      placeholder={text("tarifs/pourquoi-majoration")}
                      className={input}
                      aria-label={`Note pour ${CARGO_LABELS[code]}`}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {state.error && (
        <p className="rounded-lg border border-rose-500/30 bg-rose-500/15 px-3 py-2 text-xs text-rose-300">
          {state.error}
        </p>
      )}
      {state.ok && (
        <p className="rounded-lg border border-emerald-500/30 bg-emerald-500/15 px-3 py-2 text-xs text-emerald-300">
          {state.ok}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={saving}
          className="rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-dark disabled:opacity-50"
        >
          {saving ? text("tarifs/saving") : text("tarifs/btn-enregistrer-supplements")}
        </button>
        <p className="text-[11px] text-muted">{text("tarifs/supplement-note")}</p>
      </div>
    </form>
  );
}
