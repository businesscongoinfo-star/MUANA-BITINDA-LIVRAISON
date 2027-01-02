import { PageBanner } from "@/components/page-banner";
import { ClosedPage } from "@/components/closed-page";
import Link from "next/link";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { ShippingEstimate } from "@/components/shipping-estimate";
import { ShopCatalogue } from "@/components/shop/catalogue";
import { ClosedNotice, ShopFacts } from "@/components/shop/shop-facts";
import { VendorMark } from "@/components/shop/vendor-mark";
import { getPublicCategoryFees, getPublicDestinations, getShopMarketplace, getSiteSettings } from "@/lib/api";
import { currentLocale } from "@/lib/i18n/server";
import { dictionary } from "@/lib/i18n";
import { articleCount } from "@/lib/shop-format";
import { loadCatalogue, loadShopSettings, mobileMoneyOpen } from "@/lib/shop-data";
import { branded } from "@/lib/brand";

export async function generateMetadata(): Promise<Metadata> {
  await currentLocale();
  return {
    title: "Boutique",
    description:
      branded("Articles proposés par NATAPHIL GLOBAL LOGISTICS : commandez en ligne, retirez au bureau ou faites-vous livrer."),
    alternates: { canonical: "/boutique" },
  };
}

export const instant = false;

/**
 * Boutique publique.
 *
 * Le catalogue commence tout de suite après le titre : c'est ce qu'on vient
 * chercher. Les vendeurs, l'espace vendeur et l'estimation d'envoi suivent, une
 * fois les articles parcourus.
 */
export default async function ShopPage({
  searchParams,
}: {
  searchParams: Promise<{ article?: string; q?: string }>;
}) {
  // Anciens liens du flux produits (Meta, Google) : ils visaient cette page.
  const { article, q } = await searchParams;
  if (typeof article === "string" && article) {
    redirect(`/boutique/article/${encodeURIComponent(article)}`);
  }

  const site = await getSiteSettings();
  if (!site.features.shop) return <ClosedPage service="shop" active="boutique" />;

  const locale = await currentLocale();
  const dict = dictionary(locale);
  const t = dict.shop;

  const [catalogue, settings, marketplace, mobileMoney, destinations, categoryFees] =
    await Promise.all([
      loadCatalogue(),
      loadShopSettings(),
      getShopMarketplace(),
      mobileMoneyOpen(),
      getPublicDestinations().catch(() => ({ source: "vide" as const, countries: [] })),
      getPublicCategoryFees().catch(() => []),
    ]);

  const counts = new Map<string, number>();
  for (const product of catalogue.products) {
    if (product.vendorSlug) {
      counts.set(product.vendorSlug, (counts.get(product.vendorSlug) ?? 0) + 1);
    }
  }

  return (
    <>
      <SiteHeader active="boutique" />
      <main className="flex-1">
        <PageBanner title={t.title} intro={settings?.tagline || t.intro} photo="boutique-wax">
          <nav aria-label={t.myOrders} className="flex flex-wrap gap-3 text-sm font-medium">
            <Link
              href="/boutique/suivi"
              className="inline-flex min-h-11 items-center rounded-lg border border-white/50 bg-[#0a2a1f]/60 px-4 hover:border-white"
            >
              {t.searchOrder}
            </Link>
            <Link
              href="/compte/espace"
              className="inline-flex min-h-11 items-center rounded-lg border border-white/50 bg-[#0a2a1f]/60 px-4 hover:border-white"
            >
              {t.myOrders}
            </Link>
          </nav>
        </PageBanner>
        <div className="mx-auto w-full max-w-7xl px-4 pb-16 pt-8 sm:px-6">
        {settings?.enabled === false && <ClosedNotice t={t} />}

        <ShopCatalogue
          locale={locale}
          t={t}
          products={catalogue.products}
          failed={catalogue.failed}
          vendors={marketplace.vendors}
          initialQuery={typeof q === "string" ? q.slice(0, 80) : ""}
        />

        <div className="mt-14">
          <ShopFacts t={t} locale={locale} settings={settings} mobileMoney={mobileMoney} />
        </div>

        {marketplace.vendors.length > 0 && (
          <section className="mt-14">
            <h2 className="text-xl">{t.vendorsTitle}</h2>
            <p className="mt-1 max-w-2xl text-sm text-muted">{t.vendorsIntro}</p>
            <ul className="mt-4 divide-y divide-line border-y border-line sm:grid sm:grid-cols-2 sm:gap-x-10 sm:divide-y-0 lg:grid-cols-3">
              {marketplace.vendors.map((vendor) => (
                <li key={vendor.id}>
                  <Link
                    href={`/boutique/b/${vendor.slug}`}
                    className="group flex items-center gap-3 py-3.5"
                  >
                    <VendorMark name={vendor.name} logoUrl={vendor.logoUrl} />
                    <span className="min-w-0">
                      <span className="block truncate font-semibold group-hover:underline group-hover:underline-offset-2">
                        {vendor.name}
                      </span>
                      <span className="block truncate text-sm text-muted">
                        {[
                          vendor.city,
                          articleCount(counts.get(vendor.slug) ?? 0, t),
                        ]
                          .filter(Boolean)
                          .join(", ")}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="mt-14 flex flex-wrap items-center justify-between gap-5 rounded-xl bg-[#12261c] px-6 py-7 text-white sm:px-8">
          <div className="max-w-2xl">
            <h2 className="text-xl">{t.sellTitle}</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-white/80">{t.becomeVendorText}</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/devenir-fournisseur"
              className="inline-flex h-11 items-center rounded-lg bg-brand px-5 text-sm font-semibold hover:bg-brand-dark"
            >
              {t.becomeSeller}
            </Link>
            <Link
              href="/fournisseur"
              className="inline-flex h-11 items-center rounded-lg border border-white/30 px-5 text-sm font-semibold hover:bg-white/10"
            >
              {t.merchantSpace}
            </Link>
          </div>
        </section>

        {destinations.countries.length > 0 && (
          <details className="mt-10 border-y border-line">
            <summary className="cursor-pointer py-4">
              <span className="font-semibold">{t.estimateTitle}</span>
              <span className="ml-3 text-sm text-muted">{t.estimateHint}</span>
            </summary>
            <div className="pb-6">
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
            </div>
          </details>
        )}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
