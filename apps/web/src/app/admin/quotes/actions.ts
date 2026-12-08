"use server";

import { revalidatePath } from "next/cache";
import {
  ApiError,
  CURRENCY_OPTIONS,
  updateQuote,
  type Currency,
  type QuoteStatus,
} from "@/lib/api";
import { readSession } from "@/lib/server-api";
import type { ActionState } from "@/lib/action-state";

/**
 * Suivi commercial d'une demande de devis.
 *
 * Trois principes :
 *  - le statut est validé ici **et** côté API (les deux listes viennent de la
 *    même définition, un statut inconnu ne doit pas partir) ;
 *  - un montant sans devise est refusé : « 950 000 » ne veut rien dire seul, et
 *    XAF n'est pas XOF ;
 *  - le message de retour reprend l'erreur réelle de l'API au lieu d'un
 *    « une erreur est survenue » qui n'aide personne.
 */

const STATUSES = new Set<QuoteStatus>([
  "NEW",
  "IN_PROGRESS",
  "QUOTED",
  "WON",
  "LOST",
  "CANCELLED",
]);

const CURRENCIES = new Set(CURRENCY_OPTIONS.map((option) => option.code));

function text(value: FormDataEntryValue | null): string {
  return typeof value === "string" ? value.trim() : "";
}

export async function saveQuoteDecision(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const id = text(formData.get("id"));
  if (!id) return { error: "Demande introuvable.", ok: null };

  const status = text(formData.get("status")) as QuoteStatus;
  if (!STATUSES.has(status)) {
    return { error: "Statut inconnu.", ok: null };
  }

  const amountText = text(formData.get("quotedAmount")).replace(",", ".");
  const amount = amountText === "" ? undefined : Number(amountText);
  if (amount !== undefined && (!Number.isFinite(amount) || amount < 0)) {
    return { error: "Le montant proposé doit être un nombre positif.", ok: null };
  }

  const currencyText = text(formData.get("currency"));
  const currency = currencyText ? (currencyText as Currency) : undefined;
  if (amount !== undefined && !currency) {
    return {
      error: "Précisez la devise du montant proposé (XAF et XOF ne sont pas interchangeables).",
      ok: null,
    };
  }
  if (currency && !CURRENCIES.has(currency)) {
    return { error: "Devise inconnue.", ok: null };
  }

  const session = await readSession();

  try {
    await updateQuote(
      id,
      {
        status,
        ...(amount !== undefined ? { quotedAmount: amount } : {}),
        ...(currency ? { currency } : {}),
        ...(formData.has("assignedTo")
          ? { assignedTo: text(formData.get("assignedTo")) || null }
          : {}),
        ...(formData.has("internalNote")
          ? { internalNote: text(formData.get("internalNote")) }
          : {}),
      },
      session,
    );
  } catch (cause) {
    if (cause instanceof ApiError) {
      return { error: cause.message, ok: null };
    }
    return {
      error: "L'API n'a pas répondu : la décision n'a pas été enregistrée.",
      ok: null,
    };
  }

  revalidatePath("/admin/quotes");
  return { error: null, ok: "Demande mise à jour." };
}
