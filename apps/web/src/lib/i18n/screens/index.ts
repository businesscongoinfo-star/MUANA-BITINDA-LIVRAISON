import type { Locale } from "@mb/shared";
import { screensFr } from "./fr";
import { screensEn } from "./en";
import { screensPt } from "./pt";
import { branded } from "../../brand";

/**
 * Textes d'administration par langue.
 *
 * L'administration compte plusieurs centaines de phrases réparties sur une
 * cinquantaine d'écrans ; les regrouper par section de dictionnaire aurait
 * produit un objet illisible et des conflits à chaque écran. Ici, la clé est
 * le repère : `"clients/titre"`, `"expeditions/nouvelle"`.
 *
 * Le français fait foi. Une clé absente en anglais ou en portugais retombe
 * sur le français — un écran lisible en français vaut mieux qu'un écran vide —
 * et `npm run check:i18n` signale les manques.
 */
const TABLES: Record<Locale, Record<string, string>> = {
  fr: screensFr,
  en: screensEn,
  pt: screensPt,
};

/**
 * Fonction de traduction d'un écran d'administration.
 *
 * `const text = adminText(locale);` puis `text("clients/titre")`. La clé est
 * typée : une faute de frappe dans un identifiant est une erreur de
 * compilation, pas un texte français qui surgit en pleine page anglaise.
 */
export type AdminTranslator = (key: keyof typeof screensFr) => string;

export function adminText(locale: Locale): AdminTranslator {
  const table = TABLES[locale] ?? screensFr;
  return (key) => branded(table[key] ?? screensFr[key]);
}

export { screensFr, screensEn, screensPt };
export type ScreenKey = keyof typeof screensFr;
