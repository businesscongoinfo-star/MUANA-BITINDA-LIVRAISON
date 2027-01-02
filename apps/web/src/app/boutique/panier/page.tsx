import { ClosedPage } from "@/components/closed-page";
import { getSiteSettings } from "@/lib/api";
import type { Metadata } from "next";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { ShopCheckout } from "@/components/shop/checkout";
import { getPublicOffices } from "@/lib/api";
import { currentLocale } from "@/lib/i18n/server";
import { dictionary } from "@/lib/i18n";
import { loadCatalogue, loadShopSettings, paymentOffer } from "@/lib/shop-data";

export const instant = false;

export const metadata: Metadata = {
  title: "Panier",
  robots: { index: false },
};

/** Panier et commande : le contenu vit dans l'appareil du visiteur. */
export default async function CartPage() {
  if (!(await getSiteSettings()).features.shop) {
    return <ClosedPage service="shop" active="boutique" />;
  }

  const locale = await currentLocale();
  const t = dictionary(locale).shop;
  const [catalogue, settings, offer, offices] = await Promise.all([
    loadCatalogue(),
    loadShopSettings(),
    paymentOffer(),
    getPublicOffices().catch(() => []),
  ]);

  return (
    <>
      <SiteHeader active="boutique" />
      <main className="mx-auto w-full max-w-7xl px-4 pb-16 pt-6 sm:px-6 sm:pt-10">
        <ShopCheckout
          locale={locale}
          t={t}
          products={catalogue.products}
          failed={catalogue.failed}
          settings={settings}
          offer={offer}
          offices={offices.map((office) => ({
            id: office.id,
            name: office.name,
            city: office.city,
          }))}
        />
      </main>
      <SiteFooter />
    </>
  );
}
