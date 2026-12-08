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
  MODE_LABELS,
  type DestinationMode,
} from "@/lib/destinations";
import {
  getPublicDestinations,
  getPublicOffices,
  getSiteSettings,
} from "@/lib/api";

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
const TRANSIT: Record<string, string> = {
  CN: "12 à 20 jours",
  TR: "8 à 14 jours",
  AE: "7 à 12 jours",
  NG: "6 à 16 jours",
  CM: "5 à 12 jours",
  CI: "7 à 14 jours",
  SN: "7 à 14 jours",
  TG: "7 à 14 jours",
  BJ: "7 à 14 jours",
  ML: "8 à 16 jours",
  BF: "8 à 16 jours",
  CD: "3 à 7 jours",
  CG: "24 à 72 h",
  FR: "8 à 15 jours",
  BE: "8 à 15 jours",
  GA: "4 à 9 jours",
};

/** Courant transporté sur un couloir (repère de lecture, pas un catalogue). */
const HIGHLIGHTS: Record<string, string[]> = {
  CN: ["textile", "électronique", "pièces détachées"],
  TR: ["cosmétiques", "textile", "mobilier"],
  AE: ["électronique", "parfums", "pièces auto"],
  NG: ["textile", "vivres", "négoce"],
};

/** « A », « A et B », « A, B et C » — jamais de liste à rallonge. */
function labelList(items: string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} et ${items[items.length - 1]}`;
}

const MODES: { mode: DestinationMode; label: string; body: string }[] = [
  {
    mode: "AIR",
    label: "Fret aérien",
    body: "Le plus rapide pour les colis urgents et les marchandises de valeur. Départ groupé chaque semaine.",
  },
  {
    mode: "ROUTE",
    label: "Transport routier",
    body: "Pour les volumes vers l’Afrique centrale et de l’Ouest, au meilleur coût au kilo.",
  },
  {
    mode: "MER",
    label: "Fret maritime",
    body: "Sur devis, pour les conteneurs complets (FCL) et les gros volumes non urgents.",
  },
  {
    mode: "LOCAL",
    label: "Livraison locale",
    body: "Brazzaville et Pointe-Noire : enlèvement, préparation et livraison à domicile ou en agence.",
  },
];

export default async function DestinationsPage() {
  // Numéro publié depuis Réglages, comme sur l'accueil et le pied de page.
  const site = await getSiteSettings();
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

  try {
    const [countries, offices] = await Promise.all([
      getPublicDestinations(),
      getPublicOffices(),
    ]);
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
                {served.length > 1
                  ? `${served.length} pays desservis · réseau administrable`
                  : `${served.length} pays desservi · réseau administrable`}
              </span>
              <h1 className="mt-4 text-[2rem] font-semibold leading-[1.1] tracking-tight sm:text-5xl lg:text-[3.2rem]">
                Là où nous
                <br />
                <span className="bg-gradient-to-r from-brand to-emerald-500 bg-clip-text text-transparent">
                  livrons vraiment.
                </span>
              </h1>
              <p className="mt-4 max-w-xl text-sm leading-relaxed text-muted sm:text-base">
                {served.length > 0 ? (
                  <>
                    Nos dépôts de Brazzaville et Pointe-Noire desservent{" "}
                    {labelList(served.map((country) => country.name))}, dans les
                    deux sens. Un seul numéro de suivi, de l’enlèvement à la
                    remise.
                  </>
                ) : (
                  <>
                    Le réseau est en cours de mise à jour. Appelez-nous pour
                    vérifier la disponibilité d’un couloir avant d’expédier.
                  </>
                )}
              </p>

              <div className="mt-7 flex flex-col gap-2.5 sm:flex-row">
                <Link
                  href="/suivi"
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-brand px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-dark"
                >
                  <IconSearch className="size-4" />
                  Suivre un colis
                </Link>
                <a
                  href={phoneHref}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-line bg-surface px-5 py-3 text-sm font-semibold transition hover:border-brand"
                >
                  <IconPhone className="size-4" />
                  Demander un devis
                </a>
              </div>

              <ul className="mt-7 flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted">
                {[
                  "Suivi en ligne à chaque étape",
                  "Reçu de dépôt envoyé par e-mail",
                  "Groupage au kilo ou au conteneur",
                ].map((item) => (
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
                  Du pays d’achat au dépôt de Brazzaville — un seul numéro de
                  suivi.
                </div>
              </Photo>
            </div>
          </div>
        </section>

        {/* Modes de transport */}
        <section className="mx-auto w-full max-w-7xl px-4 py-14 sm:px-6 lg:py-16">
          <div className="max-w-2xl">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand">
              Comment nous expédions
            </p>
            <h2 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
              Quatre façons d’acheminer un colis
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              Le mode est choisi avec vous au dépôt selon le poids, la valeur et
              le délai souhaité. Le délai annoncé au guichet reste indicatif.
            </p>
          </div>

          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {MODES.map((item) => (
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
                Du dépôt au destinataire
              </p>
              <h2 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
                Une chaîne maîtrisée, du pays d’achat à la remise
              </h2>
              <ol className="mt-5 space-y-3 text-sm">
                {[
                  {
                    title: "Enlèvement chez le fournisseur",
                    body: "Nous récupérons la marchandise dans le pays d’achat couvert par notre réseau, puis la regroupons chez notre correspondant.",
                  },
                  {
                    title: "Consolidation et emballage",
                    body: "Contrôle des quantités, pesée, emballage renforcé et étiquetage au nom du destinataire.",
                  },
                  {
                    title: "Transport international",
                    body: "Fret aérien ou routier jusqu’au hub de Brazzaville / Pointe-Noire, avec suivi à chaque étape.",
                  },
                  {
                    title: "Dédouanement et remise",
                    body: "Formalités, livraison à domicile ou retrait en agence, reçu signé et archivé.",
                  },
                ].map((step, index) => (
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

        {/* Pays desservis */}
        <section className="mx-auto w-full max-w-7xl px-4 py-14 sm:px-6 lg:py-16">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand">
                Nos destinations
              </p>
              <h2 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
                Les pays où nous expédions
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                Les villes listées sont celles servies régulièrement. Une autre
                destination ? Écrivez-nous : nous étudions chaque demande.
              </p>
            </div>
            <a
              href={phoneHref}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand hover:text-brand-dark"
            >
              Demander une destination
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
                        {destination.agency ? "Agence sur place" : "Via partenaire"}
                        {destination.warehouse ? " · entrepôt" : ""}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-full bg-brand/10 px-2 py-0.5 text-[10px] font-semibold text-brand-dark">
                    Ouvert
                  </span>
                </div>

                <p className="mt-3 text-xs text-muted">
                  {destination.cities.join(" · ") || "Ville desservie"}
                </p>

                <dl className="mt-3 flex items-center justify-between gap-2 border-t border-line pt-3 text-[11px]">
                  <div>
                    <dt className="text-muted">Délai indicatif</dt>
                    <dd className="font-medium">
                      {TRANSIT[destination.code] ?? "sur devis"}
                    </dd>
                  </div>
                  <div className="text-right">
                    <dt className="text-muted">Courant sur ce couloir</dt>
                    <dd className="font-medium">
                      {(HIGHLIGHTS[destination.code] ?? ["marchandise diverse"])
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
              ? "Cette liste est celle de notre réseau d'agences : elle est mise à jour depuis le tableau de bord, sans redéploiement. Un pays absent n'est pas fermé — il n'a pas encore de bureau sur place."
              : "Liste de référence : le réseau d'agences n'a pas pu être interrogé. Les itinéraires restent à confirmer au moment du devis."}
          </p>

          <p className="mt-8 rounded-xl border border-brand/20 bg-brand/5 p-4 text-xs leading-relaxed text-brand-dark">
            <strong>Bon à savoir :</strong> les délais indiqués sont des
            moyennes observées hors formalités douanières exceptionnelles. Le
            tarif dépend du poids, du volume et du mode choisi ; il est confirmé
            au dépôt et inscrit sur le reçu.
          </p>
        </section>

        {/* Appel à l'action */}
        <section className="px-4 pb-16 sm:px-6">
          <div className="mx-auto w-full max-w-7xl overflow-hidden rounded-3xl bg-gradient-to-br from-brand-dark via-brand to-emerald-700 px-6 py-10 text-white sm:px-10 sm:py-12">
            <div className="flex flex-col items-start justify-between gap-6 lg:flex-row lg:items-center">
              <div className="max-w-xl">
                <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">
                  Une marchandise à faire venir ?
                </h2>
                <p className="mt-2 text-sm text-white/80">
                  Décrivez-nous le pays d’achat, la quantité et le délai
                  souhaité : nous revenons avec un prix et un mode de transport.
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
                  Espace client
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
