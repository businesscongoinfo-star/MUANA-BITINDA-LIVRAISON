"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { DEFAULT_LOCALE, isLocale, type Locale } from "@mb/shared";
import { dictionary, type Dictionary } from "./index";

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
const LocaleContext = createContext<Locale>(DEFAULT_LOCALE);

export function LocaleProvider({
  locale,
  children,
}: {
  locale: Locale;
  children: ReactNode;
}) {
  const value = isLocale(locale) ? locale : DEFAULT_LOCALE;
  return (
    <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>
  );
}

/** Langue active des composants clients. */
export function useLocale(): Locale {
  return useContext(LocaleContext);
}

/** Langue + dictionnaire pour un composant client. */
export function useDictionary(): { locale: Locale; t: Dictionary } {
  const locale = useLocale();
  return useMemo(() => ({ locale, t: dictionary(locale) }), [locale]);
}
