"use client";

import { useMemo, useState } from "react";
import {
  CARGO_CATEGORIES,
  CARGO_LABELS,
  type CargoCategory,
} from "@mb/shared";
import { getPublicEstimate } from "@/lib/api";
import type { Dictionary } from "@/lib/i18n";
import type { Locale } from "@mb/shared";

type EstimateText = Dictionary["estimate"];

type Answer =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "none" }
  | { kind: "error" }
  | {
      kind: "ok";
      totalCents: number;
      currency: string;
      leadTime: string;
      mode: string;
      categoryFeeCents: number;
    };

const money = (cents: number, currency: string, locale: Locale) =>
  new Intl.NumberFormat(locale === "en" ? "en-GB" : locale === "pt" ? "pt-BR" : "fr-FR", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(cents / 100);

/**
 * Estimation publique d'un envoi, sur la vitrine.
 *
 * La grille tarifaire était réglable depuis l'administration et servait déjà
 * la route `GET /api/public/estimate`, mais **rien sur le site ne l'appelait** :
 * un visiteur devait demander un devis à la main. Ici il choisit le corridor,
 * le poids et les dimensions, et reçoit le prix de la grille — le même que
 * celui utilisé au guichet.
 *
 * Deux choix assumés :
 *  - le calcul est fait **par l'API**, jamais dans le navigateur : un tarif
 *    recalculé côté client finirait par diverger de la grille ;
 *  - aucune donnée interne n'est exposée (prix au kilo, minimum de
 *    facturation, pondération volumétrique) : le visiteur voit un prix, un
 *    délai et un mode, pas la mécanique commerciale.
 */
export function ShippingEstimate({
  locale,
  t,
  countries,
  from: initialFrom,
  categories = [],
}: {
  locale: Locale;
  t: EstimateText;
  /** Pays de départ proposés (ceux du réseau, puis les corridors). */
  countries: { code: string; name: string }[];
  from?: string;
  /**
   * Catégories publiées (avec supplément). Absentes : le sélecteur reste mais
   * n'affiche que les familles sans majoration, et le prix ne bouge pas.
   */
  categories?: {
    code: CargoCategory;
    percent: number;
    perKgCents: number;
    currency?: string;
    note: string;
  }[];
}) {
  const [from, setFrom] = useState(initialFrom ?? countries[0]?.code ?? "CG");
  // Destination présélectionnée : la première proposée, qui est aussi celle du
  // corridor affiché en tête de grille. Un formulaire vide obligeait à ouvrir
  // deux listes avant de voir un seul prix.
  const [to, setTo] = useState(
    countries.find((country) => country.code !== (initialFrom ?? countries[0]?.code))?.code ?? "",
  );
  const [weight, setWeight] = useState("");
  // Cosmétiques, médicaments, vivres… La catégorie change le prix calculé par
  // le serveur : c'est elle qui déclenche le supplément réglé en administration.
  const [category, setCategory] = useState<CargoCategory | "">("");
  const [length, setLength] = useState("");
  const [width, setWidth] = useState("");
  const [height, setHeight] = useState("");
  const [answer, setAnswer] = useState<Answer>({ kind: "idle" });

  const destinations = useMemo(
    () => countries.filter((country) => country.code !== from),
    [countries, from],
  );

  // Changer de départ peut laisser une destination identique : la valeur est
  // ignorée à l'affichage comme au calcul, sans passer par un effet qui
  // réécrirait l'état (et ferait sauter le choix sous les doigts).
  const destination = to === from ? "" : to;

  const ask = async () => {
    if (!destination) {
      setAnswer({ kind: "idle" });
      return;
    }
    setAnswer({ kind: "loading" });
    try {
      const result = await getPublicEstimate({
        from,
        to: destination,
        weightKg: Number(weight.replace(",", ".")) || 0,
        lengthCm: Number(length) || 0,
        widthCm: Number(width) || 0,
        heightCm: Number(height) || 0,
        category,
      });
      setAnswer(
        result.available
          ? {
              kind: "ok",
              totalCents: result.totalCents,
              currency: result.currency,
              leadTime: result.leadTime,
              mode: result.mode,
              categoryFeeCents: result.categoryFeeCents ?? 0,
            }
          : { kind: "none" },
      );
    } catch {
      setAnswer({ kind: "error" });
    }
  };

  const field =
    "mt-1 h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/25";

  return (
    <section
      id="estimation"
      className="mt-8 scroll-mt-24 rounded-2xl border border-line bg-surface p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold">{t.title}</h2>
        <p className="text-[11px] text-muted">{t.hint}</p>
      </div>

      <form
        className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
        onSubmit={(event) => {
          event.preventDefault();
          void ask();
        }}
      >
        <label className="block">
          <span className="text-[11px] font-medium text-muted">{t.from}</span>
          <select
            value={from}
            onChange={(event) => setFrom(event.target.value)}
            className={field}
          >
            {countries.map((country) => (
              <option key={country.code} value={country.code}>
                {country.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="text-[11px] font-medium text-muted">{t.to}</span>
          <select
            value={destination}
            onChange={(event) => setTo(event.target.value)}
            required
            className={field}
          >
            <option value="">—</option>
            {destinations.map((country) => (
              <option key={country.code} value={country.code}>
                {country.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="text-[11px] font-medium text-muted">{t.weight}</span>
          <input
            value={weight}
            onChange={(event) => setWeight(event.target.value)}
            inputMode="decimal"
            placeholder="12"
            className={field}
          />
        </label>
        <label className="block">
          <span className="text-[11px] font-medium text-muted">{t.category}</span>
          <select
            value={category}
            onChange={(event) => setCategory(event.target.value as CargoCategory | "")}
            className={field}
          >
            <option value="">—</option>
            {CARGO_CATEGORIES.map((code) => (
              <option key={code} value={code}>
                {CARGO_LABELS[code]}
              </option>
            ))}
          </select>
        </label>
        <fieldset className="sm:col-span-2 lg:col-span-2">
          <legend className="text-[11px] font-medium text-muted">
            {t.dimensions}
          </legend>
          <div className="mt-1 flex items-center gap-2">
            {[
              { value: length, set: setLength, label: t.length },
              { value: width, set: setWidth, label: t.width },
              { value: height, set: setHeight, label: t.height },
            ].map((side) => (
              <label key={side.label} className="flex-1">
                <span className="sr-only">{side.label}</span>
                <input
                  value={side.value}
                  onChange={(event) => side.set(event.target.value)}
                  inputMode="numeric"
                  placeholder={side.label}
                  className={field}
                />
              </label>
            ))}
            <span className="text-[11px] text-muted">cm</span>
          </div>
        </fieldset>
        <div className="flex items-end">
          <button
            type="submit"
            disabled={answer.kind === "loading" || !destination}
            className="h-10 w-full rounded-xl bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
          >
            {answer.kind === "loading" ? t.calculating : t.calculate}
          </button>
        </div>
      </form>

      {answer.kind === "ok" && (
        <div className="mt-4 flex flex-wrap items-center gap-4 rounded-xl border border-brand/30 bg-brand/5 px-4 py-3">
          <div>
            <p className="text-[11px] text-muted">{t.result}</p>
            <p className="text-xl font-semibold text-brand-dark">
              {money(answer.totalCents, answer.currency, locale)}
            </p>
          </div>
          <div className="text-[11px] text-muted">
            <p>
              {t.delay} : <span className="font-medium text-foreground">{answer.leadTime}</span>
            </p>
            <p>
              {t.mode} : <span className="font-medium text-foreground">{answer.mode}</span>
            </p>
            {answer.categoryFeeCents > 0 && (
              <p>
                {t.breakdown} :{" "}
                <span className="font-medium text-foreground">
                  {money(answer.categoryFeeCents, answer.currency, locale)}
                </span>
              </p>
            )}
          </div>
          <p className="w-full text-[11px] leading-relaxed text-muted">{t.caveat}</p>
        </div>
      )}
      {answer.kind === "none" && (
        <p className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/15 px-4 py-3 text-xs text-amber-200">
          {t.none}
        </p>
      )}
      {answer.kind === "error" && (
        <p className="mt-4 rounded-xl border border-rose-500/30 bg-rose-500/15 px-4 py-3 text-xs text-rose-300">
          {t.error}
        </p>
      )}

      {/*
        La règle de majoration est publiée telle quelle : le client voit
        *pourquoi* un carton de médicaments coûte plus cher, au lieu de
        découvrir l'écart sur le prix final. Aucun tarif négocié par corridor
        n'est affiché ici — seulement le supplément par famille.
      */}
      <div className="mt-5 rounded-xl border border-line bg-black/[0.015] px-4 py-3">
        <p className="text-xs font-semibold">{t.categoriesTitle}</p>
        <p className="mt-0.5 text-[11px] text-muted">{t.categoriesIntro}</p>
        {categories && categories.length > 0 ? (
          <ul className="mt-2 flex flex-wrap gap-2">
            {categories.map((fee) => (
              <li
                key={fee.code}
                className="rounded-full border border-line bg-surface px-3 py-1 text-[11px]"
                title={fee.note || undefined}
              >
                <span className="font-medium">{CARGO_LABELS[fee.code]}</span>{" "}
                <span className="text-brand-dark">
                  +{fee.percent} %
                  {/* Chaque supplément fixe est libellé dans **sa** devise :
                      afficher 0,45 $ comme des FCFA changerait le prix du
                      simple au double. */}
                  {fee.perKgCents > 0
                    ? ` · +${money(fee.perKgCents, fee.currency ?? "USD", locale)} ${t.perKg}`
                    : ""}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-[11px] text-muted">{t.categoriesNone}</p>
        )}
      </div>
    </section>
  );
}
