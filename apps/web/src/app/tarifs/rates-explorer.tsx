"use client";

import { useMemo, useState } from "react";
import { CARGO_LABELS, getCountry } from "@mb/shared";
import type { PublicCategoryFee, PublicShippingRate } from "@/lib/api";
import { currencyName } from "@/lib/currencies";

const MODE_LABELS: Record<string, string> = {
  AIR: "Aérien",
  SEA: "Maritime",
  ROAD: "Routier",
  RAIL: "Ferroviaire",
  MIXED: "Mixte",
};

const money = (cents: number, currency: string) =>
  new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency,
    maximumFractionDigits: currency === "XAF" || currency === "XOF" || currency === "CDF" ? 0 : 2,
  }).format(cents / 100);

const countryLabel = (code: string) =>
  code === "*" ? "Tous les pays" : (getCountry(code)?.name ?? code);

/**
 * Grille tarifaire publique, par corridor.
 *
 * Le visiteur commence par son pays d'arrivée : c'est la question qu'il se
 * pose (« combien pour Pointe-Noire ? »), pas « quels sont vos corridors ».
 * Chaque montant est affiché **dans la devise publiée pour ce corridor** —
 * celle que la direction choisit dans l'administration — sans conversion
 * inventée : un prix en francs CFA reste en francs CFA.
 */
export function RatesExplorer({
  rates,
  categories,
}: {
  rates: PublicShippingRate[];
  categories: PublicCategoryFee[];
}) {
  const [destination, setDestination] = useState("*");
  const [currency, setCurrency] = useState("*");

  // Devises réellement publiées : proposer une devise absente de la grille
  // donnait un filtre qui ne renvoyait jamais rien.
  const currencies = useMemo(
    () => [...new Set(rates.map((rate) => rate.currency))].sort(),
    [rates],
  );

  const countries = useMemo(() => {
    const codes = new Set<string>();
    for (const rate of rates) {
      if (rate.toCountry !== "*") codes.add(rate.toCountry);
    }
    return [...codes].sort((a, b) => countryLabel(a).localeCompare(countryLabel(b), "fr"));
  }, [rates]);

  const visible = useMemo(
    () =>
      rates.filter(
        (rate) =>
          (destination === "*" || rate.toCountry === destination) &&
          (currency === "*" || rate.currency === currency),
      ),
    [rates, destination, currency],
  );

  // Prix d'entrée le plus bas (au kilo ou, à défaut, minimum facturé) : c'est
  // le repère « à partir de » que le client cherche en premier.
  const entry = useMemo(() => {
    const sorted = [...visible].sort(
      (a, b) => a.perKgCents * (a.minimumKg || 1) - b.perKgCents * (b.minimumKg || 1),
    );
    return sorted[0] ?? null;
  }, [visible]);

  if (rates.length === 0) {
    return (
      <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
        Aucun tarif n’est encore publié : demandez un devis, l’équipe vous
        répond sous 24 h.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      {/* Filtres : pays d'arrivée et devise. Les deux répondent à la même
          question du client ; les séparer dans deux écrans l'obligeait à
          chercher sa ligne dans un tableau de trente corridors. */}
      <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-line bg-surface p-3 sm:p-4">
        <label className="min-w-0 flex-1 text-[11px] font-medium text-muted">
          Je livre vers
          <select
            value={destination}
            onChange={(event) => setDestination(event.target.value)}
            className="mt-1 h-10 w-full rounded-xl border border-line bg-surface px-2.5 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
          >
            <option value="*">Tous les pays</option>
            {countries.map((code) => (
              <option key={code} value={code}>
                {countryLabel(code)}
              </option>
            ))}
          </select>
        </label>
        <label className="min-w-0 flex-1 text-[11px] font-medium text-muted">
          Devise
          <select
            value={currency}
            onChange={(event) => setCurrency(event.target.value)}
            className="mt-1 h-10 w-full rounded-xl border border-line bg-surface px-2.5 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
          >
            <option value="*">Toutes les devises</option>
            {currencies.map((code) => (
              <option key={code} value={code}>
                {currencyName(code)}
              </option>
            ))}
          </select>
        </label>
        {(destination !== "*" || currency !== "*") && (
          <button
            type="button"
            onClick={() => {
              setDestination("*");
              setCurrency("*");
            }}
            className="h-10 rounded-xl border border-line px-3 text-xs font-medium text-muted hover:border-brand/50 hover:text-brand-dark"
          >
            Tout voir
          </button>
        )}
      </div>

      {entry && (
        <p className="text-xs text-muted">
          <span className="font-semibold text-foreground">{visible.length}</span>{" "}
          {visible.length > 1 ? "liaisons publiées" : "liaison publiée"} · à partir de{" "}
          <span className="font-semibold text-brand-dark">
            {money(
              Math.max(entry.perKgCents * (entry.minimumKg || 1), entry.minimumCents),
              entry.currency,
            )}
          </span>{" "}
          pour {entry.minimumKg || 1} kg
          {entry.toCountry === "*"
            ? " vers toutes les destinations"
            : ` vers ${countryLabel(entry.toCountry)}`}
          {entry.leadTime ? ` · ${entry.leadTime}` : ""}
        </p>
      )}

      {/* Tableau au bureau, cartes sur téléphone : sept colonnes ne tiennent pas
          dans 390 px, et un tableau qui déborde horizontalement cache justement
          le prix. */}
      <div className="hidden overflow-hidden rounded-2xl border border-line bg-surface md:block">
        <table className="w-full text-sm">
          <thead className="bg-black/[0.03] text-[11px] uppercase tracking-wide text-muted">
            <tr>
              <th className="px-4 py-2.5 text-left font-semibold">Liaison</th>
              <th className="px-4 py-2.5 text-right font-semibold">Au kilo</th>
              <th className="px-4 py-2.5 text-right font-semibold">Min. facturé</th>
              <th className="px-4 py-2.5 text-right font-semibold">Au m³</th>
              <th className="px-4 py-2.5 text-left font-semibold">Délai</th>
              <th className="px-4 py-2.5 text-left font-semibold">Devise</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {visible.map((rate) => (
              <tr key={`${rate.fromCountry}-${rate.toCountry}-${rate.mode}`}>
                <td className="px-4 py-3">
                  <p className="font-medium">
                    {countryLabel(rate.fromCountry)}{" "}
                    <span aria-hidden className="text-muted">
                      →
                    </span>{" "}
                    {countryLabel(rate.toCountry)}
                  </p>
                  <p className="text-[11px] text-muted">
                    {MODE_LABELS[rate.mode] ?? rate.mode}
                  </p>
                </td>
                <td className="px-4 py-3 text-right font-semibold tabular-nums">
                  {money(rate.perKgCents, rate.currency)}
                </td>
                <td className="px-4 py-3 text-right tabular-nums">
                  {rate.minimumCents > 0 ? money(rate.minimumCents, rate.currency) : "—"}
                  <span className="block text-[11px] font-normal text-muted">
                    dès {rate.minimumKg || 1} kg
                  </span>
                </td>
                <td className="px-4 py-3 text-right tabular-nums">
                  {rate.perM3Cents > 0 ? money(rate.perM3Cents, rate.currency) : "—"}
                </td>
                <td className="px-4 py-3 text-muted">{rate.leadTime || "—"}</td>
                <td className="px-4 py-3">
                  <span className="rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-semibold text-brand-dark">
                    {rate.currency}
                  </span>
                </td>
              </tr>
            ))}
            {visible.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-sm text-muted">
                  Aucune liaison publiée dans cette devise.{" "}
                  <button
                    type="button"
                    onClick={() => {
                      setDestination("*");
                      setCurrency("*");
                    }}
                    className="font-medium text-brand hover:underline"
                  >
                    Tout voir
                  </button>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <ul className="space-y-2 md:hidden">
        {visible.map((rate) => (
          <li
            key={`${rate.fromCountry}-${rate.toCountry}-${rate.mode}`}
            className="rounded-2xl border border-line bg-surface p-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm font-medium">
                  {countryLabel(rate.fromCountry)} → {countryLabel(rate.toCountry)}
                </p>
                <p className="text-[11px] text-muted">
                  {MODE_LABELS[rate.mode] ?? rate.mode}
                  {rate.leadTime ? ` · ${rate.leadTime}` : ""}
                </p>
              </div>
              <span className="shrink-0 rounded-full bg-brand-soft px-2 py-0.5 text-[10px] font-semibold text-brand-dark">
                {rate.currency}
              </span>
            </div>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted">
              <span>
                <span className="font-semibold text-foreground">
                  {money(rate.perKgCents, rate.currency)}
                </span>{" "}
                / kg
              </span>
              {rate.minimumCents > 0 && (
                <span>
                  min.{" "}
                  <span className="font-medium text-foreground">
                    {money(rate.minimumCents, rate.currency)}
                  </span>
                </span>
              )}
              {rate.perM3Cents > 0 && (
                <span>
                  <span className="font-medium text-foreground">
                    {money(rate.perM3Cents, rate.currency)}
                  </span>{" "}
                  / m³
                </span>
              )}
            </div>
          </li>
        ))}
        {visible.length === 0 && (
          <li className="rounded-2xl border border-line bg-surface p-4 text-center text-sm text-muted">
            Aucune liaison dans cette devise.
          </li>
        )}
      </ul>

      {categories.length > 0 && (
        <section className="rounded-2xl border border-line bg-surface p-4">
          <h2 className="text-sm font-semibold">Supplément selon la marchandise</h2>
          <p className="mt-1 text-[11px] leading-relaxed text-muted">
            Il s’ajoute au prix de la liaison et il est déjà compris dans
            l’estimation. Une catégorie sans montant suit le tarif standard.
          </p>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {categories.map((fee) => (
              <li
                key={fee.code}
                className="rounded-xl border border-line px-3 py-2.5"
              >
                <p className="text-[13px] font-medium">{CARGO_LABELS[fee.code]}</p>
                <p className="mt-0.5 text-sm font-semibold text-brand-dark">
                  +{fee.percent} %
                  {fee.perKgCents > 0 && (
                    <span className="font-normal text-muted">
                      {" "}
                      · +{money(fee.perKgCents, fee.currency)} / kg
                    </span>
                  )}
                </p>
                {fee.note && <p className="mt-0.5 text-[11px] text-muted">{fee.note}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
