"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { DEFAULT_LOCALE, isLocale, type Locale } from "@mb/shared";
import { dictionary, type Dictionary } from "./index";
import { ALL_FEATURES, type SiteFeatures } from "../api";
import { DEFAULT_BRAND, setBrand, type Brand } from "../brand";

/**
 * Langue courante, disponible dans les composants clients.
 *
 * Les pages serveur lisent la langue par cookie (`currentDictionary`). Les
 * formulaires d'administration, eux, sont des composants clients : ils ne
 * peuvent pas lire les cookies sans tirer `next/headers` dans le bundle du
 * navigateur. Le layout serveur pose donc la langue une fois dans ce contexte,
 * et chaque formulaire n'a plus qu'à appeler `useDictionary()`.
 *
 * Le repli est le français : un composant monté hors du fournisseur (test,
 * histoire isolée) affiche du texte plutôt que de planter.
 */
const LocaleContext = createContext<{ locale: Locale; brand: Brand; features: SiteFeatures }>({
  locale: DEFAULT_LOCALE,
  brand: DEFAULT_BRAND,
  features: ALL_FEATURES,
});

export function LocaleProvider({
  locale,
  brand,
  features,
  children,
}: {
  locale: Locale;
  brand: Brand;
  features: SiteFeatures;
  children: ReactNode;
}) {
  // Posé avant le rendu des enfants : leurs textes lisent le nom directement.
  setBrand(brand);
  const value = useMemo(
    () => ({ locale: isLocale(locale) ? locale : DEFAULT_LOCALE, brand, features }),
    [locale, brand, features],
  );
  return (
    <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>
  );
}

/** Langue active des composants clients. */
export function useLocale(): Locale {
  return useContext(LocaleContext).locale;
}

/** Nom et logo de la plateforme, dans un composant client. */
export function useBrand(): Brand {
  return useContext(LocaleContext).brand;
}

/** Services ouverts par l'administration, dans un composant client. */
export function useFeatures(): SiteFeatures {
  return useContext(LocaleContext).features;
}

/** Langue + dictionnaire pour un composant client. */
export function useDictionary(): { locale: Locale; t: Dictionary } {
  const locale = useLocale();
  // `dictionary` garde déjà son résultat en mémoire, nom compris.
  return { locale, t: dictionary(locale) };
}
