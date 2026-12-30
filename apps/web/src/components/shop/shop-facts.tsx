import type { Locale } from "@mb/shared";
import type { ShopSettings } from "@/lib/api";
import type { Dictionary } from "@/lib/i18n";
import { shopMoney } from "@/lib/shop-format";

type ShopText = Dictionary["shop"];

/** Ce qu'on annonce de la livraison, d'après les réglages réels. */
export function deliveryFact(t: ShopText, locale: Locale, settings: ShopSettings | null): string {
  if (!settings) return t.deliveryAtHome;
  const { deliveryFeeCents: fee, freeDeliveryFromCents: free, defaultCurrency: currency } = settings;
  if (fee > 0 && free > 0) {
    return t.deliveryFrom
      .replace("{amount}", shopMoney(fee, currency, locale))
      .replace("{free}", shopMoney(free, currency, locale));
  }
  if (fee > 0) return shopMoney(fee, currency, locale);
  if (free > 0) return t.freeDelivery.replace("{amount}", shopMoney(free, currency, locale));
  return t.deliveryAtHome;
}

/**
 * Les quatre réponses qu'on cherche avant d'acheter : délai, retrait,
 * livraison, paiement. Elles viennent des réglages, jamais d'un slogan.
 */
export function ShopFacts({
  t,
  locale,
  settings,
  pickup,
  mobileMoney,
  layout = "row",
}: {
  t: ShopText;
  locale: Locale;
  settings: ShopSettings | null;
  /** Consigne de retrait propre à la boutique, sinon celle de la plateforme. */
  pickup?: string | null;
  mobileMoney: boolean;
  layout?: "row" | "list";
}) {
  const facts = [
    [t.factPrep, settings?.preparationDelay],
    [t.factPickup, pickup || settings?.pickupInfo || t.trustPickup],
    [t.factDelivery, deliveryFact(t, locale, settings)],
    [t.factPayment, mobileMoney ? t.payOnReceiptOrMomo : t.payOnReceipt],
  ].filter((fact): fact is [string, string] => Boolean(fact[1]));

  if (layout === "list") {
    return (
      <dl className="divide-y divide-line border-y border-line text-sm">
        {facts.map(([label, value]) => (
          <div key={label} className="grid grid-cols-[7rem_1fr] gap-3 py-3">
            <dt className="text-muted">{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    );
  }
  return (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-4 border-t border-line pt-5 text-sm lg:grid-cols-4">
      {facts.map(([label, value]) => (
        <div key={label}>
          <dt className="text-muted">{label}</dt>
          <dd className="mt-0.5 font-medium">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Boutique fermée : dit pourquoi le bouton de commande est absent. */
export function ClosedNotice({ t }: { t: ShopText }) {
  return (
    <div className="mb-6 rounded-xl bg-amber-500/12 px-4 py-4">
      <p className="font-semibold text-warn">{t.closedTitle}</p>
      <p className="mt-0.5 text-sm">{t.closedText}</p>
    </div>
  );
}
