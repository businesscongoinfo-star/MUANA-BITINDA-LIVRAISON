"use server";

import { revalidatePath } from "next/cache";
import {
  ApiError,
  createCustomer,
  deleteCustomer,
  updateCustomer,
} from "@/lib/api";
import { readSession } from "@/lib/server-api";

export type FormState = {
  error: string | null;
  ok: string | null;
  /** La fiche a été effacée : l'écran de détail n'existe plus. */
  deleted?: boolean;
};

function text(value: FormDataEntryValue | null): string | undefined {
  const trimmed = typeof value === "string" ? value.trim() : "";
  return trimmed === "" ? undefined : trimmed;
}

export async function submitCustomer(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const fullName = text(formData.get("fullName"));
  const phone = text(formData.get("phone"));

  if (!fullName || fullName.length < 2) {
    return { error: "Le nom complet est obligatoire.", ok: null };
  }
  if (!phone || phone.replace(/\D/g, "").length < 6) {
    return { error: "Un numéro de téléphone valide est obligatoire.", ok: null };
  }

  const session = await readSession();

  try {
    await createCustomer(
      {
        type: text(formData.get("type")) ?? "INDIVIDUAL",
        fullName,
        phone,
        email: text(formData.get("email")),
        city: text(formData.get("city")),
        country: text(formData.get("country"))?.toUpperCase(),
        preferredLocale: text(formData.get("preferredLocale")),
        address: text(formData.get("address")),
        taxId: text(formData.get("taxId")),
        notes: text(formData.get("notes")),
      },
      session,
    );
  } catch (cause) {
    return {
      error:
        cause instanceof ApiError
          ? cause.message
          : "Impossible d'enregistrer le client.",
      ok: null,
    };
  }

  revalidatePath("/admin/customers");
  return { error: null, ok: `${fullName} a été enregistré.` };
}

/**
 * Supprime définitivement une fiche client.
 *
 * L'API efface le document quand aucune expédition ne cite la personne. Sinon
 * elle répond 409 avec un message métier (« expéditeur de N colis… ») que l'on
 * affiche tel quel : l'écran propose alors la désactivation, qui coupe l'espace
 * client sans rendre les reçus anonymes.
 */
export async function deleteCustomerAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const id = text(formData.get("id"));
  if (!id) return { error: "Client introuvable.", ok: null };

  const session = await readSession();

  try {
    await deleteCustomer(id, session);
  } catch (cause) {
    return {
      error:
        cause instanceof ApiError
          ? cause.message
          : "Impossible de supprimer ce client.",
      ok: null,
    };
  }

  revalidatePath("/admin/customers");
  revalidatePath(`/admin/customers/${id}`);
  revalidatePath("/admin/shipments");
  return {
    error: null,
    ok: "Client supprimé : sa fiche a disparu du fichier clients.",
    deleted: true,
  };
}

/** Suspend l'accès d'un client (réversible), sans toucher à ses dossiers. */
export async function setCustomerActive(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const id = text(formData.get("id"));
  const active = formData.get("active") === "true";
  if (!id) return { error: "Client introuvable.", ok: null };

  const session = await readSession();

  try {
    await updateCustomer(id, { isActive: active }, session);
  } catch (cause) {
    return {
      error:
        cause instanceof ApiError
          ? cause.message
          : "Impossible de changer le statut du client.",
      ok: null,
    };
  }

  revalidatePath("/admin/customers");
  revalidatePath(`/admin/customers/${id}`);
  return {
    error: null,
    ok: active
      ? "Accès rétabli : le client peut de nouveau suivre ses colis."
      : "Accès suspendu : le client ne peut plus consulter ses colis.",
  };
}
