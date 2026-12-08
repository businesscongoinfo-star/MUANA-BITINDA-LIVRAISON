"use server";

import { revalidatePath } from "next/cache";
import { ApiError, createIncident, listShipments } from "@/lib/api";
import { readSession } from "@/lib/server-api";

export type ActionState = { error: string | null; message?: string | null };

const text = (value: FormDataEntryValue | null): string | undefined => {
  const trimmed = typeof value === "string" ? value.trim() : "";
  return trimmed === "" ? undefined : trimmed;
};

/**
 * Déclaration d'un incident depuis le numéro de suivi.
 *
 * On retrouve d'abord le colis par son numéro (comme le ferait un scan), puis
 * on l'inscrit : l'agent n'a jamais à manipuler d'identifiant interne, et le
 * périmètre est vérifié deux fois (recherche + création).
 */
export async function createIncidentAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const description = text(formData.get("description"));
  const type = text(formData.get("type"));
  if (!description || description.length < 5) {
    return { error: "Décrivez l'incident en quelques mots (5 caractères minimum)." };
  }
  if (!type) return { error: "Choisissez la nature de l'incident." };

  try {
    const session = await readSession();
    const tracking = text(formData.get("trackingNumber"));
    let shipmentId: string | undefined;

    if (tracking) {
      const found = await listShipments({ search: tracking, pageSize: 5 }, session);
      shipmentId = found.data.find(
        (row) => row.trackingNumber.toUpperCase() === tracking.toUpperCase(),
      )?.id;
      if (!shipmentId) {
        return { error: `Aucun colis ${tracking} dans votre périmètre.` };
      }
    }

    const photoUrl = text(formData.get("photoUrl"));
    await createIncident(
      {
        shipmentId,
        type,
        severity: text(formData.get("severity")) ?? "MEDIUM",
        description,
        photoUrls: photoUrl ? [photoUrl] : undefined,
      },
      session,
    );

    revalidatePath("/admin/incidents");
    if (shipmentId) revalidatePath(`/admin/shipments/${shipmentId}`);
    return { error: null, message: "Incident enregistré et client notifié." };
  } catch (cause) {
    if (cause instanceof ApiError) {
      return {
        error:
          cause.status === 403
            ? "Votre rôle ne permet pas de déclarer un incident."
            : cause.message,
      };
    }
    return { error: "L'API n'a pas répondu. Réessayez dans un instant." };
  }
}
