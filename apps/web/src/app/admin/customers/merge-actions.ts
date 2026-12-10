"use server";

import { revalidatePath } from "next/cache";
import { ApiError, mergeCustomerDuplicates } from "@/lib/api";
import { readSession } from "@/lib/server-api";

/**
 * Fusion de fiches client en double.
 *
 * L'API réaffecte d'abord les colis des fiches absorbées vers celle qui est
 * conservée, puis les supprime : le suivi et les reçus continuent de nommer le
 * client. L'écran ne fait que choisir **laquelle** garder.
 */

export type MergeState = { error: string | null; ok: string | null };

export async function mergeCustomers(
  _previous: MergeState,
  formData: FormData,
): Promise<MergeState> {
  const keepId = String(formData.get("keepId") ?? "").trim();
  const mergeIds = formData
    .getAll("mergeIds")
    .map((value) => (typeof value === "string" ? value.trim() : ""))
    .filter((value) => value !== "" && value !== keepId);

  if (!keepId) return { error: "Fiche à conserver introuvable.", ok: null };
  if (mergeIds.length === 0) {
    return {
      error: "Cochez au moins une fiche à fusionner dans celle que vous gardez.",
      ok: null,
    };
  }

  const session = await readSession();

  try {
    const result = await mergeCustomerDuplicates({ keepId, mergeIds }, session);
    revalidatePath("/admin/customers");
    revalidatePath(`/admin/customers/${keepId}`);
    revalidatePath("/admin/shipments");
    return { error: null, ok: result.message };
  } catch (cause) {
    return {
      error:
        cause instanceof ApiError
          ? cause.message
          : "Fusion impossible pour le moment : réessayez.",
      ok: null,
    };
  }
}
