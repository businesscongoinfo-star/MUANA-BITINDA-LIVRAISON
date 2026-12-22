"use server";

import { revalidatePath } from "next/cache";
import { API_URL, savePartnersApi, type Partner } from "@/lib/api";
import { adminText } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";
import { readSession } from "@/lib/server-api";
import type { ActionState } from "@/lib/action-state";

/** État de la sauvegarde de la liste. */
export type PartnersState = ActionState;

/**
 * Remplace la liste entière des partenaires.
 *
 * Une seule écriture pour toute l'écran : l'admin ajoute, réordonne et
 * masque localement, puis enregistre — le bandeau public est revalidé
 * dans la foulée.
 */
export async function savePartnersAction(
  partners: Partner[],
): Promise<PartnersState> {
  const tr = adminText(await currentLocale());
  const session = await readSession();
  try {
    await savePartnersApi(partners, session);
    revalidatePath("/admin/partenaires");
    revalidatePath("/");
    return { error: null, ok: tr("partenaires/enregistre") };
  } catch (cause) {
    return {
      error: cause instanceof Error ? cause.message : tr("partenaires/probleme"),
      ok: null,
    };
  }
}

/**
 * Envoie le logo d'un partenaire.
 *
 * Même chemin que les photos de l'API (`/files/photo`), en multipart —
 * le fichier est compressé côté navigateur avant de partir.
 */
export async function uploadPartnerLogoAction(
  formData: FormData,
): Promise<{ url: string | null; error: string | null }> {
  const tr = adminText(await currentLocale());
  const session = await readSession();
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { url: null, error: tr("partenaires/televerser") };
  }

  const body = new FormData();
  body.append("file", file);
  body.append("folder", "partners");
  try {
    const response = await fetch(`${API_URL}/files/photo`, {
      method: "POST",
      headers: { Authorization: `Bearer ${session.token}` },
      body,
    });
    const data = (await response.json().catch(() => null)) as {
      url?: string;
      message?: string;
    } | null;
    if (!response.ok || !data?.url) {
      return {
        url: null,
        error: data?.message ?? tr("partenaires/probleme"),
      };
    }
    return { url: data.url, error: null };
  } catch {
    return { url: null, error: tr("partenaires/probleme") };
  }
}
