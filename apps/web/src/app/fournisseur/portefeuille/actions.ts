"use server";

import { revalidatePath } from "next/cache";
import type { ActionState } from "@/lib/action-state";
import { ApiError, requestWithdrawal } from "@/lib/api";
import { adminText } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";
import { payoutBody } from "@/lib/payout-form";
import { readSession } from "@/lib/server-api";

/** Demande de retrait : l'API vérifie le solde, la direction envoie l'argent. */
export async function withdraw(_state: ActionState, formData: FormData): Promise<ActionState> {
  const text = adminText(await currentLocale());
  try {
    await requestWithdrawal(payoutBody(formData), await readSession());
  } catch (cause) {
    return {
      error: cause instanceof ApiError ? cause.message : text("decaissement/panne"),
      ok: null,
    };
  }
  revalidatePath("/fournisseur/portefeuille");
  return { error: null, ok: text("portefeuille/envoyee") };
}
