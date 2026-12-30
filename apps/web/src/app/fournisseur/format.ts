import type { Locale } from "@mb/shared";
import { localeTag, shopMoney } from "@/lib/shop-format";

/** Montant en centimes, comme sur la vitrine : « 45 000 FCFA ». */
export function money(cents: number, currency = "USD", locale: Locale = "fr"): string {
  return shopMoney(cents, currency, locale);
}

/** Date ISO → jour court. */
export function day(value: string | Date, locale: Locale = "fr"): string {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString(localeTag(locale));
}
