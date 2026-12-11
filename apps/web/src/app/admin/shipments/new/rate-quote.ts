"use server";

import type { CargoCategory } from "@mb/shared";
import { getPublicEstimate } from "@/lib/api";

/**
 * Prix indicatif d'un colis, demandé à la grille tarifaire.
 *
 * Le formulaire calculait son prix avec une formule locale (`base + kg × 9`),
 * sans aucun rapport avec la grille réglée dans « Tarifs d'expédition » : un
 * colis Congo → Congo pouvait être proposé à 8 USD au guichet alors que la
 * grille en annonçait 45. Deux barèmes coexistaient, et c'est celui qui
 * n'était réglé par personne qui s'appliquait.
 *
 * L'appel passe par l'API (route publique d'estimation) : aucun montant n'est
 * calculé dans le navigateur, et la grille reste l'unique source de vérité.
 */
export type RateQuote =
  | {
      available: true;
      totalCents: number;
      currency: string;
      leadTime: string;
      mode: string;
      /** Supplément de catégorie déjà compris dans `totalCents`. */
      categoryFeeCents: number;
    }
  | { available: false; reason: string };

export async function quoteShipment(input: {
  fromCountry: string;
  toCountry: string;
  weightKg: number;
  volumeM3: number;
  /** Nature de la marchandise : cosmétiques, médicaments et vivres coûtent plus. */
  category?: CargoCategory | "";
}): Promise<RateQuote> {
  try {
    const estimate = await getPublicEstimate({
      from: input.fromCountry,
      to: input.toCountry,
      weightKg: input.weightKg,
      volumeM3: input.volumeM3,
      category: input.category,
    });
    if (estimate.available) {
      return {
        ...estimate,
        categoryFeeCents: estimate.categoryFeeCents ?? 0,
      };
    }
    return {
      available: false,
      reason:
        "Aucun tarif publié pour ce corridor : saisissez le prix, ou complétez la grille dans Tarifs d’expédition.",
    };
  } catch {
    return {
      available: false,
      reason: "La grille tarifaire ne répond pas : saisissez le prix manuellement.",
    };
  }
}
