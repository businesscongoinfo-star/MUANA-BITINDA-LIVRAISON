"use server";

import { revalidatePath } from "next/cache";
import {
  saveAdminSubscriptionConfig,
  validateAdminSubscription,
  type SubscriptionConfig,
} from "@/lib/api";
import { adminText } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";
import { readSession } from "@/lib/server-api";
import type { ActionState } from "@/lib/action-state";

/** Enregistre la configuration globale de l'abonnement. */
export async function saveSubscriptionConfigAction(
  _state: ActionState,
  patch: Partial<SubscriptionConfig>,
): Promise<ActionState> {
  const tr = adminText(await currentLocale());
  const session = await readSession();
  try {
    await saveAdminSubscriptionConfig(patch, session);
    revalidatePath("/admin/abonnement");
    return { error: null, ok: tr("abonnement/enregistre") };
  } catch (cause) {
    return {
      error: cause instanceof Error ? cause.message : tr("abonnement/probleme"),
      ok: null,
    };
  }
}

/** Valide ou refuse le paiement déposé par un vendeur (formulaire rangée). */
export async function validateSubscriptionRowAction(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const tr = adminText(await currentLocale());
  const session = await readSession();
  const vendorId = String(formData.get("vendorId") ?? "");
  const action = formData.get("action") === "reject" ? "reject" : "validate";
  if (!vendorId) return { error: tr("abonnement/probleme"), ok: null };
  try {
    await validateAdminSubscription(vendorId, action, session);
    revalidatePath("/admin/abonnement");
    return {
      error: null,
      ok: action === "validate" ? tr("abonnement/valide") : tr("abonnement/refuse"),
    };
  } catch (cause) {
    return {
      error: cause instanceof Error ? cause.message : tr("abonnement/probleme"),
      ok: null,
    };
  }
}
