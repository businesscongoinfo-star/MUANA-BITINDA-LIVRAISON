"use server";

import { revalidatePath } from "next/cache";
import { ApiError, saveContentApi } from "@/lib/api";
import { adminText } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";
import { readSession } from "@/lib/server-api";
import type { ActionState } from "@/lib/action-state";
import { CONTENT_KEYS, type ContentLocale } from "./content-keys";

/**
 * État des formulaires de contenus.
 *
 * La valeur initiale vit dans `@/lib/action-state` : un fichier `"use server"`
 * ne peut exporter que des fonctions asynchrones.
 */
export type ContentState = ActionState;

const LOCALES: readonly string[] = ["fr", "en", "pt"];

function text(value: FormDataEntryValue | null): string {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * Enregistre les contenus de l'accueil pour une langue.
 *
 * Chaque champ vide **supprime** sa surcharge : le texte du dictionnaire
 * redevient visible — c'est aussi le bouton « Réinitialiser » (drapeau
 * `reset`), qui soumet le formulaire avec des valeurs vides.
 */
export async function saveContent(
  _previous: ContentState,
  formData: FormData,
): Promise<ContentState> {
  const locale = text(formData.get("locale"));
  const tr = adminText(await currentLocale());
  if (!LOCALES.includes(locale)) {
    return { error: tr("contenus/msg-langue-inconnue"), ok: null };
  }

  const reset = formData.get("reset") === "1";
  const patch: Record<string, string> = {};
  for (const key of CONTENT_KEYS) {
    patch[key] = reset ? "" : text(formData.get(`field-${key}`));
  }

  const session = await readSession();
  try {
    await saveContentApi({ [locale as ContentLocale]: patch }, session);
  } catch (cause) {
    return {
      error:
        cause instanceof ApiError
          ? cause.message
          : tr("contenus/msg-erreur"),
      ok: null,
    };
  }

  // L'accueil est statique : sans invalidation, l'ancien texte resterait
  // servi jusqu'à la prochaine revalidation.
  revalidatePath("/");
  revalidatePath("/admin/contenus");
  return {
    error: null,
    ok: reset
      ? tr("contenus/msg-restaure")
      : tr("contenus/msg-enregistre"),
  };
}
