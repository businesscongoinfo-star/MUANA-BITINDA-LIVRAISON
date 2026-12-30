import { cache } from "react";
import {
  getPaymentMethods,
  getShopProducts,
  getShopSettings,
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

/** Vrai si le Mobile Money est ouvert sur ce serveur. */
export const mobileMoneyOpen = cache(async (): Promise<boolean> => {
  const methods = await getPaymentMethods().catch(() => null);
  return methods?.monerails?.configured === true;
});
