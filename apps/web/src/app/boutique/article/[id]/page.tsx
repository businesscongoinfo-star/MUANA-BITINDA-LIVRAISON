import { ClosedPage } from "@/components/closed-page";
import { getSiteSettings } from "@/lib/api";
import type { CSSProperties } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { ContactShopButton } from "@/components/shop-contact";
import { BuyBox } from "@/components/shop/buy-box";
import { CartBar, CartLink } from "@/components/shop/cart-bar";
import { Gallery } from "@/components/shop/gallery";
import { ProductGrid } from "@/components/shop/product-grid";
import { ShareButton } from "@/components/shop/share-button";
import { ClosedNotice, ShopFacts } from "@/components/shop/shop-facts";
import { VendorMark } from "@/components/shop/vendor-mark";
import { getShopVendor } from "@/lib/api";
import { currentLocale } from "@/lib/i18n/server";
import { dictionary } from "@/lib/i18n";
import { loadCatalogue, loadShopSettings, mobileMoneyOpen } from "@/lib/shop-data";
import { cargoText, discountOf, inkOn, productPhotos, shopMoney } from "@/lib/shop-format";
import { absoluteUrl } from "@/lib/site-url";
import { brand } from "@/lib/brand";

export const instant = false;

type Props = { params: Promise<{ id: string }> };

/** Les paramètres d'adresse arrivent encodés : `demo%3Acafe` → `demo:cafe`. */
function decode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

async function findProduct(params: Props["params"]) {
  const id = decode((await params).id);
  const catalogue = await loadCatalogue();
  return {
    catalogue,
    product: catalogue.products.find((item) => item.id === id) ?? null,
  };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { product } = await findProduct(params);
  if (!product) return { title: "Boutique", robots: { index: false } };
  const [cover] = productPhotos(product);
  const description =
    product.description?.slice(0, 160) ||
    `${product.name}, ${shopMoney(product.priceCents, product.currency, "fr")}`;
  const path = `/boutique/article/${encodeURIComponent(product.id)}`;
  return {
    title: product.name,
    description,
    alternates: { canonical: path },
    openGraph: {
      title: product.name,
      description,
      url: path,
      ...(cover && /^https?:/.test(cover) ? { images: [cover] } : {}),
    },
  };
}

/**
 * Fiche d'un article.
 *
 * C'est l'adresse qu'on partage, et celle vers laquelle pointent les flux
 * produits (Google, Meta) : elle doit suffire à décider et à commander.
 */
export default async function ProductPage({ params }: Props) {
  if (!(await getSiteSettings()).features.shop) {
    return <ClosedPage service="shop" active="boutique" />;
  }

  const { catalogue, product } = await findProduct(params);
  const locale = await currentLocale();
  const t = dictionary(locale).shop;

  if (!product) {
    return (
      <>
        <SiteHeader active="boutique" />
        <main className="mx-auto w-full max-w-2xl px-4 py-20 text-center sm:px-6">
          <h1 className="text-2xl">{catalogue.failed ? t.loadFailed : t.productMissing}</h1>
          {catalogue.failed && <p className="mt-2 text-muted">{t.loadFailedHint}</p>}
          <Link
            href="/boutique"
            className="shop-button mt-6 inline-flex h-12 items-center rounded-lg px-6 font-semibold"
          >
            {t.keepBrowsing}
          </Link>
        </main>
        <SiteFooter />
      </>
    );
  }

  const [settings, mobileMoney, vendor] = await Promise.all([
    loadShopSettings(),
    mobileMoneyOpen(),
    product.vendorSlug ? getShopVendor(product.vendorSlug).catch(() => null) : null,
  ]);

  const photos = productPhotos(product);
  const discount = discountOf(product);
  const path = `/boutique/article/${encodeURIComponent(product.id)}`;
  const others = catalogue.products.filter((item) => item.id !== product.id && item.available);
  const sameSection = product.category
    ? others.filter((item) => item.category === product.category)
    : [];
  const sameShop = others.filter((item) => product.vendorId && item.vendorId === product.vendorId);
  // Quatre articles : ceux du rayon d'abord, puis la même boutique.
  const related = [...new Set([...sameSection, ...sameShop])].slice(0, 4);

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    ...(product.description ? { description: product.description } : {}),
    ...(photos.length > 0 ? { image: photos } : {}),
    ...(product.category ? { category: product.category } : {}),
    brand: { "@type": "Brand", name: product.vendorName ?? brand().name },
    offers: {
      "@type": "Offer",
      price: (product.priceCents / 100).toFixed(2),
      priceCurrency: product.currency,
      availability: `https://schema.org/${product.available ? "InStock" : "OutOfStock"}`,
      url: absoluteUrl(path),
    },
  };

  const accent = vendor?.accentColor || null;

  return (
    <>
      <SiteHeader active="boutique" />
      <script
        type="application/ld+json"
        // `<` échappé : un nom d'article ne peut pas refermer la balise.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />
      <main
        className="mx-auto w-full max-w-7xl px-4 pb-16 pt-4 sm:px-6 sm:pt-6"
        style={
          accent
            ? ({ "--shop-accent": accent, "--shop-ink": inkOn(accent) } as CSSProperties)
            : undefined
        }
      >
        <div className="mb-4 flex items-center justify-between gap-4">
          <nav aria-label={t.breadcrumb} className="min-w-0 truncate text-sm text-muted">
            <Link href="/boutique" className="underline-offset-4 hover:underline">
              {t.title}
            </Link>
            {vendor && (
              <>
                <span aria-hidden className="mx-2">
                  /
                </span>
                <Link
                  href={`/boutique/b/${vendor.slug}`}
                  className="underline-offset-4 hover:underline"
                >
                  {vendor.name}
                </Link>
              </>
            )}
            <span aria-hidden className="mx-2">
              /
            </span>
            <span className="text-foreground">{product.name}</span>
          </nav>
          <div className="hidden lg:block">
            <CartLink products={catalogue.products} t={t} />
          </div>
        </div>

        {settings?.enabled === false && <ClosedNotice t={t} />}

        <div className="grid gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
          <Gallery photos={photos} name={product.name} photoLabel={t.photoOf} />

          <div>
            {product.category && <p className="text-sm text-muted">{product.category}</p>}
            <h1 className="mt-1 text-2xl normal-case leading-tight sm:text-3xl">{product.name}</h1>
            <p className="mt-4 flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="text-3xl font-bold">
                {shopMoney(product.priceCents, product.currency, locale)}
              </span>
              {discount !== null && (
                <>
                  <s className="text-lg text-muted">
                    <span className="sr-only">{t.priceBefore} </span>
                    {shopMoney(product.compareAtCents ?? 0, product.currency, locale)}
                  </s>
                  <span className="rounded-md bg-accent px-2 py-1 text-sm font-bold text-[#141a05]">
                    {t.discount.replace("{count}", String(discount))}
                  </span>
                </>
              )}
            </p>
            {product.available && (
              <p
                className={`mt-2 text-sm font-medium ${
                  product.stock !== null && product.stock <= 5 ? "text-warn" : "text-ok"
                }`}
              >
                {product.stock !== null && product.stock <= 5
                  ? t.lowStock.replace("{count}", String(product.stock))
                  : t.inStock}
              </p>
            )}

            <div className="mt-6">
              <BuyBox product={product} t={t} />
            </div>

            {product.description && (
              <section className="mt-6">
                <h2 className="text-base normal-case">{t.description}</h2>
                <p className="mt-2 max-w-prose whitespace-pre-line text-[15px] leading-relaxed">
                  {product.description}
                </p>
              </section>
            )}

            <div className="mt-7">
              <ShopFacts
                t={t}
                locale={locale}
                settings={settings}
                pickup={vendor?.pickupInfo}
                mobileMoney={mobileMoney}
                layout="list"
              />
              {product.cargoCategory && (
                <p className="mt-3 text-sm text-muted">
                  {t.goodsType} : {cargoText(product.cargoCategory, locale)}.{" "}
                  <Link href="/tarifs" className="underline underline-offset-4">
                    {t.ratesGridLink}
                  </Link>
                </p>
              )}
            </div>

            {vendor && (
              <section className="mt-7">
                <div className="flex items-center gap-3">
                  <VendorMark name={vendor.name} logoUrl={vendor.logoUrl} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-muted">{t.sold}</p>
                    <Link
                      href={`/boutique/b/${vendor.slug}`}
                      className="font-semibold underline-offset-4 hover:underline"
                    >
                      {vendor.name}
                    </Link>
                  </div>
                </div>
                <div className="mt-4">
                  <ContactShopButton
                    vendorSlug={vendor.slug}
                    vendorName={vendor.name}
                    productId={product.id}
                    productName={product.name}
                    label={t.askVendor}
                    next={path}
                    variant="ghost"
                  />
                </div>
              </section>
            )}
            <ShareButton title={product.name} path={path} label={t.share} copied={t.linkCopied} />
          </div>
        </div>

        {related.length > 0 && (
          <section className="mt-16">
            <h2 className="text-xl">{sameSection.length >= related.length ? t.related : t.relatedShop}</h2>
            <ProductGrid products={related} locale={locale} t={t} />
          </section>
        )}
      </main>
      <CartBar products={catalogue.products} locale={locale} t={t} />
      <SiteFooter />
    </>
  );
}
