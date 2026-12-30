"use server";

import { revalidatePath } from "next/cache";
import type { ActionState } from "@/lib/action-state";
import { ApiError, refreshFxRates, saveFxSettings, type FxPatch } from "@/lib/api";
import { adminText } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";
import { readSession } from "@/lib/server-api";

/** `null` : relire les taux du marché. Les droits sont vérifiés par l'API. */
export async function saveFx(_state: ActionState, patch: FxPatch | null): Promise<ActionState> {
  const text = adminText(await currentLocale());
  const session = await readSession();
  try {
    await (patch ? saveFxSettings(patch, session) : refreshFxRates(session));
  } catch (cause) {
    return { error: cause instanceof ApiError ? cause.message : text("change/panne"), ok: null };
  }
  revalidatePath("/admin/paiements");
  return { error: null, ok: text(patch ? "change/enregistre" : "change/actualises") };
}
