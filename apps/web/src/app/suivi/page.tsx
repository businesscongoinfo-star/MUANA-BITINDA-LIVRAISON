import Link from "next/link";
import { StatusBadge } from "@/components/status-badge";
import { AssistantDock } from "@/components/assistant-panel";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import {
  ApiError,
  formatDate,
  getPublicLatest,
  getTracking,
  STATUS_FLOW,
  STATUS_LABELS,
  type PublicTracking,
} from "@/lib/api";

// Page de données : rendu à la requête (pas de pré-rendu statique).
export const instant = false;

export default async function TrackingPage({
  searchParams,
}: PageProps<"/suivi">) {
  const params = await searchParams;
  const raw = params.numero;
  const numero = (Array.isArray(raw) ? raw[0] : raw)?.trim() ?? "";

  let shipment: PublicTracking | null = null;
  let error: string | null = null;

  // Numéro d'exemple : la vraie dernière expédition en cours, pour que le
  // lien proposé fonctionne (les anciens numéros codés en dur n'existaient
  // que dans le jeu de démonstration).
  let latest: PublicTracking | null = null;
  if (!numero) {
    try {
      latest = await getPublicLatest();
    } catch {
      latest = null;
    }
  }

  if (numero) {
    try {
      shipment = await getTracking(numero);
      if (!shipment) {
        error = `Aucune expédition ne correspond au numéro « ${numero.toUpperCase()} ».`;
      }
    } catch (cause) {
      error =
        cause instanceof ApiError
          ? `Le service de suivi ne répond pas pour le moment (${cause.status}).`
          : "Impossible de joindre le service de suivi.";
    }
  }

  return (
    <>
      <SiteHeader active="suivi" />

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8 sm:px-6 sm:py-10">
        <Link
          href="/"
          className="text-sm text-muted transition-colors hover:text-foreground"
        >
          ← Retour à l&apos;accueil
        </Link>

        <form
          action="/suivi"
          className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center"
        >
          <input
            name="numero"
            defaultValue={numero}
            required
            placeholder="MB-2026-000001"
            spellCheck={false}
            className="h-12 flex-1 rounded-xl border border-line bg-surface px-4 font-mono text-sm uppercase tracking-wide outline-none focus:border-brand focus:ring-2 focus:ring-brand/25"
          />
          <button
            type="submit"
            className="h-12 rounded-xl bg-brand px-6 text-sm font-semibold text-white transition-colors hover:bg-brand-dark"
          >
            Rechercher
          </button>
        </form>

        {!numero && (
          <div className="mt-8 rounded-xl border border-dashed border-line bg-surface p-8 text-center">
            <p className="text-sm font-medium">
              Saisissez un numéro de suivi pour commencer.
            </p>
            <p className="mt-1 text-sm text-muted">
              Le numéro figure sur le reçu remis lors du dépôt du colis.
            </p>
          </div>
        )}

        {error && (
          <div className="rise mt-6 rounded-xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-800">
            {error}
          </div>
        )}

        {shipment && <TrackingResult shipment={shipment} />}

        {!numero && latest && (
          <div className="mt-8">
            <p className="text-xs uppercase tracking-wider text-muted">
              Dernier colis en cours
            </p>
            <Link
              href={`/suivi?numero=${latest.trackingNumber}`}
              className="mt-2 inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5 font-mono text-[11px] transition hover:border-brand hover:text-brand-dark"
            >
              {latest.trackingNumber}
              <span className="font-sans text-muted">
                {latest.originCity ?? ""}
                {latest.originCity && latest.destinationCity ? " → " : ""}
                {latest.destinationCity ?? ""}
              </span>
            </Link>
          </div>
        )}
      </main>

      <AssistantDock />

      <SiteFooter />
    </>
  );
}

function TrackingResult({ shipment }: { shipment: PublicTracking }) {
  const origin = shipment.originCity ?? shipment.originAgency?.city ?? null;
  const destination =
    shipment.destinationCity ?? shipment.destinationAgency?.city ?? null;
  const currentIndex = STATUS_FLOW.indexOf(shipment.status);
  const terminalIssue =
    shipment.status === "CANCELLED" || shipment.status === "RETURNED";

  return (
    <div className="rise mt-7 space-y-4 sm:mt-8 sm:space-y-5">
      <section className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs uppercase tracking-wider text-muted">
              Numéro de suivi
            </p>
            <p className="font-mono text-lg font-semibold">
              {shipment.trackingNumber}
            </p>
          </div>
          <StatusBadge status={shipment.status} />
        </div>

        <dl className="mt-6 grid gap-4 sm:grid-cols-2">
          <Field
            label="Trajet"
            value={
              // Les villes saisies au dépôt passent avant les agences : un colis
              // enregistré sans agence affichait « Non précisé » alors que son
              // trajet était connu.
              origin && destination
                ? `${origin} → ${destination}`
                : (origin ?? destination ?? "Non précisé")
            }
          />
          {/*
            Le nom du destinataire n'est plus publié : la page de suivi est
            ouverte et indexable, et le numéro de suivi circule sur les
            étiquettes. Seule la ville reste affichée (champ ci-dessous).
          */}
          <Field
            label="Livraison à"
            value={shipment.recipient?.city ?? shipment.destinationCity ?? "Non précisé"}
          />
          <Field
            label="Contenu"
            value={shipment.description ?? "Non précisé"}
          />
          <Field label="Déposé le" value={formatDate(shipment.createdAt)} />
          <Field
            label="Livraison prévue"
            value={formatDate(shipment.expectedAt)}
          />
          <Field label="Livré le" value={formatDate(shipment.deliveredAt)} />
        </dl>
      </section>

      {!terminalIssue && (
        <section className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
          <h2 className="text-sm font-semibold">Progression</h2>
          <ol className="mt-5 grid grid-cols-3 gap-3 sm:grid-cols-6">
            {STATUS_FLOW.map((step, index) => {
              const done = index <= currentIndex;
              return (
                <li key={step} className="flex flex-col gap-2">
                  <span
                    className={`h-1.5 w-full rounded-full ${
                      done ? "bg-brand" : "bg-line"
                    }`}
                  />
                  <span
                    className={`text-[11px] leading-tight ${
                      done ? "font-medium text-foreground" : "text-muted"
                    }`}
                  >
                    {STATUS_LABELS[step]}
                  </span>
                </li>
              );
            })}
          </ol>
        </section>
      )}

      <section className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
        <h2 className="text-sm font-semibold">Historique</h2>
        <ol className="mt-4 space-y-4">
          {[...shipment.events].reverse().map((event, index) => (
            <li
              key={`${event.status}-${event.createdAt}-${index}`}
              className="flex gap-3"
            >
              <div className="flex flex-col items-center">
                <span
                  className={`mt-1 size-2.5 shrink-0 rounded-full ${
                    index === 0 ? "bg-brand" : "bg-line"
                  }`}
                />
                {index < shipment.events.length - 1 && (
                  <span className="my-1 w-px flex-1 bg-line" />
                )}
              </div>
              <div className="pb-1">
                <p className="text-sm font-medium">
                  {STATUS_LABELS[event.status]}
                </p>
                {event.note && (
                  <p className="text-sm text-muted">{event.note}</p>
                )}
                <p className="mt-0.5 text-xs text-muted">
                  {formatDate(event.createdAt)}
                  {event.location ? ` · ${event.location}` : ""}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wider text-muted">{label}</dt>
      <dd className="mt-0.5 text-sm font-medium">{value}</dd>
    </div>
  );
}
