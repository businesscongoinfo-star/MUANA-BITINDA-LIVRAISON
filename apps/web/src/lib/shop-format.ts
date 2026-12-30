import { CARGO_LABELS, CARGO_LABELS_EN, type CargoCategory, type Locale } from "@mb/shared";
import type { ShopProduct, ShopSettings } from "@/lib/api";

const TAGS: Record<Locale, string> = { fr: "fr-FR", en: "en-GB", pt: "pt-BR" };

/** Balise BCP 47 d'une langue du site, pour les dates et les nombres. */
export function localeTag(locale: Locale): string {
  return TAGS[locale] ?? TAGS.fr;
}

/** Montant en centimes, dans la langue du visiteur (« 45 000 FCFA »). */
export function shopMoney(cents: number, currency: string, locale: Locale): string {
  // Le franc CFA n'a pas de centimes : « 8 911 FCFA », jamais « 8 911,11 ».
  const whole = cents % 100 === 0 || currency === "XAF" || currency === "XOF";
  try {
    return new Intl.NumberFormat(localeTag(locale), {
      style: "currency",
      currency,
      minimumFractionDigits: whole ? 0 : 2,
      maximumFractionDigits: whole ? 0 : 2,
    }).format(cents / 100);
  } catch {
    // Devise inconnue du navigateur : le montant reste lisible.
    return `${(cents / 100).toLocaleString(localeTag(locale))} ${currency}`;
  }
}

/** Photos d'un article, la couverture en tête, sans doublon. */
export function productPhotos(product: Pick<ShopProduct, "imageUrl" | "images">): string[] {
  const list = [product.imageUrl, ...(product.images ?? [])]
    .filter((url): url is string => typeof url === "string" && url.trim().length > 0)
    .map((url) => url.trim());
  return [...new Set(list)];
}

/** Remise en pour cent, ou `null` sans promotion réelle. */
export function discountOf(
  product: Pick<ShopProduct, "priceCents" | "compareAtCents">,
): number | null {
  const before = product.compareAtCents ?? 0;
  if (before <= product.priceCents) return null;
  const percent = Math.round(((before - product.priceCents) / before) * 100);
  return percent > 0 ? percent : null;
}

export function cargoText(category: CargoCategory, locale: Locale): string {
  return locale === "en" ? CARGO_LABELS_EN[category] : CARGO_LABELS[category];
}

/**
 * Frais de livraison annoncés avant la commande.
 *
 * Même règle que le serveur (`deliveryFeeFor`) : un tarif unique, dans la
 * devise de la boutique, offert à partir d'un seuil. `null` = rien à annoncer
 * (autre devise, tarif non réglé, réglages injoignables) : l'équipe le
 * confirme. Un tarif laissé à zéro n'est pas une promesse de gratuité.
 */
export function deliveryQuote(
  subtotalCents: number,
  currency: string,
  settings: Pick<
    ShopSettings,
    "defaultCurrency" | "deliveryFeeCents" | "freeDeliveryFromCents"
  > | null | undefined,
): number | null {
  if (!settings || settings.defaultCurrency !== currency) return null;
  const free =
    settings.freeDeliveryFromCents > 0 && subtotalCents >= settings.freeDeliveryFromCents;
  if (free) return 0;
  return settings.deliveryFeeCents > 0 ? settings.deliveryFeeCents : null;
}

/** Texte clair ou sombre, selon ce qui se lit sur la couleur de la boutique. */
export function inkOn(hex: string): string {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!match) return "#08130c";
  const [r, g, b] = match.slice(1).map((part) => {
    const value = Number.parseInt(part, 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? "#08130c" : "#ffffff";
}

/** « 1 article », « 7 articles » : jamais de « (s) » à l'écran. */
export function articleCount(
  count: number,
  t: { articleOne: string; articleMany: string },
): string {
  return `${count} ${count === 1 ? t.articleOne : t.articleMany}`;
}
