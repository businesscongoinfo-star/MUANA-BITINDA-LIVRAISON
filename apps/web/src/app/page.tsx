import Image from "next/image";
import Link from "next/link";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { PHOTOS, Photo } from "@/components/photo";
import { DESTINATIONS, destinationFlag } from "@/lib/destinations";
import { Logo } from "@/components/logo";
import { StatusBadge } from "@/components/status-badge";
import {
  IconArrowRight,
  IconChart,
  IconCheck,
  IconGrid,
  IconClock,
  IconPackage,
  IconPhone,
  IconPin,
  IconReceipt,
  IconSearch,
  IconShield,
  IconTruck,
  IconUsers,
  IconWarehouse,
} from "@/components/icons";
import {
  getPublicAgencies,
  getPublicLatest,
  getPublicStats,
  getSiteSettings,
  STATUS_FLOW,
  type PublicTracking,
} from "@/lib/api";

export const instant = false;

/** Libellés courts des statuts, pour les étapes de l'aperçu d'accueil. */
const STATUS_STEPS: Record<string, string> = {
  PENDING: "Expédition enregistrée",
  CONFIRMED: "Colis pris en charge",
  PICKED_UP: "Colis scanné au dépôt",
  IN_TRANSIT: "Départ du hub",
  OUT_FOR_DELIVERY: "En cours de livraison",
  DELIVERED: "Livré au destinataire",
  CANCELLED: "Expédition annulée",
  RETURNED: "Retour au dépôt",
};

const dateLabel = (value: string | Date) =>
  new Date(value).toLocaleDateString("fr-FR", {
    day: "2-digit",
    month: "short",
  });

/** Aperçu compact d'une expédition réelle (dernière expédition en cours). */
function LatestPreview({ shipment }: { shipment: PublicTracking }) {
  const currentIndex = STATUS_FLOW.indexOf(shipment.status);
  const terminal = ["CANCELLED", "RETURNED", "DELIVERED"].includes(
    shipment.status,
  );

  const steps = STATUS_FLOW.slice(0, 5).map((status, index) => ({
    label: STATUS_STEPS[status] ?? status,
    done: terminal ? index <= currentIndex : index < currentIndex,
    current: !terminal && index === currentIndex,
  }));

  const origin = shipment.originCity ?? shipment.originAgency?.city ?? null;
  const destination =
    shipment.destinationCity ?? shipment.destinationAgency?.city ?? null;

  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-xl shadow-black/[0.04]">
      <div className="relative">
        <Photo
          name="camion-livraison"
          rounded="rounded-none"
          sizes="(min-width: 1024px) 40vw, 100vw"
          className="aspect-16/9 w-full"
        >
          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 p-4 text-white">
            <div>
              <p className="text-[10px] uppercase tracking-wider text-white/70">
                Dernier colis en cours
              </p>
              <p className="font-mono text-sm font-semibold tracking-wide">
                {shipment.trackingNumber}
              </p>
            </div>
            <StatusBadge status={shipment.status} />
          </div>
        </Photo>
      </div>

      <div className="p-5 sm:p-6">
      {(origin || destination) && (
        <div className="flex items-center gap-3 text-xs">
          {origin && (
            <span className="flex items-center gap-1.5 font-medium">
              <IconPin className="size-4 text-brand" /> {origin}
            </span>
          )}
          <span className="h-px flex-1 bg-line" />
          {destination && (
            <span className="flex items-center gap-1.5 font-medium">
              {destination} <IconPin className="size-4 text-accent" />
            </span>
          )}
        </div>
      )}

      <ol className="mt-5 space-y-0">
        {steps.map((step, index, all) => {
          // L'historique contient une entrée par changement de statut, pas une
          // par étape du parcours : on associe la date à l'étape correspondante
          // plutôt qu'à la position, sinon un colis déjà avancé affiche la
          // première date sur la première étape et aucune sur les suivantes.
          const event = [...(shipment.events ?? [])]
            .reverse()
            .find((entry) => entry.status === STATUS_FLOW[index]);

          return (
            <li key={step.label} className="flex gap-3">
              <div className="flex flex-col items-center">
                <span
                  className={`mt-1 grid size-6 shrink-0 place-items-center rounded-full text-[10px] font-semibold ${
                    step.current
                      ? "bg-brand text-white ring-4 ring-brand/15"
                      : step.done
                        ? "bg-brand text-white"
                        : "border border-dashed border-line bg-surface text-muted"
                  }`}
                >
                  {step.done ? <IconCheck className="size-3.5" /> : index + 1}
                </span>
                {index < all.length - 1 && (
                  <span
                    className={`my-1 h-9 w-px ${
                      step.done ? "bg-brand/40" : "bg-line"
                    }`}
                  />
                )}
              </div>
              <div className="pb-2">
                <p
                  className={`text-sm ${step.done ? "font-medium" : "text-muted"}`}
                >
                  {step.label}
                </p>
                {event && (
                  <p className="text-[11px] text-muted">
                    {event.location ?? ""}
                    {event.location ? " · " : ""}
                    {dateLabel(event.createdAt)}
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ol>

      <div className="mt-2 flex items-center justify-between gap-3 border-t border-line pt-4">
        <p className="text-[11px] text-muted">
          {shipment.expectedAt
            ? `Livraison estimée le ${dateLabel(shipment.expectedAt)}`
            : "Date de livraison à confirmer"}
        </p>
        <Link
          href={`/suivi?numero=${shipment.trackingNumber}`}
          className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:text-brand-dark"
        >
          Voir le suivi
          <IconArrowRight className="size-3.5" />
        </Link>
      </div>
      </div>
    </div>
  );
}

export default async function Home() {
  // Coordonnées publiées depuis Réglages : un nouveau numéro doit apparaître
  // ici sans redéploiement.
  const site = await getSiteSettings();
  const phoneHref = `tel:${site.phone.replace(/[^\d+]/g, "")}`;

  let stats: Awaited<ReturnType<typeof getPublicStats>> | null = null;
  let agencies: Awaited<ReturnType<typeof getPublicAgencies>> | null = null;

  try {
    [stats, agencies] = await Promise.all([
      getPublicStats(),
      getPublicAgencies(4),
    ]);
  } catch {
    stats = null;
    agencies = null;
  }

  // Aperçu de suivi : la vraie dernière expédition en cours, si la base en
  // contient une. Sans données (site neuf), le bloc de démonstration statique
  // est conservé plus bas.
  let latest: PublicTracking | null = null;
  try {
    latest = await getPublicLatest();
  } catch {
    latest = null;
  }

  const kpis = stats
    ? [
        { value: stats.total, label: "Expéditions suivies" },
        { value: stats.active, label: "En cours d'acheminement" },
        { value: stats.delivered, label: "Colis livrés" },
        { value: stats.customers, label: "Clients enregistrés" },
      ]
    : [];

  return (
    <>
      <SiteHeader />

      <main className="flex-1">
        {/* ------------------------------------------------------------------ */}
        {/* Héros                                                              */}
        {/* ------------------------------------------------------------------ */}
        <section className="hero-grid relative overflow-hidden border-b border-line">
          <div className="hero-dots pointer-events-none absolute inset-0 opacity-60" />
          <div className="relative mx-auto grid w-full max-w-7xl gap-12 px-4 pb-14 pt-12 sm:px-6 sm:pb-16 sm:pt-16 lg:grid-cols-[1.02fr_0.98fr] lg:items-center lg:gap-16 lg:pb-20 lg:pt-20">
            <div className="rise">
              <div className="flex items-center gap-3">
                <Logo size="xl" priority />
                <span className="inline-flex items-center gap-2 rounded-full border border-brand/20 bg-brand/10 px-3 py-1 text-[11px] font-medium text-brand-dark sm:text-xs">
                  <span className="relative flex size-1.5">
                    <span className="absolute inline-flex size-full animate-ping rounded-full bg-brand opacity-60" />
                    <span className="relative inline-flex size-1.5 rounded-full bg-brand" />
                  </span>
                  Brazzaville · Pointe-Noire
                </span>
              </div>

              <h1 className="mt-5 text-[2rem] font-semibold leading-[1.1] tracking-tight sm:text-5xl lg:text-[3.4rem]">
                Vos colis suivis,
                <br />
                <span className="bg-gradient-to-r from-brand to-emerald-500 bg-clip-text text-transparent">
                  d&apos;un dépôt à l&apos;autre.
                </span>
              </h1>

              <p className="mt-4 max-w-xl text-sm leading-relaxed text-muted sm:text-base">
                Un numéro de suivi suffit pour savoir où se trouve votre colis,
                qui le transporte et quand il sera livré. Sans compte, sans
                appel, à toute heure.
              </p>

              <form
                action="/suivi"
                className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center"
              >
                <div className="relative flex-1">
                  <IconSearch className="pointer-events-none absolute left-3.5 top-1/2 size-5 -translate-y-1/2 text-muted" />
                  <input
                    id="numero"
                    name="numero"
                    required
                    aria-label="Numéro de suivi"
                    placeholder="MB-2026-000001"
                    autoComplete="off"
                    spellCheck={false}
                    className="h-13 w-full rounded-xl border border-line bg-surface py-3.5 pl-11 pr-4 font-mono text-sm uppercase tracking-wide shadow-sm outline-none transition placeholder:normal-case placeholder:tracking-normal placeholder:text-muted/70 focus:border-brand focus:ring-4 focus:ring-brand/15"
                  />
                </div>
                <button
                  type="submit"
                  className="h-13 rounded-xl bg-brand px-6 py-3.5 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-dark focus:outline-none focus:ring-4 focus:ring-brand/25"
                >
                  Suivre mon colis
                </button>
              </form>

              <dl className="mt-9 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {kpis.map((kpi) => (
                  <div
                    key={kpi.label}
                    className="rounded-xl border border-line bg-surface/80 p-3 backdrop-blur-sm sm:p-4"
                  >
                    <dd className="text-xl font-semibold tabular-nums sm:text-2xl">
                      {kpi.value}
                    </dd>
                    <dt className="mt-0.5 text-[10px] uppercase leading-snug tracking-wide text-muted sm:text-[11px]">
                      {kpi.label}
                    </dt>
                  </div>
                ))}
              </dl>
            </div>

            {/* Aperçu de suivi : vraie expédition en cours, ou bloc de
                démonstration quand la base est encore vide. */}
            <div className="rise-delay-1 relative">
              <div className="absolute -inset-4 -z-10 rounded-[2rem] bg-gradient-to-br from-brand/15 via-transparent to-amber-200/30 blur-2xl" />

              {latest ? (
                <LatestPreview shipment={latest} />
              ) : (
                <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-xl shadow-black/[0.04]">
                  <Photo
                    name="camion-livraison"
                    rounded="rounded-none"
                    sizes="(min-width: 1024px) 40vw, 100vw"
                    className="aspect-16/9 w-full"
                  >
                    <div className="absolute left-4 top-4 rounded-full bg-white/90 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-brand-dark backdrop-blur">
                      Aucun colis en cours
                    </div>
                  </Photo>
                  <div className="p-6 sm:p-7">
                  <h2 className="mt-2 text-lg font-semibold">
                    Le suivi est prêt, la base attend ses premiers colis.
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-muted">
                    Dès qu&apos;une expédition est enregistrée au dépôt, elle
                    apparaît ici avec son numéro de suivi et son avancement.
                  </p>
                  <div className="mt-5 space-y-2">
                    {Object.values(STATUS_STEPS)
                      .slice(0, 4)
                      .map((step, index) => (
                        <div
                          key={step}
                          className="flex items-center gap-3 text-sm text-muted"
                        >
                          <span className="grid size-6 shrink-0 place-items-center rounded-full border border-dashed border-line text-[10px] font-semibold">
                            {index + 1}
                          </span>
                          {step}
                        </div>
                      ))}
                  </div>
                  <div className="mt-5 flex flex-wrap gap-2 border-t border-line pt-4">
                    <Link
                      href="/admin/shipments/new"
                      className="inline-flex items-center gap-1 rounded-lg bg-brand px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-brand-dark"
                    >
                      Créer une expédition
                      <IconArrowRight className="size-3.5" />
                    </Link>
                    <Link
                      href="/suivi"
                      className="inline-flex items-center gap-1 rounded-lg border border-line px-3.5 py-2 text-xs font-semibold transition hover:border-brand"
                    >
                      Page de suivi
                    </Link>
                  </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* ------------------------------------------------------------------ */}
        {/* Destinations mondiales                                             */}
        {/* ------------------------------------------------------------------ */}
        <section className="border-b border-line bg-surface">
          <div className="mx-auto w-full max-w-7xl px-4 py-14 sm:px-6 lg:py-20">
            <div className="grid items-center gap-10 lg:grid-cols-[0.95fr_1.05fr] lg:gap-14">
              <div className="order-2 lg:order-1">
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand">
                  Nous expédions partout dans le monde
                </p>
                <h2 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
                  {DESTINATIONS.length} pays desservis, dans les deux sens
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-muted">
                  Chine, Turquie, Émirats, Nigeria, Cameroun, RDC… Nos couloirs
                  relient les pays d’achat au Congo, en fret aérien ou routier,
                  avec groupage au kilo ou conteneur complet.
                </p>

                <ul className="mt-6 flex flex-wrap gap-2">
                  {DESTINATIONS.slice(0, 8).map((destination) => (
                    <li
                      key={destination.code}
                      className="inline-flex items-center gap-1.5 rounded-full border border-line bg-background px-3 py-1.5 text-xs font-medium"
                    >
                      <span aria-hidden>
                        {destinationFlag(destination.code)}
                      </span>
                      {destination.name}
                    </li>
                  ))}
                  <li className="inline-flex items-center rounded-full bg-brand/10 px-3 py-1.5 text-xs font-semibold text-brand-dark">
                    + {Math.max(0, DESTINATIONS.length - 8)} autres
                  </li>
                </ul>

                <Link
                  href="/destinations"
                  className="mt-6 inline-flex items-center gap-1.5 rounded-xl bg-brand px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-dark"
                >
                  Voir toutes les destinations
                  <IconArrowRight className="size-4" />
                </Link>
              </div>

              <div className="order-1 lg:order-2">
                <Photo
                  name="port-conteneurs"
                  priority
                  sizes="(min-width: 1024px) 40vw, 100vw"
                  className="aspect-4/3 w-full border border-line shadow-xl shadow-black/[0.08]"
                >
                  <div className="absolute inset-x-0 bottom-0 flex flex-wrap items-center gap-x-3 gap-y-1 bg-gradient-to-t from-black/75 to-transparent px-4 pb-3 pt-10 text-[11px] font-medium text-white">
                    <span className="rounded-full bg-white/15 px-2 py-0.5 backdrop-blur">
                      Port de Pointe-Noire
                    </span>
                    <span className="text-white/80">
                      Fret aérien, routier et maritime
                    </span>
                  </div>
                </Photo>
              </div>
            </div>

            <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {[
                {
                  flag: "CN",
                  title: "Chine → Congo",
                  body: "Guangzhou, Yiwu, Shenzhen : regroupement de vos achats puis fret aérien groupé.",
                  transit: "12 à 20 jours",
                },
                {
                  flag: "TR",
                  title: "Turquie → Congo",
                  body: "Istanbul, Izmir : cosmétiques, textile et mobilier, dédouanement inclus.",
                  transit: "8 à 14 jours",
                },
                {
                  flag: "NG",
                  title: "Nigeria & Cameroun",
                  body: "Lagos, Douala, Yaoundé : couloirs régionaux par la route, au meilleur coût au kilo.",
                  transit: "6 à 16 jours",
                },
              ].map((route) => (
                <article
                  key={route.title}
                  className="rounded-2xl border border-line bg-background p-5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span aria-hidden className="text-2xl">
                      {destinationFlag(route.flag)}
                    </span>
                    <span className="rounded-full bg-brand/10 px-2 py-0.5 text-[10px] font-semibold text-brand-dark">
                      {route.transit}
                    </span>
                  </div>
                  <h3 className="mt-3 text-sm font-semibold">{route.title}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-muted">
                    {route.body}
                  </p>
                </article>
              ))}
            </div>

            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              <figure>
                <Photo
                  name="fret-aerien"
                  rounded="rounded-2xl"
                  sizes="(min-width: 640px) 45vw, 100vw"
                  className="aspect-16/10 w-full border border-line"
                />
                <figcaption className="mt-2 text-[11px] text-muted">
                  Fret aérien — départ groupé chaque semaine vers le Congo.
                </figcaption>
              </figure>
              <figure>
                <Photo
                  name="entrepot-colis"
                  rounded="rounded-2xl"
                  sizes="(min-width: 640px) 45vw, 100vw"
                  className="aspect-16/10 w-full border border-line"
                />
                <figcaption className="mt-2 text-[11px] text-muted">
                  Réception, contrôle et étiquetage au dépôt de groupage.
                </figcaption>
              </figure>
            </div>
          </div>
        </section>

        {/* ------------------------------------------------------------------ */}
        {/* Parcours                                                           */}
        {/* ------------------------------------------------------------------ */}
        <section className="mx-auto w-full max-w-7xl px-4 py-14 sm:px-6 lg:py-20">
          <div className="max-w-2xl">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand">
              Comment ça marche
            </p>
            <h2 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
              Trois étapes, de l&apos;envoi à la remise
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              Le colis est enregistré au dépôt, scanné à chaque changement de
              statut, puis remis au destinataire.
            </p>
          </div>

          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                icon: IconPackage,
                step: "01",
                title: "Dépôt",
                body: "Vous déposez le colis dans l’agence la plus proche. Un numéro MB-… est généré.",
              },
              {
                icon: IconTruck,
                step: "02",
                title: "Acheminement",
                body: "Le colis est scanné au départ, en transit et à l’arrivée du hub.",
              },
              {
                icon: IconSearch,
                step: "03",
                title: "Suivi",
                body: "Vous suivez chaque étape en ligne avec votre numéro, à tout moment.",
              },
              {
                icon: IconCheck,
                step: "04",
                title: "Remise",
                body: "Le destinataire signe la réception, la date de livraison est enregistrée.",
              },
            ].map((item) => (
              <div
                key={item.step}
                className="group relative overflow-hidden rounded-2xl border border-line bg-surface p-5 transition-shadow hover:shadow-md"
              >
                <span className="absolute right-4 top-4 font-mono text-xs text-muted/50">
                  {item.step}
                </span>
                <span className="grid size-11 place-items-center rounded-xl bg-brand/10 text-brand-dark">
                  <item.icon className="size-5" />
                </span>
                <h3 className="mt-4 text-sm font-semibold">{item.title}</h3>
                <p className="mt-1 text-xs leading-relaxed text-muted">
                  {item.body}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* ------------------------------------------------------------------ */}
        {/* Deux espaces                                                       */}
        {/* ------------------------------------------------------------------ */}
        <section className="border-y border-line bg-surface">
          <div className="mx-auto w-full max-w-7xl px-4 py-14 sm:px-6 lg:py-20">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand">
                  Deux espaces
                </p>
                <h2 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
                  Une plateforme pour vos clients et vos équipes
                </h2>
              </div>
              <p className="max-w-sm text-sm text-muted">
                Chacun accède uniquement à ce qui le concerne, depuis un
                téléphone comme depuis un ordinateur.
              </p>
            </div>

            <div className="mt-8 grid gap-4 lg:grid-cols-2">
              <Link
                href="/client"
                className="group relative overflow-hidden rounded-2xl border border-line bg-background transition hover:border-brand/40 hover:shadow-lg"
              >
                <div className="relative h-40 overflow-hidden border-b border-line sm:h-48">
                  <Image
                    src={PHOTOS["entrepot-colis"].src}
                    alt="Colis contrôlés et étiquetés avant expédition"
                    fill
                    sizes="(min-width: 1024px) 42vw, 100vw"
                    className="object-cover transition duration-500 group-hover:scale-[1.03]"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/10 to-transparent" />
                  <div className="absolute inset-x-0 bottom-0 flex items-end gap-3 p-4">
                    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white/95 text-brand-dark shadow-sm">
                      <IconPackage className="size-5" />
                    </span>
                    <div className="text-white">
                      <h3 className="text-base font-semibold">Espace client</h3>
                      <p className="text-[11px] text-white/80">
                        Pour les expéditeurs et les destinataires
                      </p>
                    </div>
                  </div>
                </div>
                <div className="p-6 sm:p-8">
                <ul className="grid gap-2.5 sm:grid-cols-2">
                  {[
                    {
                      icon: IconPhone,
                      text: "Retrouver ses colis par téléphone",
                    },
                    { icon: IconClock, text: "Statut et historique détaillés" },
                    {
                      icon: IconReceipt,
                      text: "Reçu imprimable par expédition",
                    },
                    {
                      icon: IconTruck,
                      text: "Lien direct vers le suivi public",
                    },
                  ].map((feature) => (
                    <li
                      key={feature.text}
                      className="flex items-center gap-2.5 rounded-lg bg-surface px-3 py-2 text-xs"
                    >
                      <feature.icon className="size-4 shrink-0 text-brand" />
                      {feature.text}
                    </li>
                  ))}
                </ul>

                <span className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-brand group-hover:gap-2.5">
                  Ouvrir l&apos;espace client
                  <IconArrowRight className="size-4 transition-all" />
                </span>
                </div>
              </Link>

              <Link
                href="/login"
                className="group relative overflow-hidden rounded-2xl bg-gradient-to-br from-brand-dark via-brand to-emerald-700 p-6 text-white shadow-lg transition hover:shadow-xl sm:p-8"
              >
                <div className="pointer-events-none absolute -right-10 -top-10 size-40 rounded-full bg-white/10 blur-2xl" />
                <div className="relative flex items-start gap-4">
                  <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-white/15 text-white backdrop-blur">
                    <IconGrid />
                  </span>
                  <div>
                    <h3 className="text-lg font-semibold">
                      Espace administration
                    </h3>
                    <p className="text-xs text-white/70">
                      Accès sécurisé pour les agents et les gestionnaires
                    </p>
                  </div>
                </div>

                <ul className="relative mt-6 grid gap-2.5 sm:grid-cols-2">
                  {[
                    { icon: IconChart, text: "Tableau de bord et indicateurs" },
                    {
                      icon: IconPackage,
                      text: "Créer et faire avancer un colis",
                    },
                    { icon: IconUsers, text: "Fichier clients et fiches" },
                    {
                      icon: IconWarehouse,
                      text: "Réseau d’agences et volumes",
                    },
                  ].map((feature) => (
                    <li
                      key={feature.text}
                      className="flex items-center gap-2.5 rounded-lg bg-white/10 px-3 py-2 text-xs backdrop-blur"
                    >
                      <feature.icon className="size-4 shrink-0" />
                      {feature.text}
                    </li>
                  ))}
                </ul>

                <span className="relative mt-6 inline-flex items-center gap-1.5 text-sm font-semibold group-hover:gap-2.5">
                  Se connecter
                  <IconArrowRight className="size-4 transition-all" />
                </span>
              </Link>
            </div>
          </div>
        </section>

        {/* ------------------------------------------------------------------ */}
        {/* Réseau + accès rapides                                             */}
        {/* ------------------------------------------------------------------ */}
        <section className="mx-auto w-full max-w-7xl px-4 py-14 sm:px-6 lg:py-20">
          <div className="grid gap-6 lg:grid-cols-[1fr_1.1fr]">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand">
                Notre réseau
              </p>
              <h2 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
                Brazzaville et Pointe-Noire, portes d’entrée du Congo
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                Nos agences réceptionnent le fret venu de l’étranger, scannent
                chaque colis puis le redistribuent dans tout le pays. Le réseau
                s’étend ensuite ville par ville.
              </p>

              <Photo
                name="agence-brazzaville"
                rounded="rounded-2xl"
                sizes="(min-width: 1024px) 46vw, 100vw"
                className="mt-6 aspect-16/10 w-full border border-line shadow-sm"
              >
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-4 pb-3 pt-10 text-[11px] font-medium text-white">
                  Pesée, encaissement et remise du reçu, au comptoir de
                  l’agence.
                </div>
              </Photo>

              <div className="mt-6 space-y-3">
                {(agencies?.data ?? []).map((agency) => (
                  <div
                    key={agency.id}
                    className="flex items-center gap-3 rounded-xl border border-line bg-surface p-4"
                  >
                    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand/10 font-mono text-xs font-bold text-brand-dark">
                      {agency.code}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">
                        {agency.name}
                      </p>
                      <p className="truncate text-xs text-muted">
                        {agency.address ?? agency.city}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
                      Ouverte
                    </span>
                  </div>
                ))}
                {(!agencies || agencies.data.length === 0) && (
                  <div className="rounded-xl border border-dashed border-line bg-surface p-4 text-xs leading-relaxed text-muted">
                    Notre réseau s&apos;installe ville par ville. Contactez-nous
                    au{" "}
                    <a
                      href={phoneHref}
                      className="font-semibold text-brand hover:underline"
                    >
                      {site.phone}
                    </a>{" "}
                    pour déposer ou retirer un colis.
                  </div>
                )}
              </div>

              <div className="mt-4 flex items-center gap-2 rounded-xl border border-brand/20 bg-brand/5 p-3 text-xs text-brand-dark">
                <IconShield className="size-4 shrink-0" />
                Chaque changement de statut est horodaté et conserve son auteur.
              </div>
            </div>

            <div className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
              <h3 className="text-sm font-semibold">
                Vos colis, à portée de main
              </h3>

              <ul className="mt-4 space-y-3 text-sm">
                <li>
                  <Link
                    href="/suivi"
                    className="flex items-center gap-3 rounded-xl border border-line bg-surface p-3 transition-colors hover:border-brand"
                  >
                    <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand/10 text-brand-dark">
                      <IconSearch className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium">
                        Suivre un colis
                      </span>
                      <span className="block truncate text-[11px] text-muted">
                        Avec le numéro MB-… remis au dépôt
                      </span>
                    </span>
                    <IconArrowRight className="size-4 shrink-0 text-muted" />
                  </Link>
                </li>
                <li>
                  <Link
                    href="/client"
                    className="flex items-center gap-3 rounded-xl border border-line bg-surface p-3 transition-colors hover:border-brand"
                  >
                    <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-black/[0.04] text-muted">
                      <IconReceipt className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium">
                        Espace client
                      </span>
                      <span className="block truncate text-[11px] text-muted">
                        Tous vos colis et vos reçus
                      </span>
                    </span>
                    <IconArrowRight className="size-4 shrink-0 text-muted" />
                  </Link>
                </li>
                <li>
                  <Link
                    href="/login"
                    className="flex items-center gap-3 rounded-xl border border-line bg-surface p-3 transition-colors hover:border-brand"
                  >
                    <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-black/[0.04] text-muted">
                      <IconUsers className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium">
                        Espace administration
                      </span>
                      <span className="block truncate text-[11px] text-muted">
                        Réservé à l&apos;équipe Muana Bitinda
                      </span>
                    </span>
                    <IconArrowRight className="size-4 shrink-0 text-muted" />
                  </Link>
                </li>
              </ul>

              <p className="mt-4 flex items-center gap-2 rounded-xl border border-brand/20 bg-brand/5 p-3 text-xs text-brand-dark">
                <IconShield className="size-4 shrink-0" />
                Les données de nos clients ne sont visibles que par
                l&apos;équipe autorisée.
              </p>
            </div>
          </div>
        </section>

        {/* ------------------------------------------------------------------ */}
        {/* Marque                                                             */}
        {/* ------------------------------------------------------------------ */}
        <section className="px-4 pb-16 sm:px-6">
          <div className="mx-auto grid w-full max-w-7xl items-center gap-8 overflow-hidden rounded-3xl border border-line bg-surface p-6 sm:p-8 lg:grid-cols-[auto_1fr] lg:gap-12 lg:p-10">
            <div className="flex justify-center">
              <Photo
                name="marque-atelier"
                rounded="rounded-2xl"
                sizes="(min-width: 1024px) 22rem, 80vw"
                className="aspect-4/5 w-full max-w-[22rem] border border-line shadow-lg shadow-black/5"
              />
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand">
                Notre marque
              </p>
              <div className="mt-2 flex items-center gap-3">
                <Logo size="lg" />
                <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">
                  Muana Bitinda Logistique
                </h2>
              </div>
              <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">
                Stockage • Fret aérien et routier • Dédouanement • Livraison —
                votre partenaire logistique entre l’Afrique, l’Asie et l’Europe,
                avec Brazzaville et Pointe-Noire comme hubs.
              </p>
              <div className="mt-5 flex flex-wrap gap-2">
                {[
                  "Entrepôt & stockage",
                  "Préparation de commandes",
                  "Livraison urbaine",
                  "Distribution",
                ].map((item) => (
                  <span
                    key={item}
                    className="inline-flex items-center gap-1.5 rounded-full border border-line bg-background px-3 py-1 text-xs font-medium text-muted"
                  >
                    <IconCheck className="size-3.5 text-brand" />
                    {item}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* ------------------------------------------------------------------ */}
        {/* Appel à l'action                                                   */}
        {/* ------------------------------------------------------------------ */}
        <section className="px-4 pb-16 sm:px-6">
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
                  Un colis à envoyer ou à suivre ?
                </h2>
                <p className="mt-2 text-sm text-white/80">
                  Saisissez votre numéro de suivi, ou contactez votre agence la
                  plus proche pour déposer un colis.
                </p>
              </div>
              <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
                <Link
                  href="/suivi"
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-white px-5 py-3 text-sm font-semibold text-brand-dark transition hover:bg-white/90"
                >
                  Suivre un colis
                  <IconArrowRight className="size-4" />
                </Link>
                <a
                  href={phoneHref}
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

      <SiteFooter />
    </>
  );
}
