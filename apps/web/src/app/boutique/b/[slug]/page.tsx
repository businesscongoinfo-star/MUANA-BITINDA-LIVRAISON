import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { ShopCheckout } from "@/components/shop-checkout";
import {
  getPublicOffices,
  getShopMarketplace,
  getShopProducts,
  getShopSettings,
  getShopVendor,
} from "@/lib/api";
import { currentLocale } from "@/lib/i18n/server";
import { dictionary } from "@/lib/i18n";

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
  const vendor = await getShopVendor(slug).catch(() => null);
  if (!vendor) return { title: "Boutique" };
  return {
    title: vendor.name,
    description: vendor.description || `Articles de ${vendor.name}.`,
  };
}

export default async function VendorShopPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const locale = await currentLocale();
  const t = dictionary(locale).shop;

  const vendor = await getShopVendor(slug).catch(() => null);
  if (!vendor) notFound();

  const [catalogue, offices, settings, marketplace] = await Promise.all([
    getShopProducts().catch(() => ({ products: [], fromCache: false })),
    getPublicOffices().catch(() => []),
    getShopSettings().catch(() => null),
    getShopMarketplace(),
  ]);

  // Le catalogue public ne contient déjà que les boutiques visibles ; on
  // refiltre ici pour la page d'une seule boutique.
  const products = catalogue.products.filter((product) => product.vendorSlug === vendor.slug);

  return (
    <>
      <SiteHeader active="boutique" />
      <main className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6">
        <p className="text-xs font-semibold uppercase tracking-wider text-brand">
          <Link href="/boutique" className="hover:underline">
            {t.title}
          </Link>
          {" · "}
          {t.vendorShop}
        </p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">{vendor.name}</h1>
        <p className="mt-2 max-w-2xl text-sm text-muted">
          {vendor.description || t.intro}
        </p>

        <div className="mt-4 flex flex-wrap gap-2 text-[11px]">
          {vendor.city && (
            <span className="rounded-full bg-brand-soft px-3 py-1 font-medium text-brand-dark">
              {vendor.city}
            </span>
          )}
          {vendor.pickupInfo && (
            <span className="rounded-full border border-line bg-surface px-3 py-1 text-muted">
              {vendor.pickupInfo}
            </span>
          )}
          {settings && (
            <span className="rounded-full border border-line bg-surface px-3 py-1 text-muted">
              {settings.preparationDelay}
            </span>
          )}
        </div>

        {products.length === 0 ? (
          <p className="mt-6 rounded-xl border border-dashed border-line bg-surface px-4 py-10 text-center text-sm text-muted">
            {t.vendorEmpty}
          </p>
        ) : (
          <ShopCheckout
            locale={locale}
            t={t}
            products={products}
            vendors={marketplace.vendors}
            vendorSlug={vendor.slug}
            fromCache={catalogue.fromCache}
            settings={settings}
            offices={offices.map((office) => ({
              id: office.id,
              name: office.name,
              city: office.city,
            }))}
          />
        )}
      </main>
      <SiteFooter />
    </>
  );
}
