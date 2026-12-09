import Image from "next/image";
import Link from "next/link";
import { SiteFooter, SiteHeader, FloatingWhatsapp } from "@/components/site-chrome";
import { AssistantDock } from "@/components/assistant-panel";
import { PHOTOS, Photo, type PhotoName } from "@/components/photo";
import { Logo } from "@/components/logo";
import { QuoteForm } from "@/components/quote-form";
import { ServiceQuoteLink } from "@/components/service-quote-link";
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
  getPublicDestinations,
  getPublicFaq,
  getPublicLatest,
  getPublicOffices,
  getSiteSettings,
  STATUS_FLOW,
  type PublicDestination,
  type QuoteMode,
  type PublicFaqEntry,
  type PublicOffice,
  type SiteSettings,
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

/** Titre de section réutilisé partout (filet doré, sur-titre, chapô). */
function SectionHead({
  eyebrow,
  title,
  intro,
  align = "left",
  tone = "light",
}: {
  eyebrow: string;
  title: string;
  intro?: string;
  align?: "left" | "center";
  tone?: "light" | "dark";
}) {
  return (
    <div className={align === "center" ? "mx-auto max-w-2xl text-center" : "max-w-2xl sm:max-w-3xl"}>
      <p
        className={`flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] ${
          align === "center" ? "justify-center" : ""
        } ${tone === "dark" ? "text-accent" : "text-brand"}`}
      >
        <span className="h-px w-6 bg-accent" aria-hidden />
        {eyebrow}
      </p>
      <h2
        className={`mt-3 text-2xl font-semibold tracking-tight sm:text-3xl ${
          tone === "dark" ? "text-white" : "text-foreground"
        }`}
      >
        {title}
      </h2>
      {intro && (
        <p
          className={`mt-3 text-sm leading-relaxed sm:text-[15px] ${
            tone === "dark" ? "text-white/75" : "text-muted"
          }`}
        >
          {intro}
        </p>
      )}
    </div>
  );
}

type Service = {
  id: string;
  title: string;
  text: string;
  points: string[];
  action: { label: string; href: string };
  photo: PhotoName;
};

/**
 * Les sept métiers, dans un ordre fixe.
 *
 * Seuls les textes viennent du dictionnaire : l'ordre, les ancres et les
 * photos sont décidés ici, pour qu'une traduction ne puisse pas réordonner la
 * page ni casser un lien interne.
 */
function services(t: Dictionary): Service[] {
  const s = t.services.items;
  return [
    { id: "livraison-locale", ...s.local, action: { label: t.services.discover, href: "/#livraison" }, photo: "camion-livraison" },
    { id: "importation", ...s.import, action: { label: t.services.importGoods, href: "/#devis" }, photo: "port-conteneurs" },
    { id: "exportation", ...s.export, action: { label: t.services.requestShipment, href: "/#devis" }, photo: "fret-aerien" },
    { id: "maritime", ...s.maritime, action: { label: t.services.maritimeQuote, href: "/#devis" }, photo: "port-conteneurs" },
    { id: "aerien", ...s.air, action: { label: t.services.airQuote, href: "/#devis" }, photo: "fret-aerien" },
    { id: "stockage", ...s.storage, action: { label: t.services.warehousesLink, href: "/#destinations" }, photo: "entrepot-colis" },
    { id: "assistance-achats", ...s.sourcing, action: { label: t.services.assistance, href: "/#contact" }, photo: "marque-atelier" },
  ];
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
 * Carte schématique des couloirs d'acheminement.
 *
 * Aucun service de cartographie n'est utilisé (pas de clé, pas de tuiles
 * distantes) : le réseau est dessiné en SVG, et seuls les pays réellement
 * desservis apparaissent. Un tracé vers un pays fermé serait un mensonge
 * visuel.
 */
function NetworkMap({
  countries,
  t,
}: {
  countries: PublicDestination[];
  t: Dictionary;
}) {
  const served = countries.filter((country) => country.served);
  if (served.length === 0) return null;

  const hub = { x: 50, y: 62 };

  return (
    <div className="relative overflow-hidden rounded-2xl border border-white/15 bg-white/5 p-4">
      {/* Hauteur bornée : le schéma ne doit pas s'étirer sur toute la largeur
          d'une colonne, sinon un seul couloir occupe un demi-écran. */}
      <svg
        viewBox="0 0 100 80"
        className="mx-auto h-auto w-full max-w-[420px]"
        role="img"
        aria-label={t.destinations.mapLabel}
      >
        <defs>
          <linearGradient id="map-line" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#d9a520" />
            <stop offset="100%" stopColor="#22a06b" />
          </linearGradient>
        </defs>
        {served.map((country, index) => {
          const position = [
            { x: 76, y: 34 },
            { x: 60, y: 22 },
            { x: 28, y: 30 },
            { x: 20, y: 74 },
            { x: 72, y: 52 },
            { x: 44, y: 46 },
          ][index % 6];
          return (
            <g key={country.code}>
              <path
                d={`M ${position.x} ${position.y} Q ${(position.x + hub.x) / 2} ${Math.min(position.y, hub.y) - 14} ${hub.x} ${hub.y}`}
                fill="none"
                stroke="url(#map-line)"
                strokeWidth="0.7"
                strokeDasharray="3 2"
                className="dash-flow"
                opacity="0.85"
              />
              <circle cx={position.x} cy={position.y} r="1.6" fill="#ffffff" />
              {/* Le nom peut être long (« Congo-Kinshasa (RDC) ») : dans un
                  viewBox de 100 unités il dépassait des deux côtés. On borne
                  sa largeur pour qu'il reste dans le cadre. */}
              <text
                x={position.x}
                y={position.y - 3.4}
                fill="#ffffff"
                fontSize="2.6"
                textAnchor="middle"
                opacity="0.9"
              >
                {country.name}
              </text>
            </g>
          );
        })}
        <circle cx={hub.x} cy={hub.y} r="3" fill="#d9a520" />
        <circle cx={hub.x} cy={hub.y} r="6" fill="none" stroke="#d9a520" strokeWidth="0.5" opacity="0.5" />
        <text x={hub.x} y={hub.y + 9} fill="#ffffff" fontSize="2.8" textAnchor="middle" fontWeight="600">
          {t.destinations.mapCongo}
        </text>
      </svg>
      <p className="mt-2 text-[11px] text-white/60">
        {t.destinations.openCorridors}
      </p>
    </div>
  );
}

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
        <span className="rounded-full bg-brand-soft px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-brand-dark">
          {t.destinations.open}
        </span>
      </div>
      <p className="mt-2 text-xs text-muted">
        {cities.map((city) => city.name).join(" · ") ||
          t.destinations.servedCity}
      </p>
      <div className="mt-3 flex flex-wrap gap-1.5 text-[10px] text-brand-dark">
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
    <div className="rounded-2xl border border-line bg-surface p-4 shadow-2xl shadow-black/20 sm:p-5">
      <div className="flex items-center gap-2 text-brand-dark">
        <IconPackage className="size-5" />
        <p className="text-sm font-semibold">{t.track.title}</p>
      </div>
      <p className="mt-1 text-xs leading-relaxed text-muted">{t.track.text}</p>

      <div className="mt-3.5">
        <TrackForm t={t.track} />
      </div>

      {latest && (
        <div className="mt-4 rounded-xl border border-line bg-background p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {/* Le texte du héros est blanc : sans couleur explicite, le
                numéro s'écrivait en blanc sur la carte blanche. */}
            <p className="font-mono text-[11px] font-semibold tracking-wide text-foreground">
              {latest.trackingNumber}
            </p>
            <span className="text-[10px] uppercase tracking-wide text-muted">
              {t.track.lastActivity}
            </span>
          </div>
          {origin && destination && (
            <p className="mt-1 flex items-center gap-1.5 text-[11px] text-muted">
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
          <p className="mt-2 text-[11px] text-muted">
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
          <p className="text-[10px] font-semibold uppercase tracking-wider text-brand">
            {office.code}
          </p>
          <h3 className="mt-1 text-sm font-semibold">
            {office.countryName} · {office.city}
          </h3>
        </div>
        <IconPin className="size-4 shrink-0 text-accent" />
      </div>
      <ul className="mt-2 space-y-1 text-xs text-muted">
        {office.address && <li>{office.address}</li>}
        {office.hours && <li>{office.hours}</li>}
        {!office.hours && hours && <li>{hours}</li>}
      </ul>
      <div className="mt-3 flex flex-wrap gap-2 text-[11px] font-medium">
        {office.phone && (
          <a
            href={telHref(office.phone)}
            className="inline-flex items-center gap-1 rounded-md border border-line px-2 py-1 hover:border-brand"
          >
            <IconPhone className="size-3" /> {office.phone}
          </a>
        )}
        {office.email && (
          <a
            href={`mailto:${office.email}`}
            className="inline-flex items-center gap-1 rounded-md border border-line px-2 py-1 hover:border-brand"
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
  // Coordonnées publiées depuis Réglages : un nouveau numéro apparaît ici sans
  // redéploiement.
  const site: SiteSettings = await getSiteSettings();

  // Langue de la vitrine : le choix du visiteur prime sur le réglage admin.
  const locale = await currentLocale(site.defaultLocale);
  const t = dictionary(locale);

  let destinations: PublicDestination[] = [];
  let offices: PublicOffice[] = [];
  let faq: PublicFaqEntry[] = [];
  let latest: Awaited<ReturnType<typeof getPublicLatest>> = null;

  const [destinationResult, officeResult, faqResult, latestResult] =
    await Promise.allSettled([
      getPublicDestinations(),
      getPublicOffices(),
      getPublicFaq(locale),
      getPublicLatest(),
    ]);

  if (destinationResult.status === "fulfilled") {
    destinations = destinationResult.value.countries;
  }
  if (officeResult.status === "fulfilled") {
    offices = officeResult.value;
  }
  if (faqResult.status === "fulfilled") {
    faq = faqResult.value;
  }
  if (latestResult.status === "fulfilled") {
    latest = latestResult.value;
  }

  const servedCountries = destinations.filter((country) => country.served);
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
        <section className="relative overflow-hidden bg-brand-dark text-white">
          <div className="absolute inset-0">
            <Image
              src={PHOTOS["hero-fret"].src}
              alt=""
              aria-hidden
              fill
              priority
              sizes="100vw"
              className="object-cover object-center opacity-70"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-brand-dark via-brand-dark/90 to-brand-dark/40" />
          </div>

          <div className="relative mx-auto grid w-full max-w-7xl gap-8 px-4 pb-12 pt-10 sm:px-6 sm:gap-10 sm:pb-14 sm:pt-14 lg:grid-cols-[1fr_0.92fr] lg:items-center lg:gap-8 lg:pb-16 lg:pt-16 xl:grid-cols-[1fr_0.9fr] xl:gap-10">
            <div className="rise">
              <p className="inline-flex items-center gap-2 rounded-full border border-accent/40 bg-accent/15 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-accent">
                <span className="size-1.5 rounded-full bg-accent-red" aria-hidden />
                {t.hero.eyebrow}
              </p>
              {/*
               * Titre sur deux lignes pleines : la première nomme le métier,
               * la seconde — en jaune — dit la portée. Le retour à la ligne
               * est forcé (`block`) plutôt que laissé au hasard : sinon le
               * navigateur posait un « de » orphelin en fin de première ligne.
               */}
              <h1 className="mt-4 text-[1.5rem] font-semibold leading-[1.2] tracking-tight sm:text-[1.75rem] lg:text-[1.65rem] xl:text-[2.3rem]">
                <span className="block">{t.hero.titleTop}</span>
                <span className="block text-accent">{t.hero.titleHighlight}</span>
              </h1>
              <p className="mt-4 max-w-xl text-sm leading-relaxed text-white/80 sm:text-[15px]">
                {t.hero.text}
              </p>

              <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
                <Link
                  href="/#devis"
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-accent px-5 py-3 text-sm font-semibold text-brand-dark transition hover:brightness-105"
                >
                  {t.hero.quote}
                  <IconArrowRight className="size-4" />
                </Link>
                <Link
                  href="/suivi"
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/30 bg-white/5 px-5 py-3 text-sm font-semibold text-white backdrop-blur transition hover:bg-white/15"
                >
                  {t.hero.track}
                </Link>
              </div>

              <ul className="mt-7 grid max-w-md grid-cols-1 gap-x-4 gap-y-2.5 text-[12px] text-white/85 sm:grid-cols-2">
                {[
                  { icon: IconTruck, label: t.hero.badges.local },
                  { icon: IconGlobe, label: t.hero.badges.international },
                  { icon: IconWarehouse, label: t.hero.badges.warehouses },
                  { icon: IconPackage, label: t.hero.badges.tracking },
                ].map((item) => (
                  <li key={item.label} className="flex items-center gap-2 whitespace-nowrap">
                    <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-white/10 text-accent">
                      <item.icon className="size-4" />
                    </span>
                    {item.label}
                  </li>
                ))}
              </ul>
            </div>

            <div className="rise-delay-1">
              <TrackingPanel latest={latest} t={t} locale={locale} />
            </div>
          </div>
        </section>

        {/* ------------------------------------------------------------------ */}
        {/* Services                                                           */}
        {/* ------------------------------------------------------------------ */}
        <section id="services" className="mx-auto w-full max-w-7xl scroll-mt-20 px-4 py-14 sm:px-6 lg:py-20">
          <SectionHead
            eyebrow={t.services.eyebrow}
            title={t.services.title}
            intro={t.services.intro}
          />

          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {services(t).map((service) => (
              <article
                key={service.id}
                className="group flex flex-col overflow-hidden rounded-2xl border border-line bg-surface transition hover:-translate-y-0.5 hover:border-brand/30 hover:shadow-lg"
              >
                <Photo
                  name={service.photo}
                  rounded="rounded-none"
                  sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
                  className="h-36 w-full"
                />
                <div className="flex flex-1 flex-col p-5">
                  <h3 className="text-base font-semibold">{service.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted">
                    {service.text}
                  </p>
                  <ul className="mt-3 grid grid-cols-1 gap-1 text-[12px] text-muted sm:grid-cols-2">
                    {service.points.map((point) => (
                      <li key={point} className="flex items-start gap-1.5">
                        <IconCheck className="mt-0.5 size-3.5 shrink-0 text-brand-light" />
                        {point}
                      </li>
                    ))}
                  </ul>
                  <Link
                    href={service.action.href}
                    className="mt-4 inline-flex items-center gap-1.5 text-[13px] font-semibold text-brand hover:text-brand-dark"
                  >
                    {service.action.label}
                    <IconArrowRight className="size-3.5 transition group-hover:translate-x-0.5" />
                  </Link>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* ------------------------------------------------------------------ */}
        {/* Services expliqués un par un                                       */}
        {/* ------------------------------------------------------------------ */}
        {/*
         * « Sept métiers » dit *quoi* ; cette section dit *comment*.
         *
         * Chaque fiche répond aux trois questions qu'un client pose au
         * téléphone : qu'est-ce qui est couvert, en combien de temps, et que
         * dois-je fournir ? Le bouton ouvre le devis pré-rempli plutôt qu'un
         * formulaire vide, pour éviter l'aller-retour « quel mode ? ».
         */}
        <section
          id="services-detail"
          className="scroll-mt-20 border-y border-line bg-surface"
        >
          <div className="mx-auto w-full max-w-7xl px-4 py-14 sm:px-6 lg:py-20">
            <SectionHead
              eyebrow={t.serviceGuide.eyebrow}
              title={t.serviceGuide.title}
              intro={t.serviceGuide.intro}
            />

            <div className="mt-8 grid gap-4 lg:grid-cols-2">
              {SERVICE_GUIDE.map((entry) => {
                const item = t.serviceGuide.items[entry.id];
                const Icon = entry.icon;
                return (
                  <article
                    key={entry.id}
                    id={`service-${entry.anchor}`}
                    className="flex h-full scroll-mt-24 flex-col rounded-2xl border border-line bg-background p-5 sm:p-6"
                  >
                    <div className="flex items-start gap-3">
                      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-dark">
                        <Icon className="size-5" />
                      </span>
                      <div className="min-w-0">
                        <h3 className="text-base font-semibold leading-snug">
                          {item.title}
                        </h3>
                        <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
                          {item.text}
                        </p>
                      </div>
                    </div>

                    <div className="mt-4 grid gap-4 sm:grid-cols-2">
                      <div>
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-brand">
                          {t.serviceGuide.coversLabel}
                        </p>
                        <ul className="mt-2 space-y-1.5 text-[12px] text-muted">
                          {item.covers.map((line) => (
                            <li key={line} className="flex items-start gap-1.5">
                              <IconCheck className="mt-0.5 size-3.5 shrink-0 text-brand-light" />
                              {line}
                            </li>
                          ))}
                        </ul>
                      </div>

                      <div className="flex flex-col gap-3">
                        <div className="rounded-xl border border-line bg-surface p-3">
                          <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted">
                            <IconClock className="size-3.5" />
                            {t.serviceGuide.delaysLabel}
                          </p>
                          <p className="mt-1 text-[12px] leading-relaxed text-foreground/80">
                            {item.delays}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                            {t.serviceGuide.needsLabel}
                          </p>
                          <ul className="mt-1.5 space-y-1 text-[12px] text-muted">
                            {item.needs.map((line) => (
                              <li key={line} className="flex items-start gap-1.5">
                                <span
                                  className="mt-1.5 size-1 shrink-0 rounded-full bg-brand"
                                  aria-hidden
                                />
                                {line}
                              </li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    </div>

                    {/* Le bouton tombe en bas de carte : sur une grille à
                        deux colonnes, des cartes de hauteurs différentes
                        laissaient les appels à l'action flotter au milieu. */}
                    <div className="mt-auto pt-4">
                      <ServiceQuoteLink
                        mode={entry.presetMode}
                        description={t.serviceGuide.presets[entry.id]}
                        label={t.serviceGuide.startLabel}
                      />
                    </div>
                  </article>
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
                eyebrow={t.importExport.eyebrow}
                title={t.importExport.title}
                intro={t.importExport.intro}
              />
              <div className="mt-6 grid gap-3 sm:grid-cols-2">
                <div className="rounded-2xl border border-line bg-background p-4">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-brand">
                    {t.importExport.toCongo}
                  </p>
                  <p className="mt-1.5 text-sm text-muted">
                    {t.importExport.toCongoText}
                  </p>
                </div>
                <div className="rounded-2xl border border-line bg-background p-4">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-brand">
                    {t.importExport.fromCongo}
                  </p>
                  <p className="mt-1.5 text-sm text-muted">
                    {t.importExport.fromCongoText}
                  </p>
                </div>
              </div>
              <Link
                href="/#devis"
                className="mt-5 inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-dark"
              >
                {t.importExport.cta}
                <IconArrowRight className="size-4" />
              </Link>
            </div>

            <div className="overflow-hidden rounded-3xl border border-line">
              <Photo
                name="port-conteneurs"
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
                name="camion-livraison"
                rounded="rounded-none"
                sizes="(min-width: 1024px) 48vw, 100vw"
                className="aspect-16/10 w-full"
              />
            </div>
            <div>
              <SectionHead
                eyebrow={t.delivery.eyebrow}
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
                  className="inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-brand-dark hover:brightness-105"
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
              eyebrow={t.steps.eyebrow}
              title={t.steps.title}
              intro={t.steps.intro}
            />
            <ol className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {steps(t).map((step, index) => (
                <li
                  key={step.title}
                  className="relative rounded-2xl border border-line bg-background p-5"
                >
                  <span className="grid size-9 place-items-center rounded-xl bg-brand text-sm font-semibold text-white">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <h3 className="mt-3 text-sm font-semibold">{step.title}</h3>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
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
          <div className="mx-auto grid w-full max-w-7xl gap-10 px-4 py-14 sm:px-6 lg:grid-cols-[0.9fr_1.1fr] lg:items-start lg:py-20">
            <div>
              <SectionHead
                tone="dark"
                eyebrow={t.destinations.eyebrow}
                title={t.destinations.title}
                intro={t.destinations.intro}
              />
              <div className="mt-6">
                <NetworkMap countries={servedCountries} t={t} />
              </div>
              <div className="mt-6 flex flex-wrap gap-2.5">
                <Link
                  href="/destinations"
                  className="inline-flex items-center gap-2 rounded-xl bg-accent px-5 py-3 text-sm font-semibold text-brand-dark hover:brightness-105"
                >
                  {t.destinations.seeAll}
                  <IconArrowRight className="size-4" />
                </Link>
                <Link
                  href="/#devis"
                  className="inline-flex items-center gap-2 rounded-xl border border-white/25 px-5 py-3 text-sm font-semibold text-white hover:bg-white/10"
                >
                  {t.destinations.checkRoute}
                </Link>
              </div>
            </div>

            <div>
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
                  <article className="flex flex-col justify-between rounded-2xl border border-dashed border-white/25 bg-white/5 p-4 text-white">
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-accent">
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
                <div className="rounded-2xl border border-white/15 bg-white/5 p-6 text-sm text-white/80">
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
                <p className="mt-4 text-[11px] text-white/60">
                  {t.destinations.linkedCountries}{" "}
                  {originCountries.map((country) => country.name).join(" · ")}
                </p>
              )}
            </div>
          </div>
        </section>

        {/* ------------------------------------------------------------------ */}
        {/* Engagements                                                        */}
        {/* ------------------------------------------------------------------ */}
        <section className="mx-auto w-full max-w-7xl px-4 py-14 sm:px-6 lg:py-20">
          <SectionHead
            eyebrow={t.commitments.eyebrow}
            title={t.commitments.title}
            intro={t.commitments.intro}
          />
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {engagements(t).map((item) => (
              <article key={item.title} className="rounded-2xl border border-line bg-surface p-5">
                <span className="grid size-10 place-items-center rounded-xl bg-brand-soft text-brand-dark">
                  <item.icon className="size-5" />
                </span>
                <h3 className="mt-3 text-sm font-semibold">{item.title}</h3>
                <p className="mt-1.5 text-[13px] leading-relaxed text-muted">{item.text}</p>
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
                eyebrow={t.companies.eyebrow}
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
                className="mt-6 inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-dark"
              >
                {t.companies.cta}
                <IconArrowRight className="size-4" />
              </Link>
            </div>
            <div className="overflow-hidden rounded-3xl border border-line">
              <Photo
                name="entrepot-colis"
                rounded="rounded-none"
                sizes="(min-width: 1024px) 42vw, 100vw"
                className="aspect-4/3 w-full"
              />
            </div>
          </div>
        </section>

        {/* ------------------------------------------------------------------ */}
        {/* Devis                                                              */}
        {/* ------------------------------------------------------------------ */}
        <section id="devis" className="scroll-mt-20 bg-background">
          <div className="mx-auto grid w-full max-w-7xl gap-10 px-4 py-14 sm:px-6 lg:grid-cols-[0.85fr_1.15fr] lg:items-start lg:py-20">
            <div>
              <SectionHead
                eyebrow={t.quote.eyebrow}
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
              eyebrow={t.contact.eyebrow}
              title={t.contact.title}
              intro={t.contact.intro}
            />

            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <article className="rounded-2xl border border-line bg-background p-5">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-brand">
                  {t.contact.headquarters}
                </p>
                <h3 className="mt-1 text-sm font-semibold">
                  {site.city}, {site.country}
                </h3>
                <ul className="mt-2 space-y-1 text-xs text-muted">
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
                <div className="mt-3 flex flex-wrap gap-2 text-[11px] font-medium">
                  {site.whatsapp && (
                    <a
                      href={whatsappHref(site.whatsapp)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-md border border-line px-2 py-1 hover:border-brand"
                    >
                      WhatsApp
                    </a>
                  )}
                  <a
                    href={telHref(site.phone)}
                    className="rounded-md border border-line px-2 py-1 hover:border-brand"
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
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-brand">
                    {t.contact.branch}
                  </p>
                  <h3 className="mt-1 text-sm font-semibold">
                    {entry.label}
                    {entry.location ? `, ${entry.location}` : ""}
                  </h3>
                  <ul className="mt-2 space-y-1 text-xs text-muted">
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
                  <div className="mt-3 flex flex-wrap gap-2 text-[11px] font-medium">
                    <a
                      href={whatsappHref(
                        entry.whatsapp || entry.phone,
                        `Bonjour, je vous contacte au sujet d'un envoi (bureau ${entry.label}).`,
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-md border border-line px-2 py-1 hover:border-brand"
                    >
                      WhatsApp
                    </a>
                    <a
                      href={telHref(entry.phone)}
                      className="rounded-md border border-line px-2 py-1 hover:border-brand"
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
            eyebrow={t.faq.eyebrow}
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
                name="marque-atelier"
                rounded="rounded-none"
                sizes="(min-width: 1024px) 48vw, 100vw"
                className="aspect-4/3 w-full"
              />
            </div>
            <div>
              <div className="flex items-center gap-3">
                <Logo size="md" />
                <div>
                  <p className="text-sm font-semibold">NATAPHIL GLOBAL LOGISTICS</p>
                  <p className="text-[10px] uppercase tracking-[0.14em] text-muted">
                    {t.about.intlLogistics}
                  </p>
                </div>
              </div>
              <SectionHead
                eyebrow={t.about.eyebrow}
                title={t.about.title}
                intro={t.about.intro}
              />
              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-line bg-background p-4">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-brand">
                    {t.about.ourJob}
                  </p>
                  <p className="mt-1 text-xs text-muted">
                    {t.about.ourJobText}
                  </p>
                </div>
                <div className="rounded-xl border border-line bg-background p-4">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-brand">
                    {t.about.ourHubs}
                  </p>
                  <p className="mt-1 text-xs text-muted">
                    {site.contacts
                      .map((entry) => entry.label)
                      .filter(Boolean)
                      .join(" • ")}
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
          <div className="relative isolate mx-auto w-full max-w-7xl overflow-hidden rounded-3xl bg-brand-dark px-6 py-10 text-white sm:px-10 sm:py-12">
            <div className="absolute inset-0 -z-10">
              <Image
                src={PHOTOS["camion-livraison"].src}
                alt=""
                aria-hidden
                fill
                sizes="100vw"
                className="object-cover object-center"
              />
              <div className="absolute inset-0 bg-gradient-to-r from-brand-dark/95 via-brand-dark/85 to-brand-dark/50" />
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
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-accent px-5 py-3 text-sm font-semibold text-brand-dark transition hover:brightness-105"
                >
                  {t.cta.quote}
                  <IconArrowRight className="size-4" />
                </Link>
                <a
                  href={telHref(site.phone)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/30 px-5 py-3 text-sm font-semibold text-white transition hover:bg-white/10"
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
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
    </>
  );
}
