import Link from "next/link";
import { AssistantDock } from "@/components/assistant-panel";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { StatusBadge, PriorityBadge } from "@/components/status-badge";
import {
  ApiError,
  formatDate,
  getVerifiedTracking,
  type PublicTracking,
} from "@/lib/api";

export const instant = false;

/**
 * Suivi d'un colis, vérifié.
 *
 * Cette page remplace l'ancien « espace client par téléphone » : il suffisait
 * d'un numéro de 9 chiffres pour lire le nom et l'historique complet d'un
 * client. Il faut désormais le **numéro de suivi** (sur le reçu) et les **4
 * derniers chiffres** du téléphone laissé au dépôt.
 *
 * Le compte client avec mot de passe (inscription en ligne) reste la voie
 * normale pour retrouver *tous* ses colis ; ce formulaire sert au client qui
 * n'a qu'un reçu sous la main.
 */
export default async function ClientSpace({ searchParams }: PageProps<"/client">) {
  const params = await searchParams;
  const tracking = (first(params.tracking) ?? "").trim();
  const tel = (first(params.tel) ?? "").trim();

  let shipment: PublicTracking | null = null;
  let error: string | null = null;

  if (tracking && tel) {
    try {
      shipment = await getVerifiedTracking(tracking, tel);
      if (!shipment) {
        error =
          "Ce numéro de suivi et ce téléphone ne correspondent pas. Vérifiez le reçu.";
      }
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 400) {
        error = cause.message;
      } else {
        error =
          cause instanceof ApiError
            ? `Le service est indisponible (${cause.status}).`
            : "Impossible de joindre le service.";
      }
    }
  } else if (tracking || tel) {
    error = "Renseignez le numéro de suivi et les 4 derniers chiffres du téléphone.";
  }

  return (
    <>
      <SiteHeader active="client" />

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8 sm:px-6 sm:py-10">
        <div className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
            Suivre mon colis
          </h1>
          <p className="mt-1 text-sm text-muted">
            Deux informations figurent sur votre reçu : le numéro de suivi et le
            téléphone laissé au dépôt. Elles suffisent, sans créer de compte.
          </p>

          <form action="/client" className="mt-5 grid gap-3 sm:grid-cols-[1.3fr_1fr_auto]">
            <label className="text-xs font-medium text-muted">
              Numéro de suivi
              <input
                name="tracking"
                defaultValue={tracking}
                required
                placeholder="MB-2026-000123"
                className="mt-1 h-11 w-full rounded-xl border border-line bg-surface px-3 font-mono text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/25"
              />
            </label>
            <label className="text-xs font-medium text-muted">
              4 derniers chiffres du téléphone
              <input
                name="tel"
                defaultValue={tel}
                required
                inputMode="numeric"
                maxLength={4}
                pattern="[0-9]{4}"
                placeholder="0021"
                className="mt-1 h-11 w-full rounded-xl border border-line bg-surface px-3 font-mono text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/25"
              />
            </label>
            <button
              type="submit"
              className="h-11 self-end rounded-xl bg-brand px-5 text-sm font-semibold text-white transition-colors hover:bg-brand-dark"
            >
              Vérifier
            </button>
          </form>

          <p className="mt-3 text-[11px] text-muted">
            Pour retrouver <strong>tous</strong> vos colis, vos factures et
            déposer une demande de livraison,{" "}
            <Link href="/compte" className="font-semibold text-brand-dark underline">
              connectez-vous à votre compte
            </Link>
            .
          </p>
        </div>

        {error && (
          <div className="rise mt-5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
            {error}
            <p className="mt-1 text-xs text-rose-700">
              Ces deux informations figurent sur le reçu remis au dépôt.
            </p>
          </div>
        )}

        {shipment && (
          <div className="rise mt-6 space-y-4">
            <section className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-mono text-sm font-semibold">
                    {shipment.trackingNumber}
                  </p>
                  <p className="mt-1 text-sm">{shipment.description ?? "—"}</p>
                  <p className="text-xs text-muted">
                    {shipment.originCity ?? "—"} → {shipment.destinationCity ?? "—"} ·
                    déposé le {formatDate(shipment.createdAt)}
                  </p>
                </div>
                <div className="text-right">
                  <StatusBadge status={shipment.status} />
                  <div className="mt-1 flex justify-end">
                    <PriorityBadge priority={shipment.priority} />
                  </div>
                </div>
              </div>
              {shipment.expectedAt && (
                <p className="mt-3 text-xs text-muted">
                  Livraison prévue : {formatDate(shipment.expectedAt)}
                </p>
              )}
            </section>

            <section className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
              <h2 className="text-sm font-semibold">Étapes du colis</h2>
              <ol className="mt-3 space-y-3">
                {shipment.events.length === 0 && (
                  <li className="text-sm text-muted">Aucune étape enregistrée.</li>
                )}
                {shipment.events.map((event, index) => (
                  <li key={`${event.status}-${index}`} className="flex gap-3">
                    <span className="mt-1.5 size-2 shrink-0 rounded-full bg-brand" />
                    <div>
                      <p className="text-sm font-medium">
                        <StatusBadge status={event.status} />
                      </p>
                      <p className="text-xs text-muted">
                        {formatDate(event.createdAt)}
                        {event.location ? ` · ${event.location}` : ""}
                      </p>
                      {event.note && <p className="text-xs">{event.note}</p>}
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          </div>
        )}
      </main>

      <AssistantDock />

      <SiteFooter />
    </>
  );
}

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}
