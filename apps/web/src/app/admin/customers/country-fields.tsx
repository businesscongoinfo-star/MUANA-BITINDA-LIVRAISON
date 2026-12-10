"use client";

import { searchCountries, getCountry, PRIORITY_COUNTRIES } from "@mb/shared";
import { useMemo, useState } from "react";

/**
 * Sélection du pays, de la langue et de l'indicatif téléphonique.
 *
 * Ce que le guichet constate sans ce champ : deux « Christian Mavinga » de
 * Pointe-Noire et de Kinshasa se ressemblent au téléphone, l'indicatif affiché
 * ne correspond pas toujours au numéro saisi, et un client angolais reçoit ses
 * avis en français.
 *
 * Trois décisions concrètes :
 *
 *  - **pays d'abord** ; l'indicatif du numéro en découle, et un numéro saisi
 *    sans indicatif reçoit le bon — on ne le manipule plus à la main ;
 *  - **langue déduite du pays**, modifiable : un client du Congo peut préférer
 *    l'anglais ;
 *  - **liste longue mais utilisable** : les pays du réseau et les destinations
 *    fréquentes en tête, puis 249 pays cherchables par nom français ou anglais.
 */

const input =
  "mt-1 h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/25";
const label = "block text-xs font-medium text-muted";

/** Langues proposées : celles du site et des messages. */
const LOCALES = [
  { code: "fr", label: "Français" },
  { code: "en", label: "English" },
  { code: "pt", label: "Português" },
];

/** Langue probable d'après le pays — même règle que l'API. */
export function localeForCountry(code: string): string {
  const country = getCountry(code);
  if (!country) return "fr";
  if (["ao", "mz", "pt", "br", "cv", "gw", "st"].includes(code.toLowerCase())) return "pt";
  if (
    ["ng", "gh", "ke", "tz", "ug", "zm", "zw", "za", "na", "gb", "us", "ae", "cn", "in"].includes(
      code.toLowerCase(),
    )
  ) {
    return "en";
  }
  return "fr";
}

/** Numéro local → numéro international, sans toucher à un numéro déjà complet. */
function hintedPhoneFor(value: string, dial: string): string {
  const trimmed = value.trim();
  if (!trimmed || trimmed.startsWith("+") || !dial) return value;
  return `${dial} ${trimmed}`;
}

export function CountryFields({
  defaultCountry = "",
  defaultLocale = "",
  defaultPhone = "",
}: {
  defaultCountry?: string;
  defaultLocale?: string;
  defaultPhone?: string;
}) {
  const [country, setCountry] = useState(defaultCountry);
  const [locale, setLocale] = useState(defaultLocale || localeForCountry(defaultCountry));
  const [search, setSearch] = useState("");
  const [phone, setPhone] = useState(defaultPhone);

  // Liste utile : réseau et corridors d'abord, puis tout le reste, filtré.
  const options = useMemo(() => {
    const priority = PRIORITY_COUNTRIES.map((code) => getCountry(code)).filter(
      (item): item is NonNullable<typeof item> => Boolean(item),
    );
    const rest = searchCountries(search);
    const merged = [...priority, ...rest];
    const seen = new Set<string>();
    return merged.filter((item) => {
      if (seen.has(item.code)) return false;
      seen.add(item.code);
      return true;
    });
  }, [search]);

  const dial = getCountry(country)?.phone ?? "";

  /**
   * Complète le numéro avec l'indicatif du pays choisi.
   *
   * On ne touche qu'à un numéro **local** : un numéro déjà international est
   * laissé tel quel, sinon un indicatif serait ajouté au mauvais endroit.
   */
  const hintedPhone = hintedPhoneFor(phone, dial);

  return (
    <>
      <label className={label}>
        Pays *
        <select
          name="country"
          required
          value={country}
          onChange={(event) => {
            const next = event.target.value;
            setCountry(next);
            setLocale(localeForCountry(next));
          }}
          className={input}
        >
          <option value="">Choisir…</option>
          {options.map((item) => (
            <option key={item.code} value={item.code}>
              {item.name} ({item.phone})
            </option>
          ))}
        </select>
      </label>

      <label className={label}>
        Langue de correspondance
        <select
          name="preferredLocale"
          value={locale}
          onChange={(event) => setLocale(event.target.value)}
          className={input}
        >
          {LOCALES.map((item) => (
            <option key={item.code} value={item.code}>
              {item.label}
            </option>
          ))}
        </select>
        <span className="mt-1 block text-[10px] text-muted">
          Avis de dépôt, reçus et messages.
        </span>
      </label>

      <label className={label}>
        Téléphone *
        <input
          name="phone"
          required
          type="tel"
          value={phone}
          onChange={(event) => setPhone(event.target.value)}
          // Au moment de quitter le champ, le numéro local reçoit l'indicatif
          // du pays : c'est **cette valeur** qui part au serveur, pas un
          // affichage indicatif qui laisserait le numéro incomplet en base.
          onBlur={() => setPhone((current) => hintedPhoneFor(current, dial))}
          placeholder={dial ? `${dial} 06 000 0000` : "+242 06 000 0000"}
          className={input}
        />
        {dial && phone && !phone.trim().startsWith("+") && (
          <span className="mt-1 block text-[10px] text-muted">
            Sera enregistré : <span className="font-mono">{hintedPhone}</span>
          </span>
        )}
      </label>

      <label className={label}>
        Rechercher un pays (liste complète)
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Angola, Portugal, Chine…"
          className={input}
        />
      </label>
    </>
  );
}
