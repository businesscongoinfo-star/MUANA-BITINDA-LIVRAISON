/**
 * Devises proposées par l'administration et la vitrine.
 *
 * Le franc CFA (XAF/XOF) est la devise de la plupart des clients ; le dollar et
 * l'euro servent aux corridors internationaux. Cette liste est la même que
 * `RATE_CURRENCIES` côté API : une devise absente ici serait refusée à
 * l'enregistrement, donc autant n'en proposer que des valides.
 */
export const CURRENCIES = [
  { code: "USD", name: "Dollar américain", symbol: "$" },
  { code: "EUR", name: "Euro", symbol: "€" },
  { code: "XAF", name: "Franc CFA (CEMAC)", symbol: "FCFA" },
  { code: "XOF", name: "Franc CFA (UEMOA)", symbol: "FCFA" },
  { code: "CDF", name: "Franc congolais", symbol: "FC" },
  { code: "NGN", name: "Naira", symbol: "₦" },
  { code: "GBP", name: "Livre sterling", symbol: "£" },
  { code: "CAD", name: "Dollar canadien", symbol: "CA$" },
  { code: "AED", name: "Dirham des Émirats", symbol: "AED" },
  { code: "CNY", name: "Yuan", symbol: "CN¥" },
] as const;

export type CurrencyCode = (typeof CURRENCIES)[number]["code"];

/** Nom lisible d'une devise ; le code seul reste lisible s'il est inconnu. */
export function currencyName(code: string): string {
  const found = CURRENCIES.find((currency) => currency.code === code);
  return found ? `${found.name} (${code})` : code;
}

/** Devise telle qu'on l'écrit dans une phrase (« en FCFA », « en USD »). */
export function currencyLabel(code: string): string {
  const found = CURRENCIES.find((currency) => currency.code === code);
  return found ? found.symbol : code;
}
