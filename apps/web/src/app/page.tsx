import Image from "next/image";
import Link from "next/link";
import { SiteFooter, SiteHeader, FloatingWhatsapp } from "@/components/site-chrome";
import { PartnersBand } from "@/components/partners-band";
import { AssistantDock } from "@/components/assistant-panel";
import { PHOTOS, Photo } from "@/components/photo";
import { Logo } from "@/components/logo";
import { QuoteForm } from "@/components/quote-form";
import { ServiceQuoteLink } from "@/components/service-quote-link";
import { WorldNetworkMap } from "@/components/world-network-map";
import { buildNetworkMap } from "@/lib/network-map-data";
import { TrackForm } from "@/components/track-form";
import {
  IconArrowRight,
  IconCheck,
  IconClock,
  IconGlobe,
  IconMail,
  IconPackage,
  IconPhone,
  IconPin,
  IconPlane,
  IconShield,
  IconShip,
  IconTruck,
  IconUsers,
  IconWarehouse,
} from "@/components/icons";
import {
  getContentOverrides,
  getPublicDestinations,
  getPublicFaq,
  getPublicLatest,
  getPublicOffices,
  getSiteSettings,
  listPublicPartners,
  STATUS_FLOW,
  type PublicContent,
  type PublicDestination,
  type QuoteMode,
  type PublicFaqEntry,
  type PublicOffice,
} from "@/lib/api";
import { PHONE_DISPLAY, telHref, whatsappHref } from "@/lib/contact";
import { currentLocale } from "@/lib/i18n/server";
import { dictionary, dateLocale, type Dictionary } from "@/lib/i18n";
import type { Locale } from "@mb/shared";
import { siteUrl } from "@/lib/site-url";

export const instant = false;

/**
 * Page d'accueil publique.
 *
 * Principe tenu ici, section par section : **rien n'est affiché qui ne soit
 * vrai**. Les destinations viennent du réseau administrable (une ville n'est
 * montrée que si un site y est ouvert), les chiffres sont ceux de la base, les
 * questions viennent de la FAQ administrable, les contacts viennent des
 * Réglages. Quand une source est absente, la section correspondante
 * disparaît au lieu d'afficher un exemple inventé.
 *
 * Les parcours existants (suivi, espace client, administration) ne sont pas
 * modifiés : la page renvoie vers leurs adresses, qui restent inchangées.
 */

/**
 * Date courte, dans la langue du visiteur.
 *
 * `dateLocale` évite les formats ambigus : « 12 déc. » en français, « 12 Dec »
 * en anglais, « 12 de dez. » en portugais.
 */
const dateLabel = (value: string | Date, locale: Locale) =>
  new Date(value).toLocaleDateString(dateLocale(locale), {
    day: "2-digit",
    month: "short",
  });

/** Titre de section réutilisé partout : le titre, puis son chapô. */
function SectionHead({
  title,
  intro,
  align = "left",
  tone = "light",
}: {
  title: string;
  intro?: string;
  align?: "left" | "center";
  tone?: "light" | "dark";
}) {
  return (
    <div className={align === "center" ? "mx-auto max-w-2xl text-center" : "max-w-2xl"}>
      <h2
        className={`text-balance text-2xl font-semibold tracking-tight sm:text-3xl ${
          tone === "dark" ? "text-white" : "text-foreground"
        }`}
      >
        {title}
      </h2>
      {intro && (
        <p
          className={`mt-3 text-[15px] leading-relaxed sm:text-base ${
            tone === "dark" ? "text-white/80" : "text-muted"
          }`}
        >
          {intro}
        </p>
      )}
    </div>
  );
}

/** Quatre étapes numérotées ; les textes seulement sont traduits. */
function steps(t: Dictionary) {
  return t.steps.items;
}

/**
 * Les quatre engagements, avec leur icône.
 *
 * L'icône fait partie du sens de l'engagement : elle est appariée par position
 * aux textes traduits, qui conservent le même ordre dans les trois langues.
 */
const ENGAGEMENT_ICONS = [IconShield, IconClock, IconUsers, IconGlobe] as const;

function engagements(t: Dictionary) {
  return t.commitments.items.map((item, index) => ({
    ...item,
    icon: ENGAGEMENT_ICONS[index] ?? IconShield,
  }));
}

/** Prestations proposées aux entreprises, traduites une à une. */
function entreprisePoints(t: Dictionary) {
  return t.companies.points;
}

/**
 * Les sept services, expliqués un par un.
 *
 * L'ordre, les ancres et les icônes sont décidés ici ; seuls les textes
 * viennent du dictionnaire. Cela évite qu'une traduction réordonne la page ou
 * associe une icône au mauvais métier.
 *
 * Chaque fiche dit trois choses qu'un visiteur cherche vraiment : ce qui est
 * couvert, le délai habituel et ce qu'il faut fournir pour démarrer. Le bouton
 * ouvre la demande de devis **déjà qualifiée** (mode de transport et objet), au
 * lieu de renvoyer vers un formulaire vide.
 */
type GuideEntry = {
  id: keyof Dictionary["serviceGuide"]["items"];
  icon: typeof IconTruck;
  anchor: string;
  presetMode: QuoteMode;
};

const SERVICE_GUIDE: GuideEntry[] = [
  { id: "local", icon: IconTruck, anchor: "livraison-locale", presetMode: "LOCAL" },
  { id: "import", icon: IconGlobe, anchor: "importation", presetMode: "A_CONFIRMER" },
  { id: "export", icon: IconPackage, anchor: "exportation", presetMode: "A_CONFIRMER" },
  { id: "maritime", icon: IconShip, anchor: "maritime", presetMode: "SEA" },
  { id: "air", icon: IconPlane, anchor: "aerien", presetMode: "AIR" },
  { id: "storage", icon: IconWarehouse, anchor: "stockage", presetMode: "A_CONFIRMER" },
  { id: "sourcing", icon: IconUsers, anchor: "achats", presetMode: "A_CONFIRMER" },
];

/**
 * Carte du réseau — remplacée par une vraie carte du monde.
 *
 * L'ancien dessin plaçait six cercles abstraits à des positions fixes et
 * n'affichait que les pays « servis » de la table des destinations : le Congo,
 * où se trouvent trois agences sur quatre, n'y figurait même pas. Voir
 * `@/components/world-network-map` et `@/lib/network-map-data`.
 */

function DestinationCard({
  country,
  t,
}: {
  country: PublicDestination;
  t: Dictionary;
}) {
  const cities = country.cities.filter((city) => city.served);
  const warehouse = country.cities.some((city) => city.warehouse);

  // La carte est blanche : sans couleur explicite, elle héritait du texte
  // blanc du bandeau vert et le nom du pays devenait invisible.
  return (
    <article className="rounded-2xl border border-line bg-surface p-4 text-foreground">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-lg leading-none" aria-hidden>
            {country.flag}
          </p>
          <h3 className="mt-1.5 text-base font-semibold">{country.name}</h3>
        </div>
        <span className="rounded-full bg-brand-soft px-2 py-0.5 text-[13px] font-semibold text-brand-dark">
          {t.destinations.open}
        </span>
      </div>
      <p className="mt-2 text-xs text-muted">
        {cities.map((city) => city.name).join(", ") ||
          t.destinations.servedCity}
      </p>
      <div className="mt-3 flex flex-wrap gap-1.5 text-xs text-brand-dark">
        {warehouse && (
          <span className="rounded bg-accent-soft px-1.5 py-0.5 font-medium">
            {t.destinations.warehouse}
          </span>
        )}
        {cities.some((city) => city.sites.length > 0) && (
          <span className="rounded bg-brand-soft px-1.5 py-0.5 font-medium">
            {t.destinations.agencyOnSite}
          </span>
        )}
      </div>
    </article>
  );
}

/** Encadré de suivi : le formulaire, plus le dernier colis réellement en cours. */
function TrackingPanel({
  latest,
  t,
  locale,
}: {
  t: Dictionary;
  locale: Locale;
  latest: {
    trackingNumber: string;
    status: string;
    originCity?: string | null;
    destinationCity?: string | null;
    originAgency?: { city: string } | null;
    destinationAgency?: { city: string } | null;
    expectedAt: string | null;
    events: { status: string; location: string | null; createdAt: string }[];
  } | null;
}) {
  const origin = latest?.originCity ?? latest?.originAgency?.city ?? null;
  const destination =
    latest?.destinationCity ?? latest?.destinationAgency?.city ?? null;
  const done = latest ? STATUS_FLOW.indexOf(latest.status as never) : -1;

  return (
    <div
      className={`rounded-2xl border border-line bg-surface p-4 sm:p-6 ${
        latest
          ? "grid gap-5 lg:grid-cols-[1.35fr_1fr] lg:items-center lg:gap-8"
          : ""
      }`}
    >
      <div>
        <div className="flex items-center gap-2 text-brand-dark">
          <IconPackage className="size-5" />
          <p className="text-sm font-semibold">{t.track.title}</p>
        </div>
        <p className="mt-1 text-xs leading-relaxed text-muted">
          {t.track.text}
        </p>

        <div className="mt-3.5">
          <TrackForm t={t.track} />
        </div>
      </div>

      {latest && (
        <div className="rounded-xl border border-line bg-background p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {/* Le texte du héros est blanc : sans couleur explicite, le
                numéro s'écrivait en blanc sur la carte blanche. */}
            <p className="font-mono text-[13px] font-semibold tracking-wide text-foreground">
              {latest.trackingNumber}
            </p>
            <span className="text-[13px] text-muted">
              {t.track.lastActivity}
            </span>
          </div>
          {origin && destination && (
            <p className="mt-1 flex items-center gap-1.5 text-[13px] text-muted">
              {origin} <span aria-hidden>→</span> {destination}
            </p>
          )}
          <ol className="mt-3 flex items-center gap-1">
            {STATUS_FLOW.slice(0, 5).map((status, index) => (
              <li key={status} className="flex flex-1 items-center gap-1">
                <span
                  className={`h-1.5 flex-1 rounded-full ${
                    index <= done ? "bg-brand-light" : "bg-line"
                  }`}
                />
              </li>
            ))}
          </ol>
          <p className="mt-2 text-[13px] text-muted">
            {latest.expectedAt
              ? `${t.track.estimated} ${dateLabel(latest.expectedAt, locale)}`
              : t.track.estimatedUnknown}
          </p>
        </div>
      )}
    </div>
  );
}

function ContactCard({
  office,
  hours,
  write,
}: {
  office: PublicOffice;
  hours?: string;
  write: string;
}) {
  return (
    <article className="rounded-2xl border border-line bg-surface p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-brand">
            {office.code}
          </p>
          <h3 className="mt-1 text-base font-semibold">
            {office.city}, {office.countryName}
          </h3>
        </div>
        <IconPin className="size-4 shrink-0 text-accent" />
      </div>
      <ul className="mt-2 space-y-1.5 text-[15px] text-muted">
        {office.address && <li>{office.address}</li>}
        {office.hours && <li>{office.hours}</li>}
        {!office.hours && hours && <li>{hours}</li>}
      </ul>
      <div className="mt-3 flex flex-wrap gap-2 text-sm font-medium">
        {office.phone && (
          <a
            href={telHref(office.phone)}
            className="inline-flex items-center gap-1 inline-flex min-h-10 items-center rounded-lg border border-line px-3 hover:border-brand"
          >
            <IconPhone className="size-3" /> {office.phone}
          </a>
        )}
        {office.email && (
          <a
            href={`mailto:${office.email}`}
            className="inline-flex items-center gap-1 inline-flex min-h-10 items-center rounded-lg border border-line px-3 hover:border-brand"
          >
            <IconMail className="size-3" /> {write}
          </a>
        )}
      </div>
    </article>
  );
}

function FaqList({ entries }: { entries: PublicFaqEntry[] }) {
  return (
    <div className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
      {entries.map((entry) => (
        <details key={entry.id} className="group px-4 py-3 open:bg-background/60">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-medium">
            {entry.question}
            <span
              aria-hidden
              className="grid size-6 shrink-0 place-items-center rounded-full border border-line text-muted transition group-open:rotate-45"
            >
              +
            </span>
          </summary>
          <p className="mt-2 pr-6 text-sm leading-relaxed text-muted">
            {entry.answer}
          </p>
        </details>
      ))}
    </div>
  );
}

export default async function Home() {
  // Les lectures publiques ne dépendent pas des réglages du site : on les
  // lance **en même temps** que `getSiteSettings()`, au lieu de les attendre
  // derrière elle. Sur une API lente, cela divise le temps de réponse de la
  // page d'accueil par deux. Seule la FAQ attend la langue, donc les réglages.
  const settle = <T,>(promise: Promise<T>) =>
    promise.then(
      (value) => ({ status: "fulfilled" as const, value }),
      (reason) => ({ status: "rejected" as const, reason }),
    );

  const [
    site,
    destinationResult,
    officeResult,
    latestResult,
    contentResult,
    partnerResult,
  ] = await Promise.all([
      // Coordonnées publiées depuis Réglages : un nouveau numéro apparaît ici
      // sans redéploiement.
      getSiteSettings(),
      settle(getPublicDestinations()),
      settle(getPublicOffices()),
      settle(getPublicLatest()),
      // Surcharges de textes saisies dans /admin/contenus (vide = défaut).
      settle(getContentOverrides()),
      // Bandeau partenaires (admin) — sans partenaire, le bandeau des pays reste.
      settle(listPublicPartners()),
    ]);

  // Langue de la vitrine : le choix du visiteur prime sur le réglage admin.
  const locale = await currentLocale(site.defaultLocale);
  const t = dictionary(locale);

  /*
   * Textes de l'accueil : la surcharge enregistrée depuis `/admin/contenus`
   * remplace le dictionnaire, clé par clé. Une clé absente — ou un champ
   * laissé vide côté admin — retombe sur le texte d'origine ; les badges
   * imbriqués ne sont pas éditables et gardent toujours le dictionnaire.
   */
  const heroSource: Record<string, string> =
    contentResult.status === "fulfilled"
      ? (contentResult.value[locale as keyof PublicContent] ?? {})
      : {};
  const heroPatched: Partial<Omit<typeof t.hero, "badges">> = {};
  for (const [key, value] of Object.entries(heroSource)) {
    if (key.startsWith("hero.") && !key.slice("hero.".length).includes(".")) {
      heroPatched[key.slice("hero.".length) as keyof Omit<typeof t.hero, "badges">] =
        value;
    }
  }
  const hero = { ...t.hero, ...heroPatched };

  const destinations: PublicDestination[] =
    destinationResult.status === "fulfilled"
      ? destinationResult.value.countries
      : [];
  const offices: PublicOffice[] =
    officeResult.status === "fulfilled" ? officeResult.value : [];
  const latest: Awaited<ReturnType<typeof getPublicLatest>> =
    latestResult.status === "fulfilled" ? latestResult.value : null;

  const faqResult = await settle(getPublicFaq(locale));
  const faq: PublicFaqEntry[] =
    faqResult.status === "fulfilled" ? faqResult.value : [];

  const servedCountries = destinations.filter((country) => country.served);
  /*
   * Les épingles viennent des **agences publiées** (`/public/offices`), pas de
   * la table des destinations : c'est la même source que la page Contact, donc
   * une agence ajoutée depuis l'administration apparaît ici sans redéploiement.
   */
  const networkMap = buildNetworkMap(offices);
  const originCountries = servedCountries.filter(
    (country) => country.code !== "CG" && country.code !== "CD",
  );

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "MovingCompany",
    name: "NATAPHIL GLOBAL LOGISTICS",
    description:
      t.meta.description,
    url: siteUrl(),
    // Chaque bureau publié dans les Réglages est un point de contact réel.
    telephone: site.phone,
    email: site.email,
    contactPoint: site.contacts.map((entry) => ({
      "@type": "ContactPoint",
      name: entry.label,
      telephone: entry.phone,
      contactType: "customer service",
      areaServed: entry.location || undefined,
    })),
    address: {
      "@type": "PostalAddress",
      streetAddress: site.address,
      addressLocality: site.city,
      addressCountry: site.country,
    },
    areaServed: servedCountries.map((country) => ({
      "@type": "Country",
      name: country.name,
    })),
    openingHours: site.hours,
  };

  return (
    <>
      <SiteHeader />

      <main className="flex-1">
        {/* ------------------------------------------------------------------ */}
        {/* Héros                                                              */}
        {/* ------------------------------------------------------------------ */}
        <section className="relative isolate overflow-hidden bg-[#0e1113] text-white">
          <Image
            src={PHOTOS["terminal-conteneurs"].src}
            alt={PHOTOS["terminal-conteneurs"].alt}
            fill
            priority
            sizes="100vw"
            className="-z-20 object-cover object-[25%_50%] lg:object-center"
          />
          {/* Voile : le texte reste lisible quelle que soit la photo dessous. */}
          <div className="absolute inset-0 -z-10 bg-[#0e1113]/60 lg:bg-transparent lg:bg-gradient-to-r lg:from-[#0e1113]/95 lg:via-[#0e1113]/75 lg:to-[#0e1113]/10" />
          <div className="mx-auto w-full max-w-7xl px-4 pb-10 pt-14 sm:px-6 sm:pt-20 lg:pb-16 lg:pt-28">
            <div className="rise max-w-2xl">
              {/* Le sur-titre d'origine répète la seconde ligne du titre : il ne
                  s'affiche que s'il a été réécrit depuis l'administration. */}
              {hero.eyebrow.trim().toLowerCase() !== hero.titleHighlight.trim().toLowerCase() && (
                <p className="text-sm font-semibold text-accent">{hero.eyebrow}</p>
              )}
              {/*
               * Titre sur deux lignes pleines : la première nomme le métier,
               * la seconde — en jaune — dit la portée. Le retour à la ligne
               * est forcé (`block`) plutôt que laissé au hasard : sinon le
               * navigateur posait un « de » orphelin en fin de première ligne.
               */}
              <h1 className="mt-4 text-[1.6rem] font-extrabold leading-[1.12] tracking-tight sm:text-[2rem] lg:text-[2.05rem] xl:text-[2.85rem]">
                <span className="block">{hero.titleTop}</span>
                <span className="block text-accent">{hero.titleHighlight}</span>
              </h1>
              <p className="mt-4 max-w-xl text-sm leading-relaxed text-white/80 sm:text-[15px]">
                {hero.text}
              </p>

              <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
                <Link
                  href="/#devis"
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-accent px-5 py-3 text-sm font-semibold text-[#08130c] transition hover:brightness-105"
                >
                  {hero.quote}
                  <IconArrowRight className="size-4" />
                </Link>
                <Link
                  href="/suivi"
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/30 bg-surface/5 px-5 py-3 text-sm font-semibold text-white backdrop-blur transition hover:bg-surface/15"
                >
                  {hero.track}
                </Link>
              </div>

              <ul className="mt-7 hidden max-w-md grid-cols-1 gap-x-4 gap-y-2.5 text-[13px] text-white/85 sm:grid sm:grid-cols-2">
                {[
                  { icon: IconTruck, label: t.hero.badges.local },
                  { icon: IconGlobe, label: t.hero.badges.international },
                  { icon: IconWarehouse, label: t.hero.badges.warehouses },
                  { icon: IconPackage, label: t.hero.badges.tracking },
                ].map((item) => (
                  <li key={item.label} className="flex items-center gap-2 whitespace-nowrap">
                    <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-surface/10 text-accent">
                      <item.icon className="size-4" />
                    </span>
                    {item.label}
                  </li>
                ))}
              </ul>
            </div>
          </div>
          <div className="relative mx-auto w-full max-w-7xl px-4 pb-10 sm:px-6 lg:pb-12">
            <TrackingPanel latest={latest} t={t} locale={locale} />
          </div>
        </section>

        {/* ------------------------------------------------------------------ */}
        {/* Services                                                           */}
        {/* ------------------------------------------------------------------ */}
        {/*
         * Un métier par ligne, à ouvrir. Les sept services étaient présentés
         * deux fois de suite (vignettes, puis fiches) : le visiteur relisait
         * la même liste avant d'atteindre le devis. Chaque ligne répond aux
         * trois questions posées au téléphone — ce qui est couvert, en combien
         * de temps, ce qu'il faut fournir — puis ouvre un devis pré-rempli.
         */}
        <section id="services" className="mx-auto w-full max-w-7xl scroll-mt-20 px-4 py-14 sm:px-6 lg:py-20">
          <div className="grid gap-8 lg:grid-cols-[0.8fr_1.2fr] lg:gap-14">
            <div className="lg:sticky lg:top-24 lg:self-start">
              <SectionHead title={t.services.title} intro={t.services.intro} />
              <Photo
                name="avion-chargement"
                rounded="rounded-2xl"
                sizes="(min-width: 1024px) 38vw, 100vw"
                className="mt-6 hidden aspect-4/3 w-full lg:block"
              />
            </div>

            <div className="border-t border-line">
              {SERVICE_GUIDE.map((entry, index) => {
                const item = t.serviceGuide.items[entry.id];
                const summary = t.services.items[entry.id];
                const Icon = entry.icon;
                return (
                  <details
                    key={entry.id}
                    id={`service-${entry.anchor}`}
                    name="services"
                    open={index === 0}
                    className="group scroll-mt-24 border-b border-line"
                  >
                    <summary className="flex cursor-pointer list-none items-start gap-4 py-5 [&::-webkit-details-marker]:hidden">
                      <Icon className="mt-0.5 size-6 shrink-0 text-brand-dark" />
                      <span className="min-w-0 flex-1">
                        <span className="block text-lg font-semibold leading-snug">
                          {summary.title}
                        </span>
                        <span className="mt-1 block text-[15px] leading-relaxed text-muted">
                          {summary.text}
                        </span>
                      </span>
                      <span
                        aria-hidden
                        className="mt-0.5 grid size-7 shrink-0 place-items-center text-xl text-muted transition group-open:rotate-45"
                      >
                        +
                      </span>
                    </summary>

                    <div className="pb-7 sm:pl-10">
                      <p className="flex items-start gap-2 text-[15px]">
                        <IconClock className="mt-0.5 size-5 shrink-0 text-brand-dark" />
                        <span>
                          <span className="font-semibold">{t.serviceGuide.delaysLabel}</span>
                          <span className="block text-muted">{item.delays}</span>
                        </span>
                      </p>
                      <div className="mt-5 grid gap-5 sm:grid-cols-2">
                        <div>
                          <p className="text-[15px] font-semibold">{t.serviceGuide.coversLabel}</p>
                          <ul className="mt-2 space-y-1.5 text-[15px] text-muted">
                            {item.covers.map((line) => (
                              <li key={line} className="flex items-start gap-2">
                                <IconCheck className="mt-1 size-4 shrink-0 text-brand-dark" />
                                {line}
                              </li>
                            ))}
                          </ul>
                        </div>
                        <div>
                          <p className="text-[15px] font-semibold">{t.serviceGuide.needsLabel}</p>
                          <ul className="mt-2 list-disc space-y-1.5 pl-5 text-[15px] text-muted marker:text-muted">
                            {item.needs.map((line) => (
                              <li key={line}>{line}</li>
                            ))}
                          </ul>
                        </div>
                      </div>
                      <div className="mt-6">
                        <ServiceQuoteLink
                          mode={entry.presetMode}
                          description={t.serviceGuide.presets[entry.id]}
                          label={t.serviceGuide.startLabel}
                        />
                      </div>
                    </div>
                  </details>
                );
              })}
            </div>
          </div>
        </section>

        {/* ------------------------------------------------------------------ */}
        {/* Import - Export                                                    */}
        {/* ------------------------------------------------------------------ */}
        <section id="import-export" className="scroll-mt-20 border-y border-line bg-surface">
          <div className="mx-auto grid w-full max-w-7xl gap-10 px-4 py-14 sm:px-6 lg:grid-cols-[0.95fr_1.05fr] lg:items-center lg:py-20">
            <div>
              <SectionHead
                title={t.importExport.title}
                intro={t.importExport.intro}
              />
              <div className="mt-6 grid gap-3 sm:grid-cols-2">
                <div className="rounded-2xl border border-line bg-background p-4">
                  <p className="text-sm font-semibold text-brand">
                    {t.importExport.toCongo}
                  </p>
                  <p className="mt-1.5 text-sm text-muted">
                    {t.importExport.toCongoText}
                  </p>
                </div>
                <div className="rounded-2xl border border-line bg-background p-4">
                  <p className="text-sm font-semibold text-brand">
                    {t.importExport.fromCongo}
                  </p>
                  <p className="mt-1.5 text-sm text-muted">
                    {t.importExport.fromCongoText}
                  </p>
                </div>
              </div>
              <Link
                href="/#devis"
                className="mt-5 inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-3 text-sm font-semibold transition hover:bg-brand-dark"
              >
                {t.importExport.cta}
                <IconArrowRight className="size-4" />
              </Link>
            </div>

            <div className="overflow-hidden rounded-3xl border border-line">
              <Photo
                name="route-conteneurs"
                rounded="rounded-none"
                sizes="(min-width: 1024px) 48vw, 100vw"
                className="aspect-16/10 w-full"
              />
            </div>
          </div>
        </section>

        {/* ------------------------------------------------------------------ */}
        {/* Livraison locale                                                   */}
        {/* ------------------------------------------------------------------ */}
        <section id="livraison" className="mx-auto w-full max-w-7xl scroll-mt-20 px-4 py-14 sm:px-6 lg:py-20">
          <div className="grid gap-8 lg:grid-cols-[1.05fr_0.95fr] lg:items-center">
            <div className="overflow-hidden rounded-3xl border border-line">
              <Photo
                name="livraison-colis"
                rounded="rounded-none"
                sizes="(min-width: 1024px) 48vw, 100vw"
                className="aspect-16/10 w-full"
              />
            </div>
            <div>
              <SectionHead
                title={t.delivery.title}
                intro={t.delivery.text}
              />
              <ul className="mt-5 grid gap-2 text-sm text-muted sm:grid-cols-2">
                {t.delivery.points.map((item) => (
                  <li key={item} className="flex items-center gap-2">
                    <IconCheck className="size-4 shrink-0 text-brand-light" />
                    {item}
                  </li>
                ))}
              </ul>
              <div className="mt-6 flex flex-wrap gap-2.5">
                <Link
                  href="/suivi"
                  className="inline-flex items-center gap-2 rounded-xl border border-line px-4 py-2.5 text-sm font-semibold hover:border-brand"
                >
                  {t.delivery.track}
                </Link>
                <a
                  href={telHref(site.phone)}
                  className="inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-[#08130c] hover:brightness-105"
                >
                  <IconPhone className="size-4" /> {t.delivery.call}
                </a>
              </div>
            </div>
          </div>
        </section>

        {/* ------------------------------------------------------------------ */}
        {/* Comment ça marche                                                  */}
        {/* ------------------------------------------------------------------ */}
        <section className="border-y border-line bg-surface">
          <div className="mx-auto w-full max-w-7xl px-4 py-14 sm:px-6 lg:py-20">
            <SectionHead
              align="center"
              title={t.steps.title}
              intro={t.steps.intro}
            />
            <ol className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {steps(t).map((step, index) => (
                <li
                  key={step.title}
                  className="relative rounded-2xl border border-line bg-background p-5"
                >
                  <span className="grid size-9 place-items-center rounded-xl bg-brand text-sm font-semibold">
                    {index + 1}
                  </span>
                  <h3 className="mt-3 text-base font-semibold">{step.title}</h3>
                  <p className="mt-1.5 text-[15px] leading-relaxed text-muted">
                    {step.text}
                  </p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* ------------------------------------------------------------------ */}
        {/* Destinations                                                       */}
        {/* ------------------------------------------------------------------ */}
        <section id="destinations" className="band-forest scroll-mt-20 text-white">
          <div className="mx-auto grid w-full max-w-7xl gap-10 px-4 py-14 sm:px-6 lg:grid-cols-2 lg:items-center lg:py-20">
            <div>
              <SectionHead
                tone="dark"
                title={t.destinations.title}
                intro={t.destinations.intro}
              />
              <div className="mt-6">
              {servedCountries.length > 0 ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  {servedCountries.map((country) => (
                    <DestinationCard
                      key={country.code}
                      country={country}
                      t={t}
                    />
                  ))}
                  {/* Une carte qui n'affirme rien de faux : elle rappelle la
                      seule voie possible pour un pays hors réseau, et évite
                      qu'une colonne reste vide quand une seule destination
                      est publiée. */}
                  <article className="flex flex-col justify-between rounded-2xl border border-dashed border-white/25 bg-surface/5 p-4 text-white">
                    <div>
                      <p className="text-sm font-semibold text-accent">
                        {t.destinations.otherDestination}
                      </p>
                      <p className="mt-1.5 text-sm font-semibold">
                        {t.destinations.notListed}
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-white/70">
                        {t.destinations.notListedText}
                      </p>
                    </div>
                    <Link
                      href="/#devis"
                      className="mt-3 inline-flex items-center gap-1.5 text-[13px] font-semibold text-accent"
                    >
                      {t.destinations.checkMine}
                      <IconArrowRight className="size-3.5" />
                    </Link>
                  </article>
                </div>
              ) : (
                <div className="rounded-2xl border border-white/15 bg-surface/5 p-6 text-sm text-white/80">
                  <p className="font-semibold text-white">
                    {t.destinations.networkUpdating}
                  </p>
                  <p className="mt-1.5">{t.destinations.networkUpdatingText}</p>
                  <Link
                    href="/#devis"
                    className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-accent"
                  >
                    {t.destinations.requestCheck}
                    <IconArrowRight className="size-4" />
                  </Link>
                </div>
              )}

              {originCountries.length > 0 && (
                <p className="mt-4 text-[13px] text-white/60">
                  {t.destinations.linkedCountries}{" "}
                  {originCountries.map((country) => country.name).join(", ")}
                </p>
              )}
              </div>
              <div className="mt-6 flex flex-wrap gap-2.5">
                <Link
                  href="/destinations"
                  className="inline-flex items-center gap-2 rounded-xl bg-accent px-5 py-3 text-sm font-semibold text-[#08130c] hover:brightness-105"
                >
                  {t.destinations.seeAll}
                  <IconArrowRight className="size-4" />
                </Link>
                <Link
                  href="/#devis"
                  className="inline-flex items-center gap-2 rounded-xl border border-white/25 px-5 py-3 text-sm font-semibold text-white hover:bg-surface/10"
                >
                  {t.destinations.checkRoute}
                </Link>
              </div>
            </div>

            <div className="mx-auto w-full max-w-[560px]">
              <WorldNetworkMap data={networkMap} t={t} />
            </div>
          </div>
        </section>

        {/* ------------------------------------------------------------------ */}
        {/* Ouvrir sa boutique                                                 */}
        {/* ------------------------------------------------------------------ */}
        <section
          id="vendre"
          className="scroll-mt-20 border-b border-line bg-surface"
        >
          <div className="mx-auto grid w-full max-w-7xl items-center gap-8 px-4 py-12 sm:px-6 lg:grid-cols-2 lg:gap-14 lg:py-16">
            <Photo
              name="boutique-wax"
              rounded="rounded-2xl"
              sizes="(min-width: 1024px) 48vw, 100vw"
              className="aspect-3/2 w-full lg:order-last"
            />
            <div>
              <SectionHead title={t.shop.bvTitle} intro={t.shop.bvIntro} />
              <ol className="mt-6 space-y-4">
                {[
                  [t.shop.bvStep1, t.shop.bvStep1T],
                  [t.shop.bvStep2, t.shop.bvStep2T],
                  [t.shop.bvStep3, t.shop.bvStep3T],
                ].map(([title, detail], index) => (
                  <li key={title} className="flex gap-4">
                    <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brand-soft text-sm font-bold text-brand-dark">
                      {index + 1}
                    </span>
                    <div>
                      <h3 className="text-base font-semibold normal-case">
                        {title}
                      </h3>
                      <p className="mt-0.5 text-[15px] leading-relaxed text-muted">
                        {detail}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
              <Link
                href="/devenir-fournisseur"
                className="mt-7 inline-flex min-h-12 items-center rounded-xl bg-brand px-6 text-[15px] font-semibold hover:bg-brand-dark"
              >
                {t.shop.bvCtaNew}
              </Link>
            </div>
          </div>
        </section>

        {/* ------------------------------------------------------------------ */}
        {/* Engagements                                                        */}
        {/* ------------------------------------------------------------------ */}
        <section className="mx-auto w-full max-w-7xl px-4 py-14 sm:px-6 lg:py-20">
          <SectionHead
            title={t.commitments.title}
            intro={t.commitments.intro}
          />
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {engagements(t).map((item) => (
              <article key={item.title} className="rounded-2xl border border-line bg-surface p-5">
                <span className="grid size-10 place-items-center rounded-xl bg-brand-soft text-brand-dark">
                  <item.icon className="size-5" />
                </span>
                <h3 className="mt-3 text-base font-semibold">{item.title}</h3>
                <p className="mt-1.5 text-[15px] leading-relaxed text-muted">{item.text}</p>
              </article>
            ))}
          </div>
        </section>

        {/* ------------------------------------------------------------------ */}
        {/* Entreprises                                                        */}
        {/* ------------------------------------------------------------------ */}
        <section id="entreprises" className="scroll-mt-20 border-y border-line bg-surface">
          <div className="mx-auto grid w-full max-w-7xl gap-10 px-4 py-14 sm:px-6 lg:grid-cols-[1fr_0.9fr] lg:items-center lg:py-20">
            <div>
              <SectionHead
                title={t.companies.title}
                intro={t.companies.text}
              />
              <ul className="mt-6 grid gap-2 text-sm text-muted sm:grid-cols-2">
                {entreprisePoints(t).map((point) => (
                  <li key={point} className="flex items-center gap-2">
                    <IconCheck className="size-4 shrink-0 text-brand-light" />
                    {point}
                  </li>
                ))}
              </ul>
              <Link
                href="/#contact"
                className="mt-6 inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-3 text-sm font-semibold transition hover:bg-brand-dark"
              >
                {t.companies.cta}
                <IconArrowRight className="size-4" />
              </Link>
            </div>
            <div className="overflow-hidden rounded-3xl border border-line">
              <Photo
                name="magasinier-cartons"
                rounded="rounded-none"
                sizes="(min-width: 1024px) 42vw, 100vw"
                className="aspect-4/3 w-full"
              />
            </div>
          </div>
        </section>

        {/* ------------------------------------------------------------------ */}
        {/* Partenaires + présence dans les 54 pays                                      */}
        {/* ------------------------------------------------------------------ */}
        <PartnersBand
          partners={
            partnerResult.status === "fulfilled" ? partnerResult.value : []
          }
          locale={locale}
          labels={t.partners}
        />

        {/* ------------------------------------------------------------------ */}
        {/* Devis                                                              */}
        {/* ------------------------------------------------------------------ */}
        <section id="devis" className="scroll-mt-20 bg-background">
          <div className="mx-auto grid w-full max-w-7xl gap-10 px-4 py-14 sm:px-6 lg:grid-cols-[0.85fr_1.15fr] lg:items-start lg:py-20">
            <div>
              <SectionHead
                title={t.quote.title}
                intro={t.quote.intro}
              />
              <ul className="mt-6 space-y-3 text-sm text-muted">
                {t.quote.highlights.map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <IconCheck className="mt-0.5 size-4 shrink-0 text-brand-light" />
                    {item}
                  </li>
                ))}
              </ul>
              <div className="mt-6 rounded-2xl border border-line bg-surface p-4 text-xs text-muted">
                {t.quote.quick}
                <div className="mt-2 flex flex-wrap gap-2">
                  <a
                    href={telHref(site.phone)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 font-medium hover:border-brand"
                  >
                    <IconPhone className="size-3.5" /> {site.phone}
                  </a>
                  {site.whatsapp && (
                    <a
                      href={whatsappHref(
                        site.whatsapp,
                        t.quote.whatsappMessage,
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 font-medium hover:border-brand"
                    >
                      WhatsApp
                    </a>
                  )}
                </div>
              </div>
            </div>

            <QuoteForm whatsapp={site.whatsapp} t={t.quote} />
          </div>
        </section>

        {/* ------------------------------------------------------------------ */}
        {/* Contact                                                            */}
        {/* ------------------------------------------------------------------ */}
        <section id="contact" className="scroll-mt-20 border-t border-line bg-surface">
          <div className="mx-auto w-full max-w-7xl px-4 py-14 sm:px-6 lg:py-20">
            <SectionHead
              title={t.contact.title}
              intro={t.contact.intro}
            />

            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <article className="rounded-2xl border border-line bg-background p-5">
                <p className="text-sm font-semibold text-brand">
                  {t.contact.headquarters}
                </p>
                <h3 className="mt-1 text-base font-semibold">
                  {site.city}, {site.country}
                </h3>
                <ul className="mt-2 space-y-1.5 text-[15px] text-muted">
                  <li>{site.address}</li>
                  <li>{site.contacts[0]?.hours || site.hours}</li>
                  <li>
                    <a href={telHref(site.phone)} className="hover:text-brand-dark">
                      {site.phone}
                    </a>
                  </li>
                  <li>
                    <a href={`mailto:${site.email}`} className="break-all hover:text-brand-dark">
                      {site.email}
                    </a>
                  </li>
                </ul>
                <div className="mt-3 flex flex-wrap gap-2 text-sm font-medium">
                  {site.whatsapp && (
                    <a
                      href={whatsappHref(site.whatsapp)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-10 items-center rounded-lg border border-line px-3 hover:border-brand"
                    >
                      WhatsApp
                    </a>
                  )}
                  <a
                    href={telHref(site.phone)}
                    className="inline-flex min-h-10 items-center rounded-lg border border-line px-3 hover:border-brand"
                  >
                    {t.contact.call}
                  </a>
                </div>
              </article>

              {/* Chaque bureau saisi dans les Réglages a sa carte et son
                  numéro : il n'y a pas de nombre maximal de bureaux. */}
              {site.contacts.slice(1).map((entry, index) => (
                <article
                  key={`${entry.label}-${index}`}
                  className="rounded-2xl border border-line bg-background p-5"
                >
                  <p className="text-sm font-semibold text-brand">
                    {t.contact.branch}
                  </p>
                  <h3 className="mt-1 text-base font-semibold">
                    {entry.label}
                    {entry.location ? `, ${entry.location}` : ""}
                  </h3>
                  <ul className="mt-2 space-y-1.5 text-[15px] text-muted">
                    <li>{entry.hours || site.hours}</li>
                    <li>
                      <a
                        href={telHref(entry.phone)}
                        className="hover:text-brand-dark"
                      >
                        {PHONE_DISPLAY(entry.phone)}
                      </a>
                    </li>
                    {entry.whatsapp && entry.whatsapp !== entry.phone && (
                      <li>WhatsApp : {PHONE_DISPLAY(entry.whatsapp)}</li>
                    )}
                  </ul>
                  <div className="mt-3 flex flex-wrap gap-2 text-sm font-medium">
                    <a
                      href={whatsappHref(
                        entry.whatsapp || entry.phone,
                        `Bonjour, je vous contacte au sujet d'un envoi (bureau ${entry.label}).`,
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-10 items-center rounded-lg border border-line px-3 hover:border-brand"
                    >
                      WhatsApp
                    </a>
                    <a
                      href={telHref(entry.phone)}
                      className="inline-flex min-h-10 items-center rounded-lg border border-line px-3 hover:border-brand"
                    >
                      {t.contact.call}
                    </a>
                  </div>
                </article>
              ))}

              {offices.map((office) => (
                <ContactCard
                  key={office.id}
                  office={office}
                  hours={site.hours}
                  write={t.contact.writeUs}
                />
              ))}
            </div>

            {offices.length === 0 && (
              <p className="mt-4 text-xs text-muted">
                {t.contact.agenciesPending}
              </p>
            )}

            <div className="mt-8 grid gap-4 rounded-2xl border border-line bg-background p-5 sm:grid-cols-3">
              {[
                { icon: IconPhone, ...t.contact.phoneCard },
                { icon: IconMail, ...t.contact.emailCard },
                { icon: IconWarehouse, ...t.contact.agenciesCard },
              ].map((item) => (
                <div key={item.title} className="flex gap-3">
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand-dark">
                    <item.icon className="size-4" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold">{item.title}</p>
                    <p className="text-xs text-muted">{item.text}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ------------------------------------------------------------------ */}
        {/* FAQ                                                                */}
        {/* ------------------------------------------------------------------ */}
        <section className="mx-auto w-full max-w-4xl px-4 py-14 sm:px-6 lg:py-20">
          <SectionHead
            align="center"
            title={t.faq.title}
            intro={t.faq.intro}
          />
          <div className="mt-8">
            {faq.length > 0 ? (
              <FaqList entries={faq} />
            ) : (
              <p className="rounded-2xl border border-line bg-surface p-5 text-sm text-muted">
                {t.faq.unavailable}
              </p>
            )}
          </div>
          <p className="mt-4 text-center text-xs text-muted">
            {t.faq.moreQuestion}{" "}
            <Link href="/aide" className="font-medium text-brand underline-offset-4 hover:underline">
              {t.faq.seeAllHelp}
            </Link>
          </p>
        </section>

        {/* ------------------------------------------------------------------ */}
        {/* À propos                                                           */}
        {/* ------------------------------------------------------------------ */}
        <section id="apropos" className="scroll-mt-20 border-y border-line bg-surface">
          <div className="mx-auto grid w-full max-w-7xl gap-10 px-4 py-14 sm:px-6 lg:grid-cols-[1fr_1fr] lg:items-center lg:py-20">
            <div className="overflow-hidden rounded-3xl border border-line">
              <Photo
                name="reunion-travail"
                rounded="rounded-none"
                sizes="(min-width: 1024px) 48vw, 100vw"
                className="aspect-4/3 w-full"
              />
            </div>
            <div>
              <div className="mb-6 flex items-center gap-3">
                <Logo size="md" />
                <div>
                  <p className="text-sm font-semibold">NATAPHIL GLOBAL LOGISTICS</p>
                  <p className="text-[13px] text-muted">
                    {t.about.intlLogistics}
                  </p>
                </div>
              </div>
              <SectionHead
                title={t.about.title}
                intro={t.about.intro}
              />
              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-line bg-background p-4">
                  <p className="text-sm font-semibold text-brand">
                    {t.about.ourJob}
                  </p>
                  <p className="mt-1 text-xs text-muted">
                    {t.about.ourJobText}
                  </p>
                </div>
                <div className="rounded-xl border border-line bg-background p-4">
                  <p className="text-sm font-semibold text-brand">
                    {t.about.ourHubs}
                  </p>
                  <p className="mt-1 text-xs text-muted">
                    {site.contacts
                      .map((entry) => entry.label)
                      .filter(Boolean)
                      .join(", ")}
                  </p>
                </div>
              </div>
              <div className="mt-5 flex flex-wrap gap-2.5">
                <Link
                  href="/destinations"
                  className="inline-flex items-center gap-2 rounded-xl border border-line px-4 py-2.5 text-sm font-semibold hover:border-brand"
                >
                  {t.about.seeNetwork}
                </Link>
                <Link
                  href="/client"
                  className="inline-flex items-center gap-2 rounded-xl bg-brand-soft px-4 py-2.5 text-sm font-semibold text-brand-dark hover:bg-brand/15"
                >
                  {t.about.clientArea}
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* ------------------------------------------------------------------ */}
        {/* Appel à l'action                                                   */}
        {/* ------------------------------------------------------------------ */}
        <section className="px-4 py-14 sm:px-6">
          <div className="relative isolate mx-auto w-full max-w-7xl overflow-hidden rounded-3xl bg-gradient-to-br from-[#0f2e21] via-[#123a29] to-[#0e1113] px-6 py-10 text-white sm:px-10 sm:py-12">
            <div className="absolute inset-0 -z-10">
              <Image
                src={PHOTOS["livraison-moto"].src}
                alt=""
                aria-hidden
                fill
                sizes="100vw"
                className="object-cover object-center"
              />
              <div className="absolute inset-0 bg-gradient-to-r from-[#0b2419] via-[#0b2419]/90 to-[#0b2419]/50" />
            </div>
            <div className="flex flex-col items-start justify-between gap-6 lg:flex-row lg:items-center">
              <div className="max-w-xl">
                <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">
                  {t.cta.title}
                </h2>
                <p className="mt-2 text-sm text-white/80">
                  {t.cta.text}
                </p>
              </div>
              <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
                <Link
                  href="/#devis"
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-accent px-5 py-3 text-sm font-semibold text-[#08130c] transition hover:brightness-105"
                >
                  {t.cta.quote}
                  <IconArrowRight className="size-4" />
                </Link>
                <a
                  href={telHref(site.phone)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/30 px-5 py-3 text-sm font-semibold text-white transition hover:bg-surface/10"
                >
                  <IconPhone className="size-4" />
                  {site.phone}
                </a>
              </div>
            </div>
          </div>
        </section>
      </main>

      <AssistantDock locale={locale} />
      <FloatingWhatsapp site={site} locale={locale} />
      <SiteFooter site={site} offices={offices} />

      <script
        type="application/ld+json"
        // Données structurées : entreprise de déménagement/logistique,
        // adresse et pays desservis. Pas de note ni d'avis inventés.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />
    </>
  );
}
