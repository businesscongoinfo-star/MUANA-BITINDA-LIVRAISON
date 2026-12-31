import Link from "next/link";
import { AssistantDock } from "@/components/assistant-panel";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { StatusBadge, PriorityBadge } from "@/components/status-badge";
import { currentLocale } from "@/lib/i18n/server";
import { dictionary } from "@/lib/i18n";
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
  const locale = await currentLocale();
  const t = dictionary(locale).trackingPublic;
  const tracking = (first(params.tracking) ?? "").trim();
  const tel = (first(params.tel) ?? "").trim();

  let shipment: PublicTracking | null = null;
  let error: string | null = null;

  if (tracking && tel) {
    try {
      shipment = await getVerifiedTracking(tracking, tel);
      if (!shipment) {
        error =
          t.mismatch;
      }
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 400) {
        error = cause.message;
      } else {
        error =
          cause instanceof ApiError
            ? t.serviceUnavailable(cause.status)
            : t.networkError;
      }
    }
  } else if (tracking || tel) {
    error = t.missingFields;
  }

  return (
    <>
      <SiteHeader active="client" />

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8 sm:px-6 sm:py-10">
        <div className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
            {t.title}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {t.intro}
          </p>

          <form action="/client" className="mt-5 grid gap-3 sm:grid-cols-[1.3fr_1fr_auto]">
            <label className="text-xs font-medium text-muted">
              {t.trackingLabel}
              <input
                name="tracking"
                defaultValue={tracking}
                required
                placeholder="MB-2026-000123"
                className="mt-1 h-11 w-full rounded-xl border border-line bg-surface px-3 font-mono text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/25"
              />
            </label>
            <label className="text-xs font-medium text-muted">
              {t.phoneLabel}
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
              className="h-11 self-end rounded-xl bg-brand px-5 text-sm font-semibold transition-colors hover:bg-brand-dark"
            >
              {t.submit}
            </button>
          </form>

          <p className="mt-3 text-[13px] text-muted">
            {t.accountHintLead}{" "}
            <Link href="/compte" className="font-semibold text-brand-dark underline">
              {t.accountHintLink}
            </Link>
          </p>
        </div>

        {error && (
          <div role="alert" className="rise mt-5 rounded-xl border border-rose-500/30 bg-rose-500/15 p-4 text-sm text-rose-300">
            {error}
            <p className="mt-1 text-xs text-rose-300">
              {t.errorHint}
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
                    {t.droppedOn(formatDate(shipment.createdAt))}
                  </p>
                </div>
                <div className="text-right">
                  <StatusBadge status={shipment.status} locale={locale} />
                  <div className="mt-1 flex justify-end">
                    <PriorityBadge priority={shipment.priority} locale={locale} />
                  </div>
                </div>
              </div>
              {shipment.expectedAt && (
                <p className="mt-3 text-xs text-muted">
                  {t.expected(formatDate(shipment.expectedAt))}
                </p>
              )}
            </section>

            <section className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
              <h2 className="text-sm font-semibold">{t.steps}</h2>
              <ol className="mt-3 space-y-3">
                {shipment.events.length === 0 && (
                  <li className="text-sm text-muted">{t.noSteps}</li>
                )}
                {shipment.events.map((event, index) => (
                  <li key={`${event.status}-${index}`} className="flex gap-3">
                    <span className="mt-1.5 size-2 shrink-0 rounded-full bg-brand" />
                    <div>
                      <p className="text-sm font-medium">
                        <StatusBadge status={event.status} locale={locale} />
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

      <AssistantDock locale={locale} />

      <SiteFooter />
    </>
  );
}

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}
