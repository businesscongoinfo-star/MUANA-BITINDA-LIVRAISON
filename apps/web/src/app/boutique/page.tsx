import Link from "next/link";
import type { Metadata } from "next";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { ShopCheckout } from "@/components/shop-checkout";
import { ShippingEstimate } from "@/components/shipping-estimate";
import { AccountEntryCard } from "@/components/shop-account-entry";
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
 * Boutique publique.
 *
 * La page est une **vitrine de commerce**, pas une page institutionnelle : le
 * catalogue occupe la largeur, les repères (délai, retrait, paiement) se lisent
 * en une ligne, et les boutiques partenaires se présentent en cartes.
 *
 * L'estimation de frais de transport reste disponible mais repliée : elle aide
 * à décider, elle ne doit pas repousser le catalogue sous la ligne de flottaison.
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

  const freeFrom = settings?.freeDeliveryFromCents ?? 0;

  return (
    <>
      <SiteHeader active="boutique" />
      <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        {/* Bandeau de la boutique : fond vert profond, texte clair, repères à
            droite. C'est la première chose vue, elle doit dire « ici on
            commande », pas « voici notre société ». */}
        <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#0f2e21] via-[#123a29] to-[#0e1113] px-5 py-6 text-white sm:px-7 sm:py-8">
          {/* Orbes flottants : la touche de vie du bandeau, discrète et
              gratuite (CSS seule, coupée si l'utilisateur limite les
              animations). */}
          <span
            aria-hidden
            className="float-slow pointer-events-none absolute -right-12 -top-16 size-44 rounded-full bg-brand/30 blur-3xl"
          />
          <span
            aria-hidden
            className="float-slow pointer-events-none absolute -bottom-24 left-1/3 size-40 rounded-full bg-accent/20 blur-3xl"
            style={{ animationDelay: "1.4s" }}
          />
          <div className="relative flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/75">
                {t.eyebrow}
              </p>
              <h1 className="mt-1.5 text-2xl font-semibold tracking-tight sm:text-3xl">
                {t.title}
              </h1>
              <p className="mt-1.5 max-w-xl text-[13px] leading-relaxed text-white/85">
                {settings?.tagline || t.intro}
              </p>
            </div>
            <div className="flex flex-wrap gap-2 text-[11px]">
              {settings?.preparationDelay && (
                <span className="rounded-full bg-surface/15 px-3 py-1.5 font-medium">
                  {settings.preparationDelay}
                </span>
              )}
              <span className="rounded-full bg-surface/15 px-3 py-1.5 font-medium">
                {t.trustPickup}
              </span>
              <span className="rounded-full bg-surface/15 px-3 py-1.5 font-medium">
                {t.trustPay}
              </span>
              {freeFrom > 0 && (
                <span className="rounded-full bg-brand px-3 py-1.5 font-semibold text-background">
                  {t.freeDelivery.replace(
                    "{amount}",
                    `${(freeFrom / 100).toLocaleString(locale === "en" ? "en-GB" : "fr-FR")} ${
                      settings?.defaultCurrency ?? "USD"
                    }`,
                  )}
                </span>
              )}
            </div>
          </div>
          {settings && !settings.enabled && (
            <p className="relative mt-4 rounded-xl bg-black/20 px-3 py-2 text-[11px] text-white">
              {settings.paymentNote}
            </p>
          )}
        </section>

        {/* Trois portes, juste sous le bandeau : le client crée son compte ou
            retrouve ses commandes, le vendeur ouvre son espace, l'équipe
            entre dans l'administration. Sans cela, « Ouvrir ma boutique » ne
            vivait que dans l'annuaire, plus bas, et le client n'avait aucun
            chemin vers son historique. */}
        <AccountEntryCard compact />

        {/* Boutiques partenaires en cartes : on entre chez un vendeur d'un clic. */}
        <section className="mt-4 rounded-2xl border border-line bg-surface p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold">{t.vendorsTitle}</h2>
              <p className="mt-0.5 max-w-xl text-[11px] text-muted">{t.vendorsIntro}</p>
            </div>
            <Link
              href="/fournisseur"
              className="rounded-lg bg-brand px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-brand-dark"
            >
              {t.becomeSeller}
            </Link>
          </div>
          {marketplace.vendors.length > 0 ? (
            <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {marketplace.vendors.map((vendor, i) => {
                const count = catalogue.products.filter(
                  (product) => product.vendorSlug === vendor.slug,
                ).length;
                return (
                  <li key={vendor.id} className="rise" style={{ animationDelay: `${(i % 6) * 70}ms` }}>
                    <Link
                      href={`/boutique/b/${vendor.slug}`}
                      className="group flex items-center gap-3 rounded-xl border border-line px-3 py-2.5 transition-all hover:-translate-y-0.5 hover:border-brand/50 hover:bg-brand/5"
                    >
                      {vendor.logoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={vendor.logoUrl}
                          alt=""
                          className="h-10 w-10 rounded-xl object-cover"
                          loading="lazy"
                        />
                      ) : (
                        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand/10 text-sm font-semibold text-brand">
                          {vendor.name.slice(0, 1).toUpperCase()}
                        </span>
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-medium group-hover:text-brand-dark">
                          {vendor.name}
                        </span>
                        <span className="block truncate text-[11px] text-muted">
                          {[vendor.city, t.productsCount.replace("{count}", String(count))]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </span>
                      <span className="shrink-0 rounded-lg border border-line px-2 py-1 text-[10px] font-semibold text-brand-dark group-hover:border-brand/40 group-hover:bg-brand/5">
                        {t.viewShop}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="mt-3 text-[11px] text-muted">{t.becomeVendorText}</p>
          )}
        </section>

        {/* Le catalogue, cœur de la page. */}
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

        {/* Estimation : repliée, juste après le catalogue et le panier. */}
        {destinations.countries.length > 0 && (
          <details className="mt-8 rounded-2xl border border-line bg-surface">
            <summary className="cursor-pointer px-4 py-3 text-sm font-semibold">
              Estimer le prix d&apos;un envoi
              <span className="ml-2 text-[11px] font-normal text-muted">
                poids, nature de la marchandise, tarif par pays
              </span>
            </summary>
            <div className="border-t border-line px-4 py-4">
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
      </main>
      <SiteFooter />
    </>
  );
}
