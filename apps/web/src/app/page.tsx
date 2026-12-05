import Link from "next/link";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";

export default function Home() {
  return (
    <>
      <SiteHeader active="suivi" />

      <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-12">
        <section className="rise grid gap-10 lg:grid-cols-[1.05fr_0.95fr] lg:items-center">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full bg-brand/10 px-3 py-1 text-xs font-medium text-brand-dark">
              <span className="size-1.5 rounded-full bg-brand" aria-hidden />
              République Démocratique du Congo
            </span>

            <h1 className="mt-5 text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">
              Suivez votre colis,
              <br />
              <span className="text-brand">de Kinshasa à Lubumbashi.</span>
            </h1>

            <p className="mt-4 max-w-lg text-base leading-relaxed text-muted">
              Saisissez votre numéro de suivi pour connaître l&apos;état de votre
              expédition, son agence de départ et chaque étape jusqu&apos;à la
              livraison.
            </p>

            <form action="/suivi" className="mt-8 flex flex-col gap-3 sm:flex-row">
              <label htmlFor="numero" className="sr-only">
                Numéro de suivi
              </label>
              <input
                id="numero"
                name="numero"
                required
                placeholder="MB-2026-000001"
                autoComplete="off"
                spellCheck={false}
                className="h-12 flex-1 rounded-xl border border-line bg-surface px-4 font-mono text-sm uppercase tracking-wide outline-none placeholder:normal-case placeholder:tracking-normal placeholder:text-muted/70 focus:border-brand focus:ring-2 focus:ring-brand/25"
              />
              <button
                type="submit"
                className="h-12 rounded-xl bg-brand px-6 text-sm font-semibold text-white transition-colors hover:bg-brand-dark focus:outline-none focus:ring-2 focus:ring-brand/40 focus:ring-offset-2"
              >
                Suivre mon colis
              </button>
            </form>

            <p className="mt-3 text-xs text-muted">
              Exemple de démonstration :{" "}
              <code className="rounded bg-black/[0.05] px-1.5 py-0.5 font-mono">
                MB-2026-000001
              </code>
            </p>
          </div>

          <div className="rounded-2xl border border-line bg-surface p-6 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="font-mono text-sm font-semibold tracking-wide">
                MB-2026-000001
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-700 ring-1 ring-inset ring-amber-200">
                <span className="size-1.5 rounded-full bg-current" aria-hidden />
                En transit
              </span>
            </div>

            <div className="mt-6 space-y-0">
              {[
                { label: "Expédition enregistrée", place: "Kinshasa", done: true },
                { label: "Colis pris en charge", place: "Kinshasa", done: true },
                { label: "Départ du hub", place: "Kinshasa → Lubumbashi", done: true },
                { label: "Arrivée à destination", place: "Lubumbashi", done: false },
                { label: "Livré au destinataire", place: "Lubumbashi", done: false },
              ].map((step, index, all) => (
                <div key={step.label} className="flex gap-3">
                  <div className="flex flex-col items-center">
                    <span
                      className={`mt-1 grid size-6 shrink-0 place-items-center rounded-full text-[11px] font-semibold ${
                        step.done
                          ? "bg-brand text-white"
                          : "border border-line bg-surface text-muted"
                      }`}
                    >
                      {step.done ? "✓" : index + 1}
                    </span>
                    {index < all.length - 1 && (
                      <span
                        className={`my-1 h-8 w-px ${
                          step.done ? "bg-brand/40" : "bg-line"
                        }`}
                      />
                    )}
                  </div>
                  <div className="pb-2">
                    <p
                      className={`text-sm font-medium ${
                        step.done ? "text-foreground" : "text-muted"
                      }`}
                    >
                      {step.label}
                    </p>
                    <p className="text-xs text-muted">{step.place}</p>
                  </div>
                </div>
              ))}
            </div>

            <p className="mt-2 border-t border-line pt-4 text-xs text-muted">
              Aperçu du suivi — les données réelles apparaissent après recherche.
            </p>
          </div>
        </section>

        <section className="mt-16 grid gap-4 sm:grid-cols-3">
          {[
            {
              title: "Suivi en temps réel",
              body: "Chaque changement de statut est horodaté et visible immédiatement.",
            },
            {
              title: "Réseau d'agences",
              body: "Dépôts à Kinshasa et Lubumbashi, extensible à d'autres villes.",
            },
            {
              title: "Livraison maîtrisée",
              body: "Statuts contrôlés étape par étape, du ramassage à la remise.",
            },
          ].map((card) => (
            <div
              key={card.title}
              className="rounded-xl border border-line bg-surface p-5"
            >
              <h2 className="text-sm font-semibold">{card.title}</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">
                {card.body}
              </p>
            </div>
          ))}
        </section>

        <section className="mt-10 flex flex-col items-start justify-between gap-4 rounded-2xl bg-brand px-6 py-6 text-white sm:flex-row sm:items-center">
          <div>
            <h2 className="text-base font-semibold">Espace gestionnaire</h2>
            <p className="text-sm text-white/80">
              Consultez toutes les expéditions et faites avancer leur statut.
            </p>
          </div>
          <Link
            href="/expeditions"
            className="rounded-xl bg-white px-5 py-2.5 text-sm font-semibold text-brand-dark transition-colors hover:bg-white/90"
          >
            Ouvrir les expéditions
          </Link>
        </section>
      </main>

      <SiteFooter />
    </>
  );
}
