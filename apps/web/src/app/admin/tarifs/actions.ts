"use server";

import { revalidatePath } from "next/cache";
import {
  ApiError,
  deleteShippingRate,
  saveCategoryFees,
  saveShippingRate,
  type CategoryFee,
} from "@/lib/api";
import { CARGO_CATEGORIES, isCargoCategory, type CargoCategory } from "@mb/shared";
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

/**
 * Suppléments par catégorie de marchandise.
 *
 * Le pourcentage vient du formulaire (`percent-<CODE>`), le supplément fixe au
 * kilo (`perKg-<CODE>`) et l'interrupteur (`active-<CODE>`). Une case décochée
 * n'est **pas** envoyée par le navigateur : on lit donc les codes attendus, pas
 * ceux reçus — sinon décocher une catégorie ne l'aurait jamais désactivée.
 */
export async function saveCategoryFeeAction(
  _previous: RateState,
  formData: FormData,
): Promise<RateState> {
  const patch: Partial<Record<CargoCategory, Partial<CategoryFee>>> = {};

  for (const code of CARGO_CATEGORIES) {
    if (!isCargoCategory(code)) continue;
    const percentRaw = text(formData.get(`percent-${code}`));
    const perKgRaw = toCents(formData.get(`perKg-${code}`));

    const percent = percentRaw === undefined ? 0 : Number(percentRaw.replace(",", "."));
    if (Number.isNaN(percent) || percent < 0 || percent > 200) {
      return {
        error: `Le pourcentage de la catégorie « ${code} » doit être compris entre 0 et 200.`,
        ok: null,
      };
    }
    if (Number.isNaN(perKgRaw)) {
      return {
        error: `Le supplément au kilo de la catégorie « ${code} » n’est pas un montant valide.`,
        ok: null,
      };
    }

    patch[code] = {
      percent,
      perKgCents: perKgRaw ?? 0,
      active: formData.get(`active-${code}`) === "on",
      note: text(formData.get(`note-${code}`)) ?? "",
    };
  }

  const session = await readSession();

  try {
    await saveCategoryFees(patch, session);
  } catch (cause) {
    return {
      error:
        cause instanceof ApiError
          ? cause.message
          : "Enregistrement impossible : le serveur n’a pas répondu.",
      ok: null,
    };
  }

  revalidatePath("/admin/tarifs");
  return {
    error: null,
    ok: "Suppléments enregistrés : ils s’ajoutent désormais au prix du corridor.",
  };
}
