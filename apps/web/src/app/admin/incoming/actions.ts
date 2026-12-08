"use server";

import { revalidatePath } from "next/cache";
import {
  ApiError,
  confirmPickup,
  markAvailable,
  markInboxRead,
  receiveShipment,
  retryNotification,
  runNotificationQueue,
  transferShipment,
  updateIncident,
} from "@/lib/api";
import { readSession } from "@/lib/server-api";

/**
 * Actions serveur du module inter-bureaux.
 *
 * Elles passent par le jeton de la session serveur : le navigateur n'appelle
 * jamais l'API directement, et une action ne peut pas être rejouée depuis un
 * autre compte que celui qui est connecté.
 */

export type ActionState = { error: string | null; message?: string | null };

const text = (value: FormDataEntryValue | null): string | undefined => {
  const trimmed = typeof value === "string" ? value.trim() : "";
  return trimmed === "" ? undefined : trimmed;
};

const numberValue = (value: FormDataEntryValue | null): number | undefined => {
  const raw = text(value);
  if (raw === undefined) return undefined;
  const parsed = Number(raw.replace(",", "."));
  return Number.isFinite(parsed) ? parsed : undefined;
};

const explain = (cause: unknown): string => {
  if (cause instanceof ApiError) {
    // Messages de l'API déjà rédigés pour l'agent (bureau manquant, écart de
    // poids, colis déjà reçu…) : on ne les remplace pas par un texte générique.
    if (cause.status === 401) return "Session expirée : reconnectez-vous.";
    if (cause.status === 403) {
      return "Votre rôle ne permet pas cette action.";
    }
    return cause.message;
  }
  return "L'API n'a pas répondu. Réessayez dans un instant.";
};

/** Réception physique : le geste central du bureau d'arrivée. */
export async function receiveAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const id = text(formData.get("shipmentId"));
  if (!id) return { error: "Colis introuvable." };

  const condition = text(formData.get("condition")) as
    | "GOOD"
    | "DAMAGED"
    | "PARTIAL"
    | "MISSING"
    | undefined;

  const photoUrl = text(formData.get("photoUrl"));

  try {
    const session = await readSession();
    await receiveShipment(
      id,
      {
        trackingNumber: text(formData.get("trackingNumber")),
        weightKg: numberValue(formData.get("weightKg")),
        volumeM3: numberValue(formData.get("volumeM3")),
        condition: condition ?? "GOOD",
        availableForPickup: text(formData.get("available")) === "1",
        courierId: text(formData.get("courierId")),
        photoUrls: photoUrl ? [photoUrl] : undefined,
        note: text(formData.get("note")),
      },
      session,
    );
    revalidatePath("/admin/incoming");
    revalidatePath(`/admin/shipments/${id}`);
    return { error: null, message: "Réception enregistrée." };
  } catch (cause) {
    return { error: explain(cause) };
  }
}

export async function availableAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const id = text(formData.get("shipmentId"));
  if (!id) return { error: "Colis introuvable." };
  try {
    const session = await readSession();
    await markAvailable(id, session);
    revalidatePath("/admin/incoming");
    revalidatePath(`/admin/shipments/${id}`);
    return { error: null, message: "Colis marqué disponible au retrait." };
  } catch (cause) {
    return { error: explain(cause) };
  }
}

export async function pickupAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const id = text(formData.get("shipmentId"));
  if (!id) return { error: "Colis introuvable." };
  try {
    const session = await readSession();
    await confirmPickup(
      id,
      {
        pickedUpBy: text(formData.get("pickedUpBy")),
        note: text(formData.get("note")),
      },
      session,
    );
    revalidatePath("/admin/incoming");
    revalidatePath(`/admin/shipments/${id}`);
    return { error: null, message: "Retrait confirmé, dossier clôturé." };
  } catch (cause) {
    return { error: explain(cause) };
  }
}

export async function transferAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const id = text(formData.get("shipmentId"));
  const toAgencyId = text(formData.get("toAgencyId"));
  if (!id) return { error: "Colis introuvable." };
  if (!toAgencyId) return { error: "Choisissez le bureau qui reçoit le colis." };

  try {
    const session = await readSession();
    await transferShipment(
      id,
      {
        toAgencyId,
        reference: text(formData.get("reference")),
        note: text(formData.get("note")),
      },
      session,
    );
    revalidatePath("/admin/incoming");
    revalidatePath(`/admin/shipments/${id}`);
    return {
      error: null,
      message:
        "Dossier transmis. Le bureau d'arrivée doit confirmer la réception physique.",
    };
  } catch (cause) {
    return { error: explain(cause) };
  }
}

export async function markInboxReadAction(): Promise<ActionState> {
  try {
    const session = await readSession();
    const result = await markInboxRead(undefined, session);
    revalidatePath("/admin/incoming");
    return { error: null, message: `${result.updated} message(s) marqué(s) comme lus.` };
  } catch (cause) {
    return { error: explain(cause) };
  }
}

/** Traite la file d'envoi (rattrapage des échecs fournisseur). */
export async function runQueueAction(): Promise<ActionState> {
  try {
    const session = await readSession();
    const report = await runNotificationQueue(20, session);
    revalidatePath("/admin/notifications");
    return {
      error: null,
      message: `${report.processed} message(s) traités : ${report.sent} envoyés, ${report.failed} en échec, ${report.scheduled} reprogrammés.`,
    };
  } catch (cause) {
    return { error: explain(cause) };
  }
}

export async function retryNotificationAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const id = text(formData.get("id"));
  if (!id) return { error: "Message introuvable." };
  try {
    const session = await readSession();
    await retryNotification(id, session);
    revalidatePath("/admin/notifications");
    return { error: null, message: "Message relancé." };
  } catch (cause) {
    return { error: explain(cause) };
  }
}

export async function resolveIncidentAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const id = text(formData.get("id"));
  if (!id) return { error: "Incident introuvable." };
  try {
    const session = await readSession();
    await updateIncident(
      id,
      {
        status: (text(formData.get("status")) ?? "RESOLVED") as string,
        resolution: text(formData.get("resolution")),
      },
      session,
    );
    revalidatePath("/admin/incidents");
    return { error: null, message: "Incident mis à jour." };
  } catch (cause) {
    return { error: explain(cause) };
  }
}
