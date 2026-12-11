import type { Metadata } from "next";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { ShopCheckout } from "@/components/shop-checkout";
import { ShippingEstimate } from "@/components/shipping-estimate";
import Link from "next/link";
import {
  getPublicCategoryFees,
  getPublicDestinations,
  getPublicOffices,
  getShopMarketplace,
  getShopProducts,
  getShopSettings,
} from "@/lib/api";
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
  const dict = dictionary(locale);
  const t = dict.shop;

  const [catalogue, offices, settings, marketplace, destinations, categoryFees] = await Promise.all([
    // `getShopProducts` a un cache navigateur ; côté serveur il n'y en a pas,
    // d'où le repli sur une liste vide si l'API ne répond pas au chargement.
    getShopProducts().catch(() => ({ products: [], fromCache: false })),
    getPublicOffices().catch(() => []),
    getShopSettings(),
    getShopMarketplace(),
    // Pays desservis : ils alimentent l'estimation de prix, calculée par l'API
    // depuis la grille tarifaire réglée dans l'administration.
    getPublicDestinations().catch(() => ({ source: "vide" as const, countries: [] })),
    // Suppléments par nature de marchandise : publiés, donc visibles du client
    // avant qu'il ne commande (voir aussi la page /tarifs).
    getPublicCategoryFees().catch(() => []),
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
        <p className="mt-2 max-w-2xl text-sm text-muted">
          {settings?.tagline || t.intro}
        </p>

        {settings && (
          <div className="mt-4 flex flex-wrap gap-2 text-[11px]">
            <span className="rounded-full bg-brand-soft px-3 py-1 font-medium text-brand-dark">
              {settings.preparationDelay}
            </span>
            <span className="rounded-full border border-line bg-surface px-3 py-1 text-muted">
              {settings.pickupHours}
            </span>
            {settings.deliveryFeeCents > 0 ? (
              <span className="rounded-full border border-line bg-surface px-3 py-1 text-muted">
                + {(settings.deliveryFeeCents / 100).toFixed(2)} {settings.defaultCurrency}
              </span>
            ) : (
              <span className="rounded-full border border-line bg-surface px-3 py-1 text-muted">
                {settings.pickupInfo}
              </span>
            )}
          </div>
        )}

        {settings && !settings.enabled && (
          <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
            {settings.paymentNote}
          </p>
        )}

        {/*
          L'appel reste visible même sans vendeur : c'est le seul chemin vers
          `/fournisseur`, et une place de marché vide a précisément besoin de
          ses premiers fournisseurs.
        */}
        <section className="mt-6 rounded-2xl border border-line bg-surface p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold">{t.vendorsTitle}</h2>
              <p className="mt-0.5 max-w-xl text-[11px] text-muted">{t.vendorsIntro}</p>
            </div>
            <Link
              href="/fournisseur"
              className="rounded-lg border border-line px-3 py-1.5 text-[11px] font-medium hover:border-brand/40"
            >
              {t.becomeVendor}
            </Link>
          </div>
          {marketplace.vendors.length > 0 ? (
            <ul className="mt-3 flex flex-wrap gap-2">
              {marketplace.vendors.map((vendor) => (
                <li key={vendor.id}>
                  <Link
                    href={`/boutique/b/${vendor.slug}`}
                    className="flex items-center gap-2 rounded-xl border border-line px-3 py-2 text-xs hover:border-brand/40"
                  >
                    <span className="font-medium">{vendor.name}</span>
                    {vendor.city && <span className="text-[10px] text-muted">{vendor.city}</span>}
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-[11px] text-muted">{t.becomeVendorText}</p>
          )}
        </section>

        {destinations.countries.length > 0 && (
          <ShippingEstimate
            locale={locale}
            t={dict.estimate}
            countries={destinations.countries.map((country) => ({
              code: country.code,
              name: country.name,
            }))}
            from={destinations.countries[0]?.code}
            categories={categoryFees}
          />
        )}

        <ShopCheckout
          locale={locale}
          t={t}
          products={catalogue.products}
          vendors={marketplace.vendors}
          fromCache={catalogue.fromCache}
          settings={settings}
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
