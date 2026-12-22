import { countryName } from "@mb/shared";
import { flag } from "@/lib/flag";
import {
  getNetworkOverview,
  listNetworkCities,
  listNetworkCountries,
  listNetworkSites,
  listNetworkZones,
  SITE_TYPE_LABELS,
  type NetworkOverview,
  type SiteType,
} from "@/lib/api";
import { readSession } from "@/lib/server-api";
import {
  ApiErrorPanel,
  describeApiProblem,
  type AdminApiProblem,
} from "@/components/admin-api-error";
import { CityForm, CountryForm, SiteForm, ZoneForm } from "./network-forms";
import { adminText } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";

export const instant = false;

/**
 * Réseau international.
 *
 * Une seule page, quatre blocs : les pays ouverts, les villes, les sites
 * (siège, bureaux, agences, entrepôts…) et les zones de livraison. C'est ici
 * qu'on étend la plateforme à un nouveau pays sans redéploiement.
 */
export default async function AdminNetwork() {
  const text = adminText(await currentLocale());
  const session = await readSession();

  let countries: Awaited<ReturnType<typeof listNetworkCountries>> | null = null;
  let cities: Awaited<ReturnType<typeof listNetworkCities>> = [];
  let sites: Awaited<ReturnType<typeof listNetworkSites>> = [];
  let zones: Awaited<ReturnType<typeof listNetworkZones>> = [];
  let overview: NetworkOverview | null = null;
  let problem: AdminApiProblem | null = null;

  try {
    [countries, cities, sites, zones, overview] = await Promise.all([
      listNetworkCountries(session),
      listNetworkCities({}, session).catch(() => []),
      listNetworkSites({}, session).catch(() => []),
      listNetworkZones({}, session).catch(() => []),
      getNetworkOverview(session).catch(() => null),
    ]);
  } catch (cause) {
    problem = await describeApiProblem(cause);
  }

  if (!countries || problem) {
    return (
      <>
        <div>
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{text("network/reseau")}</h1>
          <p className="mt-1 text-sm text-muted">
            {text("network/pays-villes-bureaux-agences-entrepots-et-zones")}
          </p>
        </div>
        {problem && <ApiErrorPanel problem={problem} />}
      </>
    );
  }

  const byType = overview?.sites.byType ?? {};
  const countryLabel = (code: string) =>
    countries?.find((country) => country.code === code)?.name ?? countryName(code) ?? code;

  return (
    <>
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{text("network/reseau")}</h1>
          <p className="mt-1 text-sm text-muted">
            {text("network/pays-villes-bureaux-agences-entrepots-et-zones")}
          </p>
        </div>
      </div>

      {overview && (
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-line bg-surface p-4">
            <p className="text-[11px] uppercase tracking-wide text-muted">{text("network/pays-ouverts")}</p>
            <p className="mt-1 text-xl font-semibold tabular-nums">
              {overview.countries.active}
              <span className="text-sm font-normal text-muted"> / {overview.countries.total}</span>
            </p>
          </div>
          <div className="rounded-xl border border-line bg-surface p-4">
            <p className="text-[11px] uppercase tracking-wide text-muted">Villes</p>
            <p className="mt-1 text-xl font-semibold tabular-nums">{overview.cities}</p>
          </div>
          <div className="rounded-xl border border-line bg-surface p-4">
            <p className="text-[11px] uppercase tracking-wide text-muted">Sites</p>
            <p className="mt-1 text-xl font-semibold tabular-nums">{overview.sites.total}</p>
            <p className="text-[11px] text-muted">
              {(Object.keys(SITE_TYPE_LABELS) as SiteType[])
                .filter((type) => byType[type])
                .map((type) => `${byType[type]} ${SITE_TYPE_LABELS[type].toLowerCase()}`)
                .join(" · ")}
            </p>
          </div>
          <div className="rounded-xl border border-line bg-surface p-4">
            <p className="text-[11px] uppercase tracking-wide text-muted">Zones</p>
            <p className="mt-1 text-xl font-semibold tabular-nums">{overview.zones}</p>
            {overview.agenciesWithoutManager > 0 && (
              <p className="text-[11px] text-amber-300">
                {overview.agenciesWithoutManager} agence(s) sans responsable
              </p>
            )}
          </div>
        </div>
      )}

      <div className="mt-6 grid gap-5 xl:grid-cols-[1.5fr_1fr]">
        <div className="space-y-4">
          <section className="rounded-xl border border-line bg-surface">
            <header className="flex items-center justify-between border-b border-line px-4 py-3">
              <h2 className="text-sm font-semibold">{text("network/pays-d-operation")}</h2>
              <span className="text-xs text-muted">{countries.length}</span>
            </header>
            {countries.length === 0 ? (
              <p className="px-4 py-6 text-sm text-muted">
                Aucun pays ouvert. Commencez par le pays du siège, puis ajoutez
                vos pays d&apos;achat (Chine, Turquie, Émirats…).
              </p>
            ) : (
              <ul className="divide-y divide-line">
                {countries.map((country) => (
                  <li key={country.id} className="flex items-center gap-3 px-4 py-2.5">
                    <span aria-hidden className="text-base">
                      {flag(country.code)}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{country.name}</p>
                      <p className="text-[11px] text-muted">
                        {country.code}
                        {country.dialCode ? ` · ${country.dialCode}` : ""}
                        {country.currency ? ` · ${country.currency}` : ""}
                      </p>
                    </div>
                    <span
                      className={`ml-auto rounded-full px-2 py-0.5 text-[11px] ${
                        country.isActive
                          ? "bg-emerald-500/15 text-emerald-300"
                          : "bg-surface-2 text-muted"
                      }`}
                    >
                      {country.isActive ? "Ouvert" : text("network/ferme")}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-xl border border-line bg-surface">
            <header className="flex items-center justify-between border-b border-line px-4 py-3">
              <h2 className="text-sm font-semibold">{text("network/sites-du-reseau")}</h2>
              <span className="text-xs text-muted">{sites.length}</span>
            </header>
            {sites.length === 0 ? (
              <p className="px-4 py-6 text-sm text-muted">{text("network/aucun-site-enregistre")}</p>
            ) : (
              <ul className="divide-y divide-line">
                {sites.map((site) => (
                  <li key={site.id} className="px-4 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-brand/10 px-2 py-0.5 font-mono text-[11px] font-bold text-brand-dark">
                        {site.code}
                      </span>
                      <span className="text-sm font-medium">{site.name}</span>
                      <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] text-muted">
                        {SITE_TYPE_LABELS[site.type] ?? site.type}
                      </span>
                      <span
                        className={`ml-auto rounded-full px-2 py-0.5 text-[11px] ${
                          site.isActive
                            ? "bg-emerald-500/15 text-emerald-300"
                            : "bg-surface-2 text-muted"
                        }`}
                      >
                        {site.isActive ? "Ouvert" : text("network/ferme")}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-muted">
                      <span aria-hidden>{flag(site.country)} </span>
                      {site.city} · {countryLabel(site.country)}
                      {site.address ? ` · ${site.address}` : ""}
                      {site.managers?.length
                        ? ` · Resp. ${site.managers[0].fullName}`
                        : ""}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-xl border border-line bg-surface">
            <header className="flex items-center justify-between border-b border-line px-4 py-3">
              <h2 className="text-sm font-semibold">Villes &amp; zones de livraison</h2>
              <span className="text-xs text-muted">
                {cities.length} ville(s) · {zones.length} zone(s)
              </span>
            </header>
            <div className="grid gap-4 px-4 py-3 sm:grid-cols-2">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                  Villes
                </p>
                <ul className="mt-2 space-y-1 text-sm">
                  {cities.length === 0 && (
                    <li className="text-xs text-muted">{text("network/aucune-ville-referencee")}</li>
                  )}
                  {cities.slice(0, 24).map((city) => (
                    <li key={city.id} className="flex items-center gap-1.5">
                      <span aria-hidden>{flag(city.country)}</span>
                      <span className="truncate">{city.name}</span>
                      {city.region && (
                        <span className="text-[11px] text-muted">· {city.region}</span>
                      )}
                    </li>
                  ))}
                  {cities.length > 24 && (
                    <li className="text-[11px] text-muted">
                      + {cities.length - 24} autres villes
                    </li>
                  )}
                </ul>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                  Zones
                </p>
                <ul className="mt-2 space-y-1 text-sm">
                  {zones.length === 0 && (
                    <li className="text-xs text-muted">
                      {text("network/aucune-zone-les-livreurs-sont-affectes-a-la-ma")}
                    </li>
                  )}
                  {zones.map((zone) => (
                    <li key={zone.id} className="truncate">
                      {zone.name}
                      <span className="text-[11px] text-muted">
                        {zone.city ? ` · ${zone.city}` : ""}
                        {zone.surcharge ? ` · +${zone.surcharge}` : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </section>
        </div>

        <div className="space-y-4">
          <CountryForm countries={countries} />
          <CityForm countries={countries} />
          <SiteForm countries={countries} cities={cities} />
          <ZoneForm countries={countries} cities={cities} sites={sites} />
        </div>
      </div>
    </>
  );
}
