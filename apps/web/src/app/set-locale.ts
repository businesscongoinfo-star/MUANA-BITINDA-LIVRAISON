"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { isLocalePreference } from "@mb/shared";
import { LOCALE_COOKIE } from "@/lib/i18n/server";

/**
 * Mémorise la langue choisie par le visiteur.
 *
 * « site » revient à la langue par défaut de l'administration : un visiteur
 * peut donc annuler son choix. Un an de validité, `lax` : le cookie n'a aucune
 * valeur sensible, seulement une préférence d'affichage.
 */
export async function chooseLocale(value: string): Promise<void> {
  if (!isLocalePreference(value)) return;

  const store = await cookies();
  store.set(LOCALE_COOKIE, value, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
  });

  // Les pages rendues côté serveur portent la langue : on les revalide.
  revalidatePath("/", "layout");
}
