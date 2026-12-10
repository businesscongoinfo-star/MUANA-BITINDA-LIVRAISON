"use server";

import { revalidatePath } from "next/cache";
import {
  ApiError,
  deleteShippingRate,
  saveShippingRate,
} from "@/lib/api";
import { readSession } from "@/lib/server-api";

/**
 * Grille tarifaire : actions serveur.
 *
 * Les montants sont saisis en unités décimales au guichet (« 15,00 »), mais
 * stockés en **centimes** — jamais de flottant dans un prix, sinon 0,1 + 0,2
 * finit par produire des écarts de facturation.
 */

export type RateState = { error: string | null; ok: string | null };

/**
 * Convertit une saisie en centimes, en tolérant la virgule française.
 *
 * Renvoie `null` pour une saisie vide (champ facultatif) et `NaN` pour une
 * saisie invalide, que l'appelant refuse avec un message clair : « 15x » ne
 * doit pas devenir 15 silencieusement.
 */
function toCents(value: FormDataEntryValue | null): number | null {
  const raw = typeof value === "string" ? value.trim().replace(/\s/g, "").replace(",", ".") : "";
  if (raw === "") return null;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 0) return Number.NaN;
  return Math.round(parsed * 100);
}

function text(value: FormDataEntryValue | null): string | undefined {
  const trimmed = typeof value === "string" ? value.trim() : "";
  return trimmed === "" ? undefined : trimmed;
}

export async function saveRate(
  _previous: RateState,
  formData: FormData,
): Promise<RateState> {
  const perKgCents = toCents(formData.get("perKgCents"));
  const perM3Cents = toCents(formData.get("perM3Cents"));
  const minimumCents = toCents(formData.get("minimumCents"));

  for (const [name, value] of [
    ["prix au kilo", perKgCents],
    ["prix au m³", perM3Cents],
    ["minimum de facturation", minimumCents],
  ] as const) {
    if (Number.isNaN(value)) {
      return { error: `Le ${name} n’est pas un montant valide.`, ok: null };
    }
  }

  if (!perKgCents && !perM3Cents) {
    return {
      error: "Indiquez au moins un prix au kilo ou au mètre cube.",
      ok: null,
    };
  }

  const session = await readSession();

  try {
    await saveShippingRate(
      {
        fromCountry: text(formData.get("fromCountry")),
        toCountry: text(formData.get("toCountry")),
        perKgCents: perKgCents ?? 0,
        perM3Cents: perM3Cents ?? 0,
        minimumCents: minimumCents ?? 0,
        minimumKg: Number(formData.get("minimumKg")) || 1,
        currency: text(formData.get("currency")),
        leadTime: text(formData.get("leadTime")),
        mode: text(formData.get("mode")) as never,
      },
      session,
    );
  } catch (cause) {
    return {
      error:
        cause instanceof ApiError
          ? cause.message
          : "Enregistrement impossible : vérifiez la connexion.",
      ok: null,
    };
  }

  revalidatePath("/admin/tarifs");
  return { error: null, ok: "Tarif enregistré : les nouveaux colis l’appliquent." };
}

export async function removeRate(id: string): Promise<void> {
  const session = await readSession();
  await deleteShippingRate(id, session);
  revalidatePath("/admin/tarifs");
}
