import { AFRICAN_COUNTRY_CODES, getCountry, type Locale } from "@mb/shared";
import type { Partner } from "@/lib/api";
import { flag } from "@/lib/flag";

type Labels = { title: string; intro: string };

function countryLabel(code: string, locale: Locale): string {
  const country = getCountry(code);
  if (!country) return code;
  return locale === "en" ? country.nameEn : country.name;
}

/**
 * Bandeau partenaires + présence54 pays de l'accueil.
 *
 * Deux files qui défilent en sens contraire : les partenaires (logo, nom,
 * pays) puis les54 États africains en pastilles. La liste des partenaires
 * vient de `/admin/partenaires` ; sans partenaire, le bandeau des pays
 * reste — la présence continentale se voit dans tous les cas.
 *
 * Défilement CSS pur (aucun JS), pause au survol, neutralisé quand le
 * système demande « mouvement réduit ».
 */
export function PartnersBand({
  partners,
  locale,
  labels,
}: {
  partners: Partner[];
  locale: Locale;
  labels: Labels;
}) {
  const countries = AFRICAN_COUNTRY_CODES.map((code) => ({
    code,
    name: countryLabel(code, locale),
  }));

  return (
    <section
      id="partenaires"
      className="scroll-mt-20 overflow-hidden border-y border-line bg-surface"
      aria-label={labels.title}
    >
      <div className="mx-auto w-full max-w-7xl px-4 pb-2 pt-12 text-center sm:px-6 lg:pt-16">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand">
          54 pays · Afrique
        </p>
        <h2 className="mt-2 text-xl font-bold tracking-tight sm:text-2xl">
          {labels.title}
        </h2>
        <p className="mx-auto mt-2 max-w-2xl text-sm text-muted">
          {labels.intro}
        </p>
      </div>

      {partners.length > 0 && (
        <div className="marquee mt-8" aria-hidden>
          <div className="marquee__track">
            {[0, 1].map((copy) => (
              <div key={copy} className="flex shrink-0 gap-3 pr-3">
                {partners.map((partner) => (
                  <span
                    key={`${copy}-${partner.id}`}
                    className="flex shrink-0 items-center gap-3 rounded-xl border border-line bg-surface-2 py-2.5 pl-3 pr-5"
                  >
                    {partner.logoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={partner.logoUrl}
                        alt=""
                        className="size-9 rounded-lg border border-line bg-background object-cover"
                      />
                    ) : (
                      <span className="grid size-9 place-items-center rounded-lg border border-line bg-background text-lg">
                        {flag(partner.country)}
                      </span>
                    )}
                    <span className="text-sm font-semibold text-foreground">
                      {partner.name}
                    </span>
                    <span className="text-xs text-muted">
                      {flag(partner.country)}{" "}
                      {countryLabel(partner.country, locale)}
                    </span>
                  </span>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="marquee marquee--reverse pb-10 pt-4" aria-hidden>
        <div className="marquee__track">
          {[0, 1].map((copy) => (
            <div key={copy} className="flex shrink-0 gap-2 pr-2">
              {countries.map((country) => (
                <span
                  key={`${copy}-${country.code}`}
                  className="flex shrink-0 items-center gap-1.5 rounded-full border border-line bg-background px-3 py-1.5 text-[11px] font-medium text-muted"
                >
                  <span aria-hidden>{flag(country.code)}</span>
                  {country.name}
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
