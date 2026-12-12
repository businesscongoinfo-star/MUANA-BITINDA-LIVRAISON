import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { ShopCheckout } from "@/components/shop-checkout";
import { ContactShopButton } from "@/components/shop-contact";
import { AccountEntryCard } from "@/components/shop-account-entry";
import {
  getPublicCategoryFees,
  getPublicOffices,
  getShopMarketplace,
  getShopProducts,
  getShopSettings,
  getShopVendor,
} from "@/lib/api";
import { currentLocale } from "@/lib/i18n/server";
import { CARGO_LABELS } from "@mb/shared";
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

  const [catalogue, offices, settings, marketplace, fees] = await Promise.all([
    getShopProducts().catch(() => ({ products: [], fromCache: false })),
    getPublicOffices().catch(() => []),
    getShopSettings().catch(() => null),
    getShopMarketplace(),
    // Tarifs d'expédition par nature de marchandise : le client doit les voir
    // sur la page de la boutique, pas seulement sur /tarifs.
    getPublicCategoryFees().catch(() => []),
  ]);

  // Le catalogue public ne contient déjà que les boutiques visibles ; on
  // refiltre ici pour la page d'une seule boutique.
  const products = catalogue.products.filter((product) => product.vendorSlug === vendor.slug);

  return (
    <>
      <SiteHeader active="boutique" />
      <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        <nav aria-label="Fil d'Ariane" className="mb-3 text-[11px] text-muted">
          <Link href="/boutique" className="hover:text-brand hover:underline">
            {t.title}
          </Link>
          <span aria-hidden className="mx-1.5">
            ›
          </span>
          <span className="text-foreground">{vendor.name}</span>
        </nav>

        {/* En-tête de la boutique : logo, nom, ce qu'elle vend, et où retirer.
            Une seule bande, pour que le catalogue commence haut dans la page. */}
        <section className="overflow-hidden rounded-2xl border border-line bg-surface">
          <div className="relative h-20 bg-gradient-to-br from-brand-dark via-brand to-emerald-700 sm:h-24">
            <Link
              href="/boutique"
              className="absolute right-3 top-3 rounded-lg bg-white/15 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur transition hover:bg-white/25"
            >
              Toutes les boutiques
            </Link>
          </div>
          <div className="px-4 pb-4 sm:px-6 sm:pb-5">
            {/* Logo en débord de la bannière, nom **sous** lui : posé à côté, le
                titre passait sur le fond vert et devenait illisible. */}
            {/* `relative z-10` : la bannière est positionnée, elle passerait
                sinon par-dessus le logo qui déborde. */}
            <div className="relative z-10 -mt-10 w-fit sm:-mt-12">
              {vendor.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={vendor.logoUrl}
                  alt={vendor.name}
                  className="h-20 w-20 rounded-2xl border-4 border-white object-cover shadow-md"
                />
              ) : (
                <span className="flex h-20 w-20 items-center justify-center rounded-2xl border-4 border-white bg-white text-2xl font-bold text-brand shadow-md">
                  {vendor.name.slice(0, 1).toUpperCase()}
                </span>
              )}
            </div>
            <div className="mt-2.5 flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
                {vendor.name}
              </h1>
              <p className="text-[11px] text-muted">
                {[vendor.city, `${products.length} article${products.length > 1 ? "s" : ""}`]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
            <p className="mt-3 max-w-2xl text-[13px] leading-relaxed text-muted">
              {vendor.description || t.intro}
            </p>

            <div className="mt-3 flex flex-wrap gap-2 text-[11px]">
              {vendor.pickupInfo && (
                <span className="rounded-full bg-brand-soft px-3 py-1 font-medium text-brand-dark">
                  {vendor.pickupInfo}
                </span>
              )}
              {settings?.preparationDelay && (
                <span className="rounded-full border border-line px-3 py-1 text-muted">
                  Préparé en {settings.preparationDelay}
                </span>
              )}
              {vendor.country && (
                <span className="rounded-full border border-line px-3 py-1 text-muted">
                  {vendor.country}
                </span>
              )}
            </div>
          </div>
        </section>

        <AccountEntryCard compact />

        {/* Parler à la boutique : la question d'avant-achat, sur la page où
            elle se pose. Le fil est rattaché à la boutique (pas à un article
            précis), et arrive dans la messagerie du vendeur. */}
        <div className="mt-3 rounded-2xl border border-line bg-surface px-4 py-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-semibold">
                Une question avant de commander ?
              </p>
              <p className="text-[11px] leading-relaxed text-muted">
                Écrivez à {vendor.name} : la réponse arrive dans votre espace
                client, et par e-mail.
              </p>
            </div>
            {/* Deux boutons côte à côte, même en 360 px : le premier ouvre la
                question, le second mène au back-office du vendeur. */}
            <div className="flex flex-wrap items-center gap-2">
              <ContactShopButton
                vendorSlug={vendor.slug}
                vendorName={vendor.name}
                next={`/boutique/b/${vendor.slug}`}
                label="Écrire à la boutique"
              />
              <Link
                href="/fournisseur"
                className="rounded-xl border border-line bg-surface px-3.5 py-2 text-xs font-semibold hover:border-brand/50"
              >
                Espace boutique
              </Link>
            </div>
          </div>
        </div>

        {/* Les suppléments d'expédition, là où le client décide d'acheter. */}
        {fees.length > 0 && (
          <section className="mt-5 rounded-2xl border border-line bg-surface p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-sm font-semibold">
                Frais d&apos;expédition selon la marchandise
              </h2>
              <Link href="/tarifs" className="text-[11px] font-medium text-brand hover:underline">
                Grille complète →
              </Link>
            </div>
            <p className="mt-1 text-[11px] text-muted">
              Le transport se calcule au poids, puis un supplément s&apos;ajoute selon
              la nature du produit. Ces tarifs sont publics et s&apos;appliquent à
              toute commande.
            </p>
            <ul className="mt-3 flex flex-wrap gap-2 text-[11px]">
              {fees.map((fee) => (
                <li
                  key={fee.code}
                  className="rounded-full border border-line bg-background px-3 py-1"
                  title={fee.note}
                >
                  <span className="font-medium">{CARGO_LABELS[fee.code]}</span>
                  <span className="text-muted">
                    {" "}
                    +{fee.percent} %
                    {fee.perKgCents > 0
                      ? ` · ${(fee.perKgCents / 100).toFixed(2)}/kg`
                      : ""}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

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
