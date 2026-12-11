import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { ShippingEstimate } from "@/components/shipping-estimate";
import {
  getPublicCategoryFees,
  getPublicDestinations,
  getPublicShippingRates,
} from "@/lib/api";
import { currentLocale } from "@/lib/i18n/server";
import { dictionary } from "@/lib/i18n";
import { getCountry, CARGO_LABELS } from "@mb/shared";

export const metadata: Metadata = {
  title: "Tarifs d’expédition",
  description:
    "Prix au kilo par liaison, suppléments par nature de marchandise et estimation immédiate : tout ce que coûte un envoi, publié avant le dépôt.",
};

export const instant = false;

const money = (cents: number, currency: string) =>
  new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(cents / 100);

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
 * saison), les corridors désactivés et les prix au mètre cube — le volume se
 * règle au dépôt, après mesure du carton.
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

  const corridorLabel = (code: string) =>
    code === "*" ? "Tous les pays" : (getCountry(code)?.name ?? code);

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
    return [...known.entries()].map(([code, name]) => ({ code, name }));
  })();

  return (
    <>
      <SiteHeader active="boutique" />
      <main className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6">
        <p className="text-xs font-semibold uppercase tracking-wider text-brand">
          Tarifs
        </p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
          Ce que coûte un envoi, publié à l’avance
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-muted">
          Prix au kilo par liaison, minimum de facturation et supplément selon la
          nature de la marchandise. Le prix final est confirmé au dépôt, après
          pesée du colis.
        </p>

        {countries.length > 0 && (
          <ShippingEstimate
            locale={locale}
            t={t}
            countries={countries}
            from={countries[0]?.code}
            categories={categories}
          />
        )}

        <section className="mt-8">
          <h2 className="text-base font-semibold">Prix par liaison</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted">
            La liaison la plus précise s’applique : un tarif dédié au pays
            l’emporte sur un tarif continental, lui-même sur le tarif général.
          </p>

          {rates.length === 0 ? (
            <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
              Aucun tarif n’est encore publié : demandez un devis, l’équipe vous
              répond sous 24 h.
            </p>
          ) : (
            <div className="mt-3 overflow-x-auto rounded-2xl border border-line">
              <table className="w-full min-w-[560px] text-sm">
                <thead className="bg-black/[0.03] text-[11px] uppercase tracking-wide text-muted">
                  <tr>
                    <th className="px-3 py-2 text-left font-semibold">Départ</th>
                    <th className="px-3 py-2 text-left font-semibold">Arrivée</th>
                    <th className="px-3 py-2 text-left font-semibold">Prix au kilo</th>
                    <th className="px-3 py-2 text-left font-semibold">Minimum</th>
                    <th className="px-3 py-2 text-left font-semibold">Délai</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rates.map((rate) => (
                    <tr key={`${rate.fromCountry}-${rate.toCountry}`}>
                      <td className="px-3 py-2">{corridorLabel(rate.fromCountry)}</td>
                      <td className="px-3 py-2">
                        {corridorLabel(rate.toCountry)}{" "}
                        <span className="text-[11px] text-muted">{rate.mode}</span>
                      </td>
                      <td className="px-3 py-2 font-medium">
                        {money(rate.perKgCents, rate.currency)}
                      </td>
                      <td className="px-3 py-2">
                        {rate.minimumCents > 0
                          ? money(rate.minimumCents, rate.currency)
                          : "—"}
                      </td>
                      <td className="px-3 py-2 text-muted">{rate.leadTime || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="mt-8">
          <h2 className="text-base font-semibold">
            Supplément selon la marchandise
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-muted">
            Le supplément s’ajoute au prix de la liaison. Il est déjà compris
            dans l’estimation ci-dessus dès que vous choisissez la nature de la
            marchandise.
          </p>
          {categories.length === 0 ? (
            <p className="mt-3 text-xs text-muted">
              Aucune majoration : toutes les marchandises suivent le tarif de
              leur liaison.
            </p>
          ) : (
            <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {categories.map((fee) => (
                <li
                  key={fee.code}
                  className="rounded-xl border border-line bg-surface px-4 py-3"
                >
                  <p className="text-sm font-medium">{CARGO_LABELS[fee.code]}</p>
                  <p className="mt-0.5 text-sm text-brand-dark">
                    +{fee.percent} %
                    {fee.perKgCents > 0
                      ? ` · +${money(fee.perKgCents, "USD")} au kilo`
                      : ""}
                  </p>
                  {fee.note && (
                    <p className="mt-1 text-[11px] text-muted">{fee.note}</p>
                  )}
                </li>
              ))}
            </ul>
          )}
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
