"use client";

import { useCallback } from "react";
import { useLocale } from "../client";
import { adminText, type ScreenKey } from "./index";

/**
 * Traduction des écrans d'administration — version composant client.
 *
 * La même fonction `text(key)` existe côté serveur (`adminText(locale)` dans
 * `screens/index.ts`) : les écrans serveur lisent le cookie de langue, les
 * formulaires passent par ce hook. Dans les deux cas l'appel est identique,
 * ce qui permet de traduire un écran sans changer sa structure.
 */
export function useAdminText() {
  const locale = useLocale();
  return useCallback((key: ScreenKey) => adminText(locale)(key), [locale]);
}
