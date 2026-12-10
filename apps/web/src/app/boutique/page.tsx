import type { Metadata } from "next";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { ShopCheckout } from "@/components/shop-checkout";
import { getPublicOffices, getShopProducts } from "@/lib/api";
import { currentLocale } from "@/lib/i18n/server";
import { dictionary } from "@/lib/i18n";

export const metadata: Metadata = {
  title: "Boutique",
  description:
    "Articles proposés par NATAPHIL GLOBAL LOGISTICS : commandez en ligne, retirez au bureau ou faites-vous livrer.",
};

export const instant = false;

/**
 * Boutique.
 *
 * Les articles viennent de l'API ; le panier et la commande sont côté
 * navigateur (`ShopCheckout`) parce qu'ils doivent survivre à une coupure
 * réseau : le dernier catalogue reçu reste affiché, et une commande passée
 * hors connexion part toute seule au retour du réseau.
 *
 * Si l'API ne répond pas au premier chargement, la page s'affiche quand même
 * avec un catalogue vide : une boutique blanche serait pire qu'un message.
 */
export default async function ShopPage() {
  const locale = await currentLocale();
  const t = dictionary(locale).shop;

  const [catalogue, offices] = await Promise.all([
    // `getShopProducts` a un cache navigateur ; côté serveur il n'y en a pas,
    // d'où le repli sur une liste vide si l'API ne répond pas au chargement.
    getShopProducts().catch(() => ({ products: [], fromCache: false })),
    getPublicOffices().catch(() => []),
  ]);

  return (
    <>
      <SiteHeader active="boutique" />
      <main className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6">
        <p className="text-xs font-semibold uppercase tracking-wider text-brand">
          {t.eyebrow}
        </p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
          {t.title}
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-muted">{t.intro}</p>

        <ShopCheckout
          locale={locale}
          t={t}
          products={catalogue.products}
          fromCache={catalogue.fromCache}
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
