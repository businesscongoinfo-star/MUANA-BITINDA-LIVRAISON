"use server";

import { revalidatePath } from "next/cache";
import { ApiError, updateCustomer, updateShipment } from "@/lib/api";
import { readSession } from "@/lib/server-api";
import type { ActionState } from "@/lib/action-state";

/**
 * Corrections après coup.
 *
 * Le guichet saisit vite, parfois avec le client au téléphone : un poids, une
 * ville, un numéro mal tapé. Sans ces actions, la seule issue était de créer
 * un doublon ou de laisser l'erreur partir sur le reçu.
 */
/**
 * État des formulaires de correction.
 *
 * La valeur initiale vit dans `@/lib/action-state` : un fichier `"use server"`
 * ne peut exporter que des fonctions asynchrones.
 */
export type EditState = ActionState;

function text(value: FormDataEntryValue | null): string {
  return typeof value === "string" ? value.trim() : "";
}

function optional(value: FormDataEntryValue | null): string | undefined {
  const trimmed = text(value);
  return trimmed === "" ? undefined : trimmed;
}

function number(value: FormDataEntryValue | null): number | undefined {
  const raw = text(value).replace(",", ".");
  if (raw === "") return undefined;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export async function saveShipmentEdits(
  _previous: EditState,
  formData: FormData,
): Promise<EditState> {
  const id = text(formData.get("id"));
  if (!id) return { error: "Expédition introuvable.", ok: null };

  const description = optional(formData.get("description"));
  const weightKg = number(formData.get("weightKg"));
  const price = number(formData.get("price"));
  const quantity = number(formData.get("quantity"));

  if (weightKg !== undefined && weightKg <= 0) {
    return { error: "Le poids doit être supérieur à 0 kg.", ok: null };
  }
  if (price !== undefined && price < 0) {
    return { error: "Le prix ne peut pas être négatif.", ok: null };
  }
  if (quantity !== undefined && quantity < 1) {
    return { error: "La quantité doit être au moins 1.", ok: null };
  }

  const input: Record<string, unknown> = {};
  if (description !== undefined) input.description = description;
  if (weightKg !== undefined) input.weightKg = weightKg;
  if (price !== undefined) input.price = price;
  if (quantity !== undefined) input.quantity = Math.round(quantity);

  const originCity = optional(formData.get("originCity"));
  const destinationCity = optional(formData.get("destinationCity"));
  const notes = optional(formData.get("notes"));
  const expectedAt = optional(formData.get("expectedAt"));
  const paymentStatus = optional(formData.get("paymentStatus"));
  const priority = optional(formData.get("priority"));
  // Photo choisie depuis l'appareil ou la galerie : elle a déjà été envoyée au
  // stockage, on enregistre seulement son URL sur le dossier.
  const photoUrl = optional(formData.get("photoUrl"));

  if (originCity !== undefined) input.originCity = originCity;
  if (destinationCity !== undefined) input.destinationCity = destinationCity;
  if (notes !== undefined) input.notes = notes;
  if (expectedAt !== undefined) input.expectedAt = expectedAt;
  if (paymentStatus !== undefined) input.paymentStatus = paymentStatus;
  if (priority !== undefined) input.priority = priority;
  if (photoUrl !== undefined) input.photoUrl = photoUrl;
  if (formData.get("currency")) {
    input.currency = text(formData.get("currency"));
  }

  if (Object.keys(input).length === 0) {
    return { error: null, ok: "Aucune modification à enregistrer." };
  }

  const session = await readSession();

  try {
    await updateShipment(id, input, session);
  } catch (cause) {
    return {
      error:
        cause instanceof ApiError
          ? cause.message
          : "Correction non enregistrée pour le moment.",
      ok: null,
    };
  }

  revalidatePath(`/admin/shipments/${id}`);
  revalidatePath("/admin/shipments");
  return { error: null, ok: "Corrections enregistrées." };
}

export async function saveCustomerEdits(
  _previous: EditState,
  formData: FormData,
): Promise<EditState> {
  const id = text(formData.get("id"));
  if (!id) return { error: "Client introuvable.", ok: null };

  const fullName = optional(formData.get("fullName"));
  const phone = optional(formData.get("phone"));
  const email = optional(formData.get("email"));

  if (fullName !== undefined && fullName.length < 2) {
    return { error: "Le nom doit contenir au moins 2 caractères.", ok: null };
  }
  if (phone !== undefined && phone.replace(/\D/g, "").length < 6) {
    return { error: "Le numéro de téléphone semble incomplet.", ok: null };
  }
  if (email !== undefined && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { error: "L'adresse e-mail est invalide.", ok: null };
  }

  const input: Record<string, unknown> = {};
  const country = optional(formData.get("country"))?.toUpperCase();
  if (country !== undefined) input.country = country;
  const locale = optional(formData.get("preferredLocale"));
  if (locale !== undefined) input.preferredLocale = locale;

  for (const key of ["fullName", "phone", "email", "city", "address", "notes"]) {
    const value = optional(formData.get(key));
    if (value !== undefined) input[key] = value;
  }

  if (Object.keys(input).length === 0) {
    return { error: null, ok: "Aucune modification à enregistrer." };
  }

  const session = await readSession();

  try {
    await updateCustomer(id, input, session);
  } catch (cause) {
    return {
      error:
        cause instanceof ApiError
          ? cause.message
          : "Correction non enregistrée pour le moment.",
      ok: null,
    };
  }

  revalidatePath(`/admin/customers/${id}`);
  revalidatePath("/admin/customers");
  revalidatePath("/admin/shipments");
  return { error: null, ok: "Fiche client mise à jour." };
}
