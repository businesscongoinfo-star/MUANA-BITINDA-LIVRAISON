"use server";

import { revalidatePath } from "next/cache";
import {
  ApiError,
  CURRENCY_OPTIONS,
  updateDeliveryRequest,
  type Currency,
  type DeliveryRequestStatus,
} from "@/lib/api";
import { readSession } from "@/lib/server-api";
import type { ActionState } from "@/lib/action-state";

/**
 * Traitement d'une demande de livraison par l'agence.
 *
 * Le tarif n'est jamais déduit : il est saisi, avec sa devise. Deux monnaies
 * de même nom ne se convertissent pas (« franc CFA » d'Afrique centrale et
 * d'Afrique de l'Ouest n'ont pas la même valeur) : le formulaire demande
 * toujours la devise, et l'API la revérifie.
 */

function text(value: FormDataEntryValue | null): string {
  return typeof value === "string" ? value.trim() : "";
}

const CURRENCIES = new Set(CURRENCY_OPTIONS.map((option) => option.code));

const STATUSES = new Set<DeliveryRequestStatus>([
  "PENDING",
  "REVIEWING",
  "QUOTED",
  "ACCEPTED",
  "REJECTED",
  "COMPLETED",
]);

export async function saveRequestDecision(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const id = text(formData.get("id"));
  if (!id) return { error: "Demande introuvable.", ok: null };

  const rawStatus = text(formData.get("status")) as DeliveryRequestStatus;
  if (!STATUSES.has(rawStatus)) {
    return { error: "Statut inconnu.", ok: null };
  }

  const priceText = text(formData.get("quotedPrice")).replace(",", ".");
  const price = priceText === "" ? undefined : Number(priceText);
  if (price !== undefined && (!Number.isFinite(price) || price <= 0)) {
    return { error: "Le devis doit être un montant supérieur à zéro.", ok: null };
  }

  const rawCurrency = text(formData.get("quotedCurrency")) as Currency;
  if (price !== undefined && !CURRENCIES.has(rawCurrency)) {
    return {
      error: "Précisez la devise du devis (XAF et XOF ne sont pas interchangeables).",
      ok: null,
    };
  }

  const session = await readSession();

  try {
    await updateDeliveryRequest(
      id,
      {
        status: rawStatus,
        quotedPrice: price,
        quotedCurrency: price === undefined ? undefined : rawCurrency,
        reply: text(formData.get("reply")) || undefined,
      },
      session,
    );
  } catch (cause) {
    return {
      error:
        cause instanceof ApiError
          ? cause.message
          : "Impossible d’enregistrer la décision.",
      ok: null,
    };
  }

  revalidatePath("/admin/delivery-requests");
  return { error: null, ok: "Demande mise à jour." };
}
