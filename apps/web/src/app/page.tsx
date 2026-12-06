import Link from "next/link";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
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
import { getPublicAgencies, getPublicStats } from "@/lib/api";

export const instant = false;

const EXAMPLES = [
  { number: "MB-2026-000003", status: "En transit", tone: "amber" },
  { number: "MB-2026-000001", status: "Livrée", tone: "emerald" },
] as const;

export default async function Home() {
  let stats: Awaited<ReturnType<typeof getPublicStats>> | null = null;
  let agencies: Awaited<ReturnType<typeof getPublicAgencies>> | null = null;

  try {
    [stats, agencies] = await Promise.all([
      getPublicStats(),
      getPublicAgencies(4),
    ]);
  } catch {
    stats = null;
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
                    placeholder="MB-2026-000003"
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

              <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-muted sm:text-xs">
                <span>Essayer :</span>
                {EXAMPLES.map((example) => (
                  <Link
                    key={example.number}
                    href={`/suivi?numero=${example.number}`}
                    className="group inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1 font-mono transition hover:border-brand"
                  >
                    {example.number}
                    <span
                      className={
                        example.tone === "emerald"
                          ? "size-1.5 rounded-full bg-emerald-500"
                          : "size-1.5 rounded-full bg-amber-500"
                      }
                    />
                    <span className="hidden font-sans text-[11px] text-muted group-hover:text-brand-dark sm:inline">
                      {example.status}
                    </span>
                  </Link>
                ))}
              </div>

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

            {/* Aperçu de suivi */}
            <div className="rise-delay-1 relative">
              <div className="absolute -inset-4 -z-10 rounded-[2rem] bg-gradient-to-br from-brand/15 via-transparent to-amber-200/30 blur-2xl" />

              <div className="rounded-2xl border border-line bg-surface p-5 shadow-xl shadow-black/[0.04] sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-muted">
                      Colis en cours
                    </p>
                    <p className="font-mono text-sm font-semibold tracking-wide">
                      MB-2026-000003
                    </p>
                  </div>
                  <StatusBadge status="IN_TRANSIT" />
                </div>

                <div className="mt-4 flex items-center gap-3 text-xs">
                  <span className="flex items-center gap-1.5 font-medium">
                    <IconPin className="size-4 text-brand" /> Kinshasa
                  </span>
                  <span className="relative h-px flex-1 bg-line">
                    <svg
                      className="absolute inset-0 h-px w-full"
                      preserveAspectRatio="none"
                      viewBox="0 0 100 1"
                    >
                      <line
                        x1="0"
                        y1="0.5"
                        x2="100"
                        y2="0.5"
                        stroke="var(--brand)"
                        strokeWidth="2"
                        strokeDasharray="6 6"
                        className="dash-flow"
                      />
                    </svg>
                  </span>
                  <span className="flex items-center gap-1.5 font-medium">
                    Lubumbashi <IconPin className="size-4 text-accent" />
                  </span>
                </div>

                <ol className="mt-5 space-y-0">
                  {[
                    {
                      label: "Expédition enregistrée",
                      place: "Kinshasa",
                      time: "05 déc. · 06:19",
                      done: true,
                    },
                    {
                      label: "Colis pris en charge",
                      place: "Kinshasa",
                      time: "05 déc. · 09:19",
                      done: true,
                    },
                    {
                      label: "Départ du hub",
                      place: "Kinshasa → Lubumbashi",
                      time: "05 déc. · 15:19",
                      done: true,
                      current: true,
                    },
                    {
                      label: "Arrivée à destination",
                      place: "Lubumbashi",
                      time: "Prévu 06 déc.",
                      done: false,
                    },
                    {
                      label: "Livraison au destinataire",
                      place: "Lubumbashi",
                      time: "Prévu 06 déc.",
                      done: false,
                    },
                  ].map((step, index, all) => (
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
                          className={`text-sm ${
                            step.done ? "font-medium" : "text-muted"
                          }`}
                        >
                          {step.label}
                        </p>
                        <p className="text-[11px] text-muted">
                          {step.place} · {step.time}
                        </p>
                      </div>
                    </li>
                  ))}
                </ol>

                <div className="mt-2 flex items-center justify-between gap-3 border-t border-line pt-4">
                  <p className="text-[11px] text-muted">
                    Livraison estimée le 06 déc. 2026
                  </p>
                  <Link
                    href="/suivi?numero=MB-2026-000003"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:text-brand-dark"
                  >
                    Voir le suivi
                    <IconArrowRight className="size-3.5" />
                  </Link>
                </div>
              </div>

              <div className="float-slow absolute -bottom-6 -left-4 hidden items-center gap-2 rounded-xl border border-line bg-surface px-3 py-2 shadow-lg sm:flex lg:-left-8">
                <span className="grid size-8 place-items-center rounded-lg bg-emerald-50 text-emerald-600">
                  <IconCheck className="size-4" />
                </span>
                <div>
                  <p className="text-xs font-semibold">Livré en 24 h</p>
                  <p className="text-[10px] text-muted">Kinshasa → Lubumbashi</p>
                </div>
              </div>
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
                className="group relative overflow-hidden rounded-2xl border border-line bg-background p-6 transition hover:border-brand/40 hover:shadow-lg sm:p-8"
              >
                <div className="flex items-start gap-4">
                  <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-brand text-white shadow-sm">
                    <IconPackage className="size-6" />
                  </span>
                  <div>
                    <h3 className="text-lg font-semibold">Espace client</h3>
                    <p className="text-xs text-muted">
                      Pour les expéditeurs et les destinataires
                    </p>
                  </div>
                </div>

                <ul className="mt-6 grid gap-2.5 sm:grid-cols-2">
                  {[
                    { icon: IconPhone, text: "Retrouver ses colis par téléphone" },
                    { icon: IconClock, text: "Statut et historique détaillés" },
                    { icon: IconReceipt, text: "Reçu imprimable par expédition" },
                    { icon: IconTruck, text: "Lien direct vers le suivi public" },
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
                    <h3 className="text-lg font-semibold">Espace administration</h3>
                    <p className="text-xs text-white/70">
                      Accès sécurisé pour les agents et les gestionnaires
                    </p>
                  </div>
                </div>

                <ul className="relative mt-6 grid gap-2.5 sm:grid-cols-2">
                  {[
                    { icon: IconChart, text: "Tableau de bord et indicateurs" },
                    { icon: IconPackage, text: "Créer et faire avancer un colis" },
                    { icon: IconUsers, text: "Fichier clients et fiches" },
                    { icon: IconWarehouse, text: "Réseau d’agences et volumes" },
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
                Des dépôts dans les deux grandes villes
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                Chaque agence réceptionne, scanne et redistribue les colis. Le
                réseau s&apos;étend ville par ville.
              </p>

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
                  <p className="rounded-xl border border-dashed border-line bg-surface p-4 text-xs text-muted">
                    Réseau en cours de configuration.
                  </p>
                )}
              </div>

              <div className="mt-4 flex items-center gap-2 rounded-xl border border-brand/20 bg-brand/5 p-3 text-xs text-brand-dark">
                <IconShield className="size-4 shrink-0" />
                Chaque changement de statut est horodaté et conserve son auteur.
              </div>
            </div>

            <div className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
              <h3 className="text-sm font-semibold">Vos colis, à portée de main</h3>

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
                Les données de nos clients ne sont visibles que par l&apos;équipe
                autorisée.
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
              <div className="relative">
                <div className="absolute -inset-6 -z-10 rounded-full bg-gradient-to-br from-brand/15 via-amber-200/25 to-red-500/10 blur-2xl" />
                <Logo size="hero" />
              </div>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand">
                Notre marque
              </p>
              <h2 className="mt-2 text-xl font-semibold tracking-tight sm:text-2xl">
                Muana Bitinda Logistique
              </h2>
              <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">
                Stockage • Préparation • Livraison • Distribution — votre
                partenaire logistique au Congo, à Brazzaville et Pointe-Noire.
              </p>
              <div className="mt-5 flex flex-wrap gap-2">
                {["Entrepôt & stockage", "Préparation de commandes", "Livraison urbaine", "Distribution"].map(
                  (item) => (
                    <span
                      key={item}
                      className="inline-flex items-center gap-1.5 rounded-full border border-line bg-background px-3 py-1 text-xs font-medium text-muted"
                    >
                      <IconCheck className="size-3.5 text-brand" />
                      {item}
                    </span>
                  ),
                )}
              </div>
            </div>
          </div>
        </section>

        {/* ------------------------------------------------------------------ */}
        {/* Appel à l'action                                                   */}
        {/* ------------------------------------------------------------------ */}
        <section className="px-4 pb-16 sm:px-6">
          <div className="mx-auto w-full max-w-7xl overflow-hidden rounded-3xl bg-gradient-to-br from-brand-dark via-brand to-emerald-700 px-6 py-10 text-white sm:px-10 sm:py-12">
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
                  href="tel:+243810000001"
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/30 px-5 py-3 text-sm font-semibold text-white transition hover:bg-white/10"
                >
                  <IconPhone className="size-4" />
                  Appeler l&apos;agence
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
