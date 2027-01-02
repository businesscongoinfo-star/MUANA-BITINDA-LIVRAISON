import { cookies } from "next/headers";
import {
  DEFAULT_LOCALE,
  isLocale,
  isLocalePreference,
  type Locale,
} from "@mb/shared";
import { dictionary, type Dictionary } from "./index";
import { getSiteSettings } from "../api";
import { makeBrand, setBrand } from "../brand";

/**
 * Cookie de langue choisi par le visiteur.
 *
 * `site` signifie « suivre le réglage de l'administration » ; une langue
 * explicite l'emporte sur ce réglage. Le cookie est posé par le sélecteur de
 * l'en-tête (action serveur), pas par le HTML : il survit aux visites suivantes.
 */
export const LOCALE_COOKIE = "mb_lang";

/**
 * Langue à afficher : choix du visiteur, sinon langue par défaut du site.
 *
 * Le repli ultime est le français : un réglage absent ou corrompu ne doit pas
 * laisser une page sans texte.
 */
export async function currentLocale(siteDefault?: string): Promise<Locale> {
  // Le nom de la plateforme fait partie des textes : il se charge avec la langue.
  setBrand(makeBrand(await getSiteSettings()));
  const store = await cookies();
  const preference = store.get(LOCALE_COOKIE)?.value;

  if (isLocalePreference(preference) && preference !== "site") {
    return preference;
  }
  return isLocale(siteDefault) ? siteDefault : DEFAULT_LOCALE;
}

/** Langue + dictionnaire en un appel (le cas courant d'une page publique). */
export async function currentDictionary(
  siteDefault?: string,
): Promise<{ locale: Locale; t: Dictionary }> {
  const locale = await currentLocale(siteDefault);
  return { locale, t: dictionary(locale) };
}
