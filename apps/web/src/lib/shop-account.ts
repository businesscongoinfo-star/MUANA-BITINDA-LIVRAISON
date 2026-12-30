/**
 * Portes d'entrée du compte boutique.
 *
 * Une boutique n'est pas un client : son inscription et sa connexion ont leurs
 * propres pages, et rien ne doit la renvoyer vers `/compte` ou `/login`.
 */
export const SHOP_SIGN_IN = "/connexion-boutique";
export const SHOP_OPEN = "/ouvrir-ma-boutique";
export const SHOP_HOME = "/fournisseur";

/** Retour après connexion : uniquement dans l'espace boutique. */
export function shopReturn(value: string | string[] | undefined): string {
  const path = Array.isArray(value) ? value[0] : value;
  return path && isShopPath(path) ? path : SHOP_HOME;
}

/** Vrai pour une page du back-office de la boutique. */
export function isShopPath(path: string | null | undefined): boolean {
  return path === SHOP_HOME || Boolean(path?.startsWith(`${SHOP_HOME}/`) || path?.startsWith(`${SHOP_HOME}?`));
}
