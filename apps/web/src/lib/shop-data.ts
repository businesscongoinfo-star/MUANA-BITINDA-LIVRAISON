import { cache } from "react";
import {
  getPaymentMethods,
  getShopProducts,
  getShopSettings,
  type PaymentOffer,
  type ShopProduct,
} from "@/lib/api";

/**
 * Lectures communes aux pages de la boutique (serveur).
 *
 * `cache` : une page et ses métadonnées lisent le même catalogue sans refaire
 * l'appel. `failed` distingue « rien en vente » de « l'API ne répond pas » —
 * les deux donnaient le même écran « aucun article publié ».
 */
export const loadCatalogue = cache(
  async (): Promise<{ products: ShopProduct[]; failed: boolean }> => {
    try {
      const { products } = await getShopProducts();
      return { products, failed: false };
    } catch {
      return { products: [], failed: true };
    }
  },
);

export const loadShopSettings = cache(getShopSettings);

/** Pays d'où l'on peut payer en ligne ; `null` si la passerelle est fermée. */
export const paymentOffer = cache(async (): Promise<PaymentOffer | null> => {
  const monerails = (await getPaymentMethods().catch(() => null))?.monerails;
  if (!monerails?.configured) return null;
  return {
    countries: monerails.countries ?? [{ code: monerails.country, currency: monerails.currency }],
    convertible: monerails.convertible ?? [],
  };
});

/** Vrai si le Mobile Money est ouvert sur ce serveur. */
export const mobileMoneyOpen = async (): Promise<boolean> =>
  ((await paymentOffer())?.countries.length ?? 0) > 0;
