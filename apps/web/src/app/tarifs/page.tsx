import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { ShippingEstimate } from "@/components/shipping-estimate";
import {
  getPublicCategoryFees,
  getPublicDestinations,
  getPublicShippingRates,
} from "@/lib/api";
import { RatesExplorer } from "./rates-explorer";
import { currentLocale } from "@/lib/i18n/server";
import { dictionary } from "@/lib/i18n";
import { getCountry } from "@mb/shared";

export const metadata: Metadata = {
  title: "Tarifs d’expédition",
  description:
    "Prix au kilo par liaison, suppléments par nature de marchandise et estimation immédiate : tout ce que coûte un envoi, publié avant le dépôt.",
};

export const instant = false;

/**
 * Tarifs d'expédition, côté public.
 *
 * Pourquoi cette page : la grille existait, l'estimation existait, mais elles
 * ne vivaient que dans l'administration et sur la page Boutique. Un client qui
 * veut envoyer 10 kg vers Pointe-Noire devait appeler. Ici il voit le prix au
 * kilo de chaque liaison, le supplément de sa catégorie de marchandise, et
 * calcule son envoi lui-même.
 *
 * Ce qui n'est **pas** publié : la note interne d'un tarif (négociation,
 * saison) et les corridors désactivés. Les montants sortent dans la devise
 * publiée de chaque corridor, choisie dans l'administration.
 */
export default async function PublicRatesPage() {
  const locale = await currentLocale();
  const dict = dictionary(locale);
  const t = dict.estimate;

  // Une seule attente pour les trois lectures : la page doit s'ouvrir vite,
  // c'est justement ce qu'on reprochait au site.
  const [rates, categories, destinations] = await Promise.all([
    getPublicShippingRates().catch(() => []),
    getPublicCategoryFees().catch(() => []),
    getPublicDestinations().catch(() => ({ source: "vide" as const, countries: [] })),
  ]);

  /*
   * Pays proposés dans l'estimation. L'annuaire des destinations peut être vide
   * (aucune agence publiée) alors que la grille, elle, a des corridors : on
   * complète donc avec les pays réellement tarifés. Sans cela, l'estimation
   * disparaissait — et le client n'avait plus aucun calculateur sur la page
   * censée publier les prix.
   */
  const countries: { code: string; name: string }[] = (() => {
    const known = new Map<string, string>();
    for (const country of destinations.countries) {
      known.set(country.code, country.name);
    }
    for (const rate of rates) {
      for (const code of [rate.fromCountry, rate.toCountry]) {
        if (code === "*" || !/^[A-Z]{2}$/.test(code)) continue;
        if (!known.has(code)) known.set(code, getCountry(code)?.name ?? code);
      }
    }
    return [...known.entries()]
      .map(([code, name]) => ({ code, name }))
      .sort((a, b) => {
        // Départ Congo-Brazzaville en tête : c'est l'agence de référence, et le
        // formulaire s'ouvre sur ce choix plutôt que sur un pays au hasard.
        if (a.code === "CG") return -1;
        if (b.code === "CG") return 1;
        return a.name.localeCompare(b.name, "fr");
      });
  })();

  return (
    <>
      <SiteHeader active="tarifs" />
      <main className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6">
        <p className="text-xs font-semibold uppercase tracking-wider text-brand">
          Tarifs
        </p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
          Ce que coûte un envoi, publié à l’avance
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-muted">
          Prix au kilo, au mètre cube et minimum de facturation par liaison,
          supplément selon la nature de la marchandise, et la devise de chaque
          pays d’arrivée. Le prix final est confirmé au dépôt, après pesée.
        </p>

        {/* Le calculateur d'abord : c'est la question du client (« 10 kg vers
            Pointe-Noire, ça coûte combien ? »). La grille complète, filtrable
            par pays et par devise, vient juste après. */}
        {countries.length > 0 && (
          <section className="mt-6 rounded-2xl border border-line bg-surface p-4 sm:p-5">
            <ShippingEstimate
              locale={locale}
              t={t}
              countries={countries}
              from={countries[0]?.code}
              categories={categories}
            />
          </section>
        )}

        <section className="mt-8">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-base font-semibold">Prix par liaison</h2>
            <p className="text-[11px] text-muted">
              Montants dans la devise publiée de chaque corridor.
            </p>
          </div>
          <p className="mt-1 max-w-2xl text-sm text-muted">
            La liaison la plus précise s’applique : un tarif dédié au pays
            l’emporte sur un tarif continental, lui-même sur le tarif général.
          </p>

          <div className="mt-3">
            <RatesExplorer rates={rates} categories={categories} />
          </div>
        </section>

        <p className="mt-8 text-xs text-muted">
          Une question sur un envoi précis ?{" "}
          <Link href="/#devis" className="font-medium text-brand hover:underline">
            Demandez un devis
          </Link>{" "}
          ou{" "}
          <Link href="/boutique" className="font-medium text-brand hover:underline">
            passez commande dans la boutique
          </Link>
          .
        </p>
      </main>
      <SiteFooter />
    </>
  );
}
