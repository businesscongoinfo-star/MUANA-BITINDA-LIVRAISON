"use server";

import { revalidatePath } from "next/cache";
import {
  ApiError,
  cancelClientRequest,
  createClientRequest,
  deleteClientMe,
  saveClientMe,
} from "@/lib/api";
import { readSession } from "@/lib/server-api";
import type { ActionState } from "@/lib/action-state";

/**
 * Actions de l'espace client.
 *
 * Elles passent par le serveur Next.js (et non directement par le navigateur)
 * pour deux raisons : le jeton de session y est déjà lu depuis le cookie, et
 * aucune donnée personnelle ne transite par une URL.
 */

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

function failure(cause: unknown, fallback: string): ActionState {
  return {
    error: cause instanceof ApiError ? cause.message : fallback,
    ok: null,
  };
}

/** Supprime le compte connecté ; `code` dit pourquoi l'API refuse. */
export async function removeAccount(): Promise<{ ok: boolean; code?: string }> {
  try {
    await deleteClientMe(await readSession());
    return { ok: true };
  } catch (cause) {
    return { ok: false, code: cause instanceof ApiError ? cause.code : undefined };
  }
}

/** Dépose une demande de livraison. */
export async function submitRequest(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const recipientName = text(formData.get("recipientName"));
  const recipientPhone = text(formData.get("recipientPhone"));
  const description = text(formData.get("description"));

  if (recipientName.length < 2) {
    return { error: "Indiquez le nom du destinataire.", ok: null };
  }
  if (recipientPhone.replace(/\D/g, "").length < 6) {
    return {
      error: "Indiquez un numéro de téléphone joignable pour le destinataire.",
      ok: null,
    };
  }
  if (description.length < 2) {
    return { error: "Décrivez ce que vous souhaitez envoyer.", ok: null };
  }

  const weight = number(formData.get("weightKg"));
  if (weight !== undefined && weight <= 0) {
    return { error: "Le poids doit être supérieur à zéro.", ok: null };
  }

  const quantity = number(formData.get("quantity"));
  if (quantity !== undefined && quantity < 1) {
    return { error: "Il faut au moins un colis.", ok: null };
  }

  const session = await readSession();

  try {
    await createClientRequest(
      {
        recipientName,
        recipientPhone,
        recipientCity: optional(formData.get("recipientCity")),
        recipientAddress: optional(formData.get("recipientAddress")),
        description,
        quantity: quantity === undefined ? undefined : Math.round(quantity),
        weightKg: weight,
        pickupCity: optional(formData.get("pickupCity")),
        pickupAddress: optional(formData.get("pickupAddress")),
        pickupRequested: formData.get("pickupRequested") === "on",
        preferredDate: optional(formData.get("preferredDate")),
        notes: optional(formData.get("notes")),
      },
      session,
    );
  } catch (cause) {
    return failure(cause, "Impossible d’enregistrer votre demande.");
  }

  revalidatePath("/compte/espace");
  return {
    error: null,
    ok: "Demande envoyée. L’agence vous répond avec un devis.",
  };
}

/** Annule une demande encore en attente. */
export async function cancelRequest(formData: FormData): Promise<void> {
  const id = text(formData.get("id"));
  if (!id) return;

  const session = await readSession();
  try {
    await cancelClientRequest(id, session);
  } catch {
    // Annulation impossible (déjà traitée) : la page reflète l'état réel à la
    // prochaine lecture, inutile d'afficher une erreur bloquante.
  }
  revalidatePath("/compte/espace");
}

/** Corrige ses coordonnées (nom, téléphone, ville, pays). */
export async function saveProfile(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const fullName = text(formData.get("fullName"));
  const phone = text(formData.get("phone"));

  if (fullName.length < 2) {
    return { error: "Indiquez votre nom complet.", ok: null };
  }
  if (phone && phone.replace(/\D/g, "").length < 6) {
    return { error: "Ce numéro de téléphone semble incomplet.", ok: null };
  }

  // Le code pays vient d'un sélecteur fermé (liste ISO) : deux lettres, ou
  // rien. Une saisie libre laisserait passer « France » ou « cg ».
  const country = optional(formData.get("country"))?.toUpperCase();
  if (country && !/^[A-Z]{2}$/.test(country)) {
    return { error: "Choisissez votre pays dans la liste.", ok: null };
  }

  const session = await readSession();

  try {
    await saveClientMe(
      {
        fullName,
        phone: phone || undefined,
        city: optional(formData.get("city")),
        country,
        type:
          text(formData.get("type")) === "COMPANY" ? "COMPANY" : "INDIVIDUAL",
      },
      session,
    );
  } catch (cause) {
    return failure(cause, "Impossible d’enregistrer vos coordonnées.");
  }

  revalidatePath("/compte/espace");
  return { error: null, ok: "Coordonnées mises à jour." };
}
