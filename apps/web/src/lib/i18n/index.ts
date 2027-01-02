import { DEFAULT_LOCALE, isLocale, type Locale } from "@mb/shared";
import { en } from "./dictionaries/en";
import { fr } from "./dictionaries/fr";
import { pt } from "./dictionaries/pt";
import type { Dictionary } from "./types";
import { brandedTree } from "../brand";

export type { Dictionary };
export type { Locale } from "@mb/shared";

export const DICTIONARIES: Record<Locale, Dictionary> = { fr, en, pt };

/** Dictionnaire d'une langue ; retombe sur le français si la valeur est inconnue. */
export function dictionary(locale: Locale | string | undefined): Dictionary {
  return brandedTree(DICTIONARIES[isLocale(locale) ? locale : DEFAULT_LOCALE]);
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

/**
 * Remplace les `{jetons}` d'une phrase par leurs valeurs.
 *
 * Les phrases à trous (« L’API a répondu {status} : {message} ») restent
 * lisibles en traduction, et chaque langue place ses jetons où elle veut.
 * Un jeton sans valeur devient vide plutôt que de laisser « {message} » à
 * l'écran.
 */
export function fill(
  template: string,
  values: Record<string, string | number>,
): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) =>
    values[key] === undefined ? "" : String(values[key]),
  );
}
