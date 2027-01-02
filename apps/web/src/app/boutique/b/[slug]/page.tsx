import { ClosedPage } from "@/components/closed-page";
import { getSiteSettings } from "@/lib/api";
import type { CSSProperties } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCountry } from "@mb/shared";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { ContactShopButton } from "@/components/shop-contact";
import { ShopCatalogue } from "@/components/shop/catalogue";
import { ClosedNotice, ShopFacts } from "@/components/shop/shop-facts";
import { VendorMark } from "@/components/shop/vendor-mark";
import { getPublicCategoryFees, getShopVendor } from "@/lib/api";
import { currentLocale } from "@/lib/i18n/server";
import { dictionary } from "@/lib/i18n";
import { loadCatalogue, loadShopSettings, mobileMoneyOpen } from "@/lib/shop-data";
import { articleCount, cargoText, inkOn, shopMoney } from "@/lib/shop-format";

export const instant = false;

/**
 * Boutique publique d'un fournisseur.
 *
 * Même écran de commande que la place de marché, borné à une seule boutique :
 * le panier ne peut donc pas mélanger deux vendeurs, ce que le serveur refuse
 * de toute façon (`mixedCart`). Une boutique non validée ou fermée renvoie un
 * 404 : elle n'existe pas pour le public, pas même en aperçu.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const dict = dictionary(await currentLocale()).shop;
  const vendor = await getShopVendor(slug).catch(() => null);
  if (!vendor) return { title: dict.metaFallback };
  return {
    title: vendor.name,
    description: vendor.description || dict.metaArticles.replace("{name}", vendor.name),
    alternates: { canonical: `/boutique/b/${vendor.slug}` },
    ...(vendor.bannerUrl || vendor.logoUrl
      ? { openGraph: { title: vendor.name, images: [vendor.bannerUrl || (vendor.logoUrl as string)] } }
      : {}),
  };
}

export default async function VendorShopPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  if (!(await getSiteSettings()).features.shop) {
    return <ClosedPage service="shop" active="boutique" />;
  }

  const { slug } = await params;
  const locale = await currentLocale();
  const t = dictionary(locale).shop;

  const vendor = await getShopVendor(slug).catch(() => null);
  if (!vendor) notFound();

  const [catalogue, settings, mobileMoney, fees] = await Promise.all([
    loadCatalogue(),
    loadShopSettings(),
    mobileMoneyOpen(),
    // Tarifs d'expédition par nature de marchandise : le client doit les voir
    // sur la page de la boutique, pas seulement sur /tarifs.
    getPublicCategoryFees().catch(() => []),
  ]);
  const count = catalogue.products.filter((item) => item.vendorSlug === vendor.slug).length;
  const place = [vendor.city, vendor.country ? (getCountry(vendor.country)?.name ?? vendor.country) : null]
    .filter(Boolean)
    .join(", ");
  const accent = vendor.accentColor || null;

  return (
    <>
      <SiteHeader active="boutique" />
      <main
        className="mx-auto w-full max-w-7xl px-4 pb-16 pt-4 sm:px-6 sm:pt-6"
        style={
          accent
            ? ({ "--shop-accent": accent, "--shop-ink": inkOn(accent) } as CSSProperties)
            : undefined
        }
      >
        <nav aria-label={t.breadcrumb} className="mb-4 text-sm text-muted">
          <Link href="/boutique" className="underline-offset-4 hover:underline">
            {t.title}
          </Link>
          <span aria-hidden className="mx-2">
            /
          </span>
          <span className="text-foreground">{vendor.name}</span>
        </nav>

        <header className="mb-8">
          {vendor.bannerUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={vendor.bannerUrl}
              alt=""
              className="mb-5 h-32 w-full rounded-xl object-cover sm:h-52"
            />
          ) : accent ? (
            <div aria-hidden className="mb-5 h-2 rounded-full" style={{ background: accent }} />
          ) : null}
          <div className="flex flex-wrap items-start gap-x-5 gap-y-4">
            <VendorMark
              name={vendor.name}
              logoUrl={vendor.logoUrl}
              className="size-16 text-2xl sm:size-20"
            />
            <div className="min-w-0 flex-1 basis-60">
              <h1 className="text-2xl sm:text-3xl">{vendor.name}</h1>
              <p className="mt-1 text-sm text-muted">
                {[place, articleCount(count, t)]
                  .filter(Boolean)
                  .join(", ")}
              </p>
              {vendor.description && (
                <p className="mt-3 max-w-2xl text-[15px] leading-relaxed">{vendor.description}</p>
              )}
            </div>
            <ContactShopButton
              vendorSlug={vendor.slug}
              vendorName={vendor.name}
              next={`/boutique/b/${vendor.slug}`}
              label={t.contactShop}
              variant="ghost"
            />
          </div>
        </header>

        {settings?.enabled === false && <ClosedNotice t={t} />}

        <ShopCatalogue
          locale={locale}
          t={t}
          products={catalogue.products}
          failed={catalogue.failed}
          vendorSlug={vendor.slug}
        />

        <div className="mt-14">
          <ShopFacts
            t={t}
            locale={locale}
            settings={settings}
            pickup={vendor.pickupInfo}
            mobileMoney={mobileMoney}
          />
        </div>

        {fees.length > 0 && (
          <section className="mt-12">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <h2 className="text-xl">{t.freightTitle}</h2>
              <Link href="/tarifs" className="text-sm font-medium underline underline-offset-4">
                {t.ratesGridLink}
              </Link>
            </div>
            <p className="mt-1 max-w-3xl text-sm text-muted">{t.freightIntro}</p>
            <dl className="mt-4 grid gap-x-10 border-t border-line text-sm sm:grid-cols-2 lg:grid-cols-3">
              {fees.map((fee) => (
                <div
                  key={fee.code}
                  className="flex justify-between gap-4 border-b border-line py-2.5"
                  title={fee.note}
                >
                  <dt>{cargoText(fee.code, locale)}</dt>
                  <dd className="shrink-0 tabular-nums text-muted">
                    +{fee.percent} %
                    {fee.perKgCents > 0
                      ? `, ${shopMoney(fee.perKgCents, fee.currency || "USD", locale)}/kg`
                      : ""}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
