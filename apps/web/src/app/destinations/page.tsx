import type { Metadata } from "next";
import Link from "next/link";
import { AssistantDock } from "@/components/assistant-panel";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { Photo } from "@/components/photo";
import {
  IconArrowRight,
  IconCheck,
  IconPhone,
  IconSearch,
} from "@/components/icons";
import {
  DESTINATIONS,
  destinationFlag,
  type DestinationMode,
} from "@/lib/destinations";
import {
  getPublicDestinations,
  getPublicOffices,
  getSiteSettings,
  type PublicOffice,
} from "@/lib/api";
import { WorldNetworkMap } from "@/components/world-network-map";
import { buildNetworkMap } from "@/lib/network-map-data";
import { currentLocale } from "@/lib/i18n/server";
import { dictionary, type Dictionary } from "@/lib/i18n";

const fill = (template: string, values: Record<string, string>) =>
  template.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? "");

export const metadata: Metadata = {
  title: "Destinations internationales",
  description:
    "Les pays réellement desservis par le réseau NATAPHIL GLOBAL LOGISTICS, avec les villes couvertes, le mode de transport et le délai indicatif de chaque couloir.",
};

export const instant = false;

/**
 * Délais indicatifs observés, par pays d'achat.
 *
 * Ils ne sont **pas** un engagement commercial : ce sont les fourchettes
 * constatées sur les couloirs, affichées à titre d'information. Un pays sans
 * entrée ici est affiché sans délai plutôt qu'avec un chiffre inventé.
 */
const TRANSIT: Record<string, [number, number, "days" | "hours"]> = {
  CN: [12, 20, "days"],
  TR: [8, 14, "days"],
  AE: [7, 12, "days"],
  NG: [6, 16, "days"],
  CM: [5, 12, "days"],
  CI: [7, 14, "days"],
  SN: [7, 14, "days"],
  TG: [7, 14, "days"],
  BJ: [7, 14, "days"],
  ML: [8, 16, "days"],
  BF: [8, 16, "days"],
  CD: [3, 7, "days"],
  CG: [24, 72, "hours"],
  FR: [8, 15, "days"],
  BE: [8, 15, "days"],
  GA: [4, 9, "days"],
};

/** « 12 à 20 jours » / « 12 to 20 days » / « 12 a 20 dias », selon la langue. */
function transitLabel(
  range: [number, number, "days" | "hours"],
  t: Dictionary["destinationPage"],
  locale: string,
): string {
  const [from, to, unit] = range;
  const label =
    unit === "hours"
      ? t.unitHours
      : locale === "en"
        ? t.unitDaysEn
        : locale === "pt"
          ? t.unitDaysPt
          : t.unitDaysFr;
  return `${from} ${t.transitRangeSeparator} ${to} ${label}`;
}

/** Courant transporté sur un couloir (repère de lecture, pas un catalogue). */
const HIGHLIGHTS: Record<string, [string, string, string][]> = {
  // [fr, en, pt] — un courant par langue, jamais un mot français au milieu
  // d'une page anglaise.
  CN: [
    ["textile", "textiles", "têxteis"],
    ["électronique", "electronics", "eletrónica"],
    ["pièces détachées", "spare parts", "peças sobresselentes"],
  ],
  TR: [
    ["cosmétiques", "cosmetics", "cosméticos"],
    ["textile", "textiles", "têxteis"],
    ["mobilier", "furniture", "mobiliário"],
  ],
  AE: [
    ["électronique", "electronics", "eletrónica"],
    ["parfums", "perfumes", "perfumes"],
    ["pièces auto", "car parts", "peças auto"],
  ],
  NG: [
    ["textile", "textiles", "têxteis"],
    ["vivres", "food staples", "alimentos"],
    ["négoce", "trading", "comércio"],
  ],
};

/** Indice de langue d'un triplet [fr, en, pt]. */
function pick(locale: string, triplet: string[]): string {
  return locale === "en" ? triplet[1] : locale === "pt" ? triplet[2] : triplet[0];
}

/**
 * « A », « A et B », « A, B et C » — jamais de liste à rallonge.
 *
 * Le dernier séparateur vient du dictionnaire : « and » en anglais, « e » en
 * portugais, jamais un « et » français au milieu d'une phrase anglaise.
 */
function labelList(items: string[], lastSeparator: string): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} ${lastSeparator} ${items[items.length - 1]}`;
}

/** Les quatre modes, appariés par position aux textes traduits. */
function modes(t: Dictionary["destinationPage"]) {
  return [
    { mode: "AIR" as DestinationMode, ...t.modes.air },
    { mode: "ROUTE" as DestinationMode, ...t.modes.road },
    { mode: "MER" as DestinationMode, ...t.modes.sea },
    { mode: "LOCAL" as DestinationMode, ...t.modes.local },
  ];
}

export default async function DestinationsPage() {
  // Numéro publié depuis Réglages, comme sur l'accueil et le pied de page.
  const site = await getSiteSettings();
  // Langue du visiteur : choix explicite, sinon réglage de l'administration.
  const locale = await currentLocale(site.defaultLocale);
  const t = dictionary(locale);
  const phoneHref = `tel:${site.phone.replace(/[^\d+]/g, "")}`;

  /**
   * Pays publiés.
   *
   * La source est le **réseau** (pays → villes → sites actifs), pas la liste
   * du code : une destination annoncée doit correspondre à un bureau ou un
   * partenaire réellement ouvert. Si l'API ne répond pas, on retombe sur la
   * liste de référence historique, seule à connaître un couloir non encore
   * saisi dans le réseau.
   */
  let served: {
    code: string;
    name: string;
    cities: string[];
    warehouse: boolean;
    agency: boolean;
  }[] = [];
  let fromNetwork = false;
  /** Agences publiées, réutilisées pour la carte du réseau. */
  let officeList: PublicOffice[] = [];

  try {
    const [countries, offices] = await Promise.all([
      getPublicDestinations(),
      getPublicOffices(),
    ]);
    officeList = offices;
    const active = countries.countries.filter((country) => country.served);
    if (active.length > 0) {
      fromNetwork = true;
      served = active.map((country) => ({
        code: country.code,
        name: country.name,
        cities: country.cities
          .filter((city) => city.served)
          .map((city) => city.name),
        warehouse: country.cities.some((city) => city.warehouse),
        agency: offices.some((office) => office.country === country.code),
      }));
    }
  } catch {
    fromNetwork = false;
  }

  if (!fromNetwork) {
    served = DESTINATIONS.map((destination) => ({
      code: destination.code,
      name: destination.name,
      cities: destination.cities,
      warehouse: destination.group !== "CONGO",
      agency: destination.group === "CONGO",
    }));
  }

  /*
   * Une seule construction de la carte : elle sert à la fois au dessin et au
   * calcul de la légende (« 3 pays · 5 villes »), et deux appels donneraient
   * deux dispositions de libellés différentes.
   */
  const networkMap = buildNetworkMap(officeList);

  return (
    <>
      <SiteHeader active="destinations" />

      <main className="flex-1">
        {/* En-tête illustré */}
        <section className="hero-grid relative overflow-hidden border-b border-line">
          <div className="hero-dots pointer-events-none absolute inset-0 opacity-50" />
          <div className="relative mx-auto grid w-full max-w-7xl items-center gap-10 px-4 py-12 sm:px-6 sm:py-16 lg:grid-cols-[1.05fr_0.95fr] lg:gap-14 lg:py-20">
            <div className="rise">
              <span className="inline-flex items-center gap-2 rounded-full border border-brand/20 bg-brand/10 px-3 py-1 text-[11px] font-medium text-brand-dark sm:text-xs">
                {fill(
                  served.length === 1
                    ? t.destinationPage.badgeOne
                    : t.destinationPage.badgeMany,
                  { count: String(served.length) },
                )}
              </span>
              <h1 className="mt-4 text-[2rem] font-semibold leading-[1.1] tracking-tight sm:text-5xl lg:text-[3.2rem]">
                {t.destinationPage.title}
                <br />
                <span className="bg-gradient-to-r from-brand to-emerald-500 bg-clip-text text-transparent">
                  {t.destinationPage.titleAccent}
                </span>
              </h1>
              <p className="mt-4 max-w-xl text-sm leading-relaxed text-muted sm:text-base">
                {served.length > 0 ? (
                  fill(t.destinationPage.intro, {
                    countries: labelList(
                      served.map((country) => country.name),
                      t.destinationPage.lastSeparator,
                    ),
                  })
                ) : (
                  t.destinationPage.introEmpty
                )}
              </p>

              <div className="mt-7 flex flex-col gap-2.5 sm:flex-row">
                <Link
                  href="/suivi"
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-brand px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-dark"
                >
                  <IconSearch className="size-4" />
                  {t.destinationPage.track}
                </Link>
                <a
                  href={phoneHref}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-line bg-surface px-5 py-3 text-sm font-semibold transition hover:border-brand"
                >
                  <IconPhone className="size-4" />
                  {t.destinationPage.quote}
                </a>
              </div>

              <ul className="mt-7 flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted">
                {t.destinationPage.bullets.map((item) => (
                  <li key={item} className="flex items-center gap-1.5">
                    <IconCheck className="size-3.5 text-brand" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>

            <div className="rise-delay-1 relative">
              <div className="absolute -inset-4 -z-10 rounded-[2rem] bg-gradient-to-br from-brand/15 via-transparent to-amber-200/30 blur-2xl" />
              <Photo
                name="hero-fret"
                priority
                sizes="(min-width: 1024px) 46vw, 100vw"
                className="aspect-4/3 w-full border border-line shadow-xl shadow-black/[0.08]"
              >
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent px-4 pb-3 pt-12 text-[11px] font-medium text-white">
                  {t.destinationPage.photoCaption}
                </div>
              </Photo>
            </div>
          </div>
        </section>

        {/* Modes de transport */}
        <section className="mx-auto w-full max-w-7xl px-4 py-14 sm:px-6 lg:py-16">
          <div className="max-w-2xl">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand">
              {t.destinationPage.modesEyebrow}
            </p>
            <h2 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
              {t.destinationPage.modesTitle}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              {t.destinationPage.modesIntro}
            </p>
          </div>

          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {modes(t.destinationPage).map((item) => (
              <div
                key={item.mode}
                className="rounded-2xl border border-line bg-surface p-5 transition-shadow hover:shadow-md"
              >
                <span className="inline-flex rounded-full bg-brand/10 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-brand-dark">
                  {item.label}
                </span>
                <p className="mt-3 text-xs leading-relaxed text-muted">
                  {item.body}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Photographies de la chaîne logistique */}
        <section className="border-y border-line bg-surface">
          <div className="mx-auto grid w-full max-w-7xl items-center gap-8 px-4 py-14 sm:px-6 lg:grid-cols-2 lg:gap-12 lg:py-16">
            <div className="grid gap-4 sm:grid-cols-2">
              <Photo
                name="port-conteneurs"
                rounded="rounded-2xl"
                sizes="(min-width: 640px) 24vw, 50vw"
                className="aspect-square w-full border border-line"
              />
              <Photo
                name="entrepot-colis"
                rounded="rounded-2xl"
                sizes="(min-width: 640px) 24vw, 50vw"
                className="aspect-square w-full border border-line"
              />
              <Photo
                name="camion-livraison"
                rounded="rounded-2xl"
                sizes="(min-width: 640px) 24vw, 50vw"
                className="aspect-square w-full border border-line"
              />
              <Photo
                name="fret-aerien"
                rounded="rounded-2xl"
                sizes="(min-width: 640px) 24vw, 50vw"
                className="aspect-square w-full border border-line"
              />
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand">
                {t.destinationPage.chainEyebrow}
              </p>
              <h2 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
                {t.destinationPage.chainTitle}
              </h2>
              <ol className="mt-5 space-y-3 text-sm">
                {t.destinationPage.chain.map((step, index) => (
                  <li key={step.title} className="flex gap-3">
                    <span className="grid size-6 shrink-0 place-items-center rounded-full bg-brand text-[11px] font-semibold text-white">
                      {index + 1}
                    </span>
                    <div>
                      <p className="font-medium">{step.title}</p>
                      <p className="text-xs leading-relaxed text-muted">
                        {step.body}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </section>

        {/* Carte du réseau : les agences, sur une vraie géographie. */}
        <section className="border-y border-line bg-[#08211a] text-white">
          <div className="mx-auto grid w-full max-w-7xl gap-8 px-4 py-12 sm:px-6 lg:grid-cols-[1.35fr_0.65fr] lg:items-center lg:py-16">
            <div className="mx-auto w-full max-w-[560px]">
              <WorldNetworkMap data={networkMap} t={t} />
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-emerald-300">
                {t.destinations.eyebrow}
              </p>
              <h2 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
                {t.destinations.mapTitle}
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-white/70">
                {t.destinations.mapIntro}
              </p>
            </div>
          </div>
        </section>

        {/* Pays desservis */}
        <section className="mx-auto w-full max-w-7xl px-4 py-14 sm:px-6 lg:py-16">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand">
                {t.destinationPage.countriesEyebrow}
              </p>
              <h2 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
                {t.destinationPage.countriesTitle}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                {t.destinationPage.countriesIntro}
              </p>
            </div>
            <a
              href={phoneHref}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand hover:text-brand-dark"
            >
              {t.destinationPage.requestDestination}
              <IconArrowRight className="size-4" />
            </a>
          </div>

          <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {served.map((destination) => (
              <article
                key={destination.code}
                className="group rounded-2xl border border-line bg-surface p-4 transition hover:border-brand/40 hover:shadow-md"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <span
                      aria-hidden
                      className="grid size-10 place-items-center rounded-xl bg-black/[0.03] text-xl"
                    >
                      {destinationFlag(destination.code)}
                    </span>
                    <div>
                      <h4 className="text-sm font-semibold">{destination.name}</h4>
                      <p className="text-[11px] text-muted">
                        {destination.agency
                          ? t.destinationPage.agencyOnSite
                          : t.destinationPage.viaPartner}
                        {destination.warehouse
                          ? t.destinationPage.warehouseSuffix
                          : ""}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-full bg-brand/10 px-2 py-0.5 text-[10px] font-semibold text-brand-dark">
                    {t.destinationPage.open}
                  </span>
                </div>

                <p className="mt-3 text-xs text-muted">
                  {destination.cities.join(" · ") || t.destinationPage.servedCity}
                </p>

                <dl className="mt-3 flex items-center justify-between gap-2 border-t border-line pt-3 text-[11px]">
                  <div>
                    <dt className="text-muted">{t.destinationPage.transitLabel}</dt>
                    <dd className="font-medium">
                      {TRANSIT[destination.code]
                        ? transitLabel(TRANSIT[destination.code], t.destinationPage, locale)
                        : t.destinationPage.transitFallback}
                    </dd>
                  </div>
                  <div className="text-right">
                    <dt className="text-muted">
                      {t.destinationPage.highlightsLabel}
                    </dt>
                    <dd className="font-medium">
                      {(
                        HIGHLIGHTS[destination.code]?.map((triplet) =>
                          pick(locale, triplet),
                        ) ?? [t.destinationPage.highlightsFallback]
                      )
                        .slice(0, 2)
                        .join(", ")}
                    </dd>
                  </div>
                </dl>
              </article>
            ))}
          </div>

          <p className="mt-6 text-xs text-muted">
            {fromNetwork
              ? t.destinationPage.listFromNetwork
              : t.destinationPage.listFallback}
          </p>

          <p className="mt-8 rounded-xl border border-brand/20 bg-brand/5 p-4 text-xs leading-relaxed text-brand-dark">
            <strong>{t.destinationPage.noticeTitle}</strong>{" "}
            {t.destinationPage.noticeText}
          </p>
        </section>

        {/* Appel à l'action */}
        <section className="px-4 pb-16 sm:px-6">
          <div className="mx-auto w-full max-w-7xl overflow-hidden rounded-3xl bg-gradient-to-br from-brand-dark via-brand to-emerald-700 px-6 py-10 text-white sm:px-10 sm:py-12">
            <div className="flex flex-col items-start justify-between gap-6 lg:flex-row lg:items-center">
              <div className="max-w-xl">
                <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">
                  {t.destinationPage.ctaTitle}
                </h2>
                <p className="mt-2 text-sm text-white/80">
                  {t.destinationPage.ctaText}
                </p>
              </div>
              <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
                <a
                  href={phoneHref}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-white px-5 py-3 text-sm font-semibold text-brand-dark transition hover:bg-white/90"
                >
                  <IconPhone className="size-4" />
                  {site.phone}
                </a>
                <Link
                  href="/client"
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/30 px-5 py-3 text-sm font-semibold transition hover:bg-white/10"
                >
                  {t.destinationPage.clientArea}
                  <IconArrowRight className="size-4" />
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      <AssistantDock />

      <SiteFooter />
    </>
  );
}
