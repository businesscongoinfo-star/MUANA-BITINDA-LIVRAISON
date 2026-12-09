import { DEFAULT_LOCALE, isLocale, type Locale } from "@mb/shared";
import { en } from "./dictionaries/en";
import { fr } from "./dictionaries/fr";
import { pt } from "./dictionaries/pt";
import type { Dictionary } from "./types";

export type { Dictionary };
export type { Locale } from "@mb/shared";

export const DICTIONARIES: Record<Locale, Dictionary> = { fr, en, pt };

/** Dictionnaire d'une langue ; retombe sur le français si la valeur est inconnue. */
export function dictionary(locale: Locale | string | undefined): Dictionary {
  return DICTIONARIES[isLocale(locale) ? locale : DEFAULT_LOCALE];
}

/**
 * Formate une date dans la langue affichée.
 *
 * Les dates du site étaient figées en `fr-FR` : un visiteur anglophone lisait
 * « 31 déc. » au milieu d'une page anglaise.
 */
export function dateLocale(locale: Locale): string {
  return locale === "en" ? "en-GB" : locale === "pt" ? "pt-BR" : "fr-FR";
}
