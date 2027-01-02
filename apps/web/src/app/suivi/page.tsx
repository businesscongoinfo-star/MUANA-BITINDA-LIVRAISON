import { PageBanner } from "@/components/page-banner";
import { PushAlerts } from "@/components/push-alerts";
import { StatusBadge } from "@/components/status-badge";
import { AssistantDock } from "@/components/assistant-panel";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import {
  ApiError,
  formatDate,
  getSiteSettings,
  getTracking,
  STATUS_FLOW,
  type PublicTracking,
} from "@/lib/api";
import { currentLocale } from "@/lib/i18n/server";
import { dictionary, fill, type Dictionary, type Locale } from "@/lib/i18n";


// Page de données : rendu à la requête (pas de pré-rendu statique).
export const instant = false;

export default async function TrackingPage({
  searchParams,
}: PageProps<"/suivi">) {
  const params = await searchParams;
  // Le suivi est public : il se lit dans la langue du visiteur.
  const site = await getSiteSettings().catch(() => null);
  const locale = await currentLocale(site?.defaultLocale);
  const t = dictionary(locale);
  const raw = params.numero;
  const numero = (Array.isArray(raw) ? raw[0] : raw)?.trim() ?? "";

  let shipment: PublicTracking | null = null;
  let error: string | null = null;

  if (numero) {
    try {
      shipment = await getTracking(numero);
      if (!shipment) {
        error = fill(t.trackingPage.notFound, {
          number: numero.toUpperCase(),
        });
      }
    } catch (cause) {
      error =
        cause instanceof ApiError
          ? fill(t.trackingPage.serviceError, { status: String(cause.status) })
          : t.trackingPage.unreachable;
    }
  }

  return (
    <>
      <SiteHeader active="suivi" />

      <main className="flex-1">
        <PageBanner title={t.trackingPage.title} intro={t.trackingPage.promptText} scene="colis">
          <form action="/suivi" className="flex max-w-xl flex-col gap-2.5 sm:flex-row">
            <input
              name="numero"
              aria-label={t.trackingPage.trackingNumber}
              defaultValue={numero}
              required
              placeholder="MB-2026-000001"
              spellCheck={false}
              autoCapitalize="characters"
              className="h-13 min-h-13 min-w-0 flex-1 rounded-lg border border-white/50 bg-[#0a2a1f] px-4 text-base font-medium tabular-nums text-white placeholder:text-white/70"
            />
            <button
              type="submit"
              className="h-13 min-h-13 rounded-lg bg-brand px-6 text-[15px] font-semibold hover:bg-brand-light"
            >
              {t.trackingPage.search}
            </button>
          </form>
        </PageBanner>

        {!numero && (
          <section className="mx-auto w-full max-w-7xl px-4 py-12 sm:px-6 lg:py-16">
            <h2 className="text-2xl normal-case">{t.steps.title}</h2>
            <ol className="mt-7 grid gap-x-10 gap-y-7 sm:grid-cols-2 lg:grid-cols-4">
              {t.steps.items.map((step, index) => (
                <li key={step.title} className="border-t-2 border-brand pt-4">
                  <h3 className="text-base font-semibold">
                    {index + 1}. {step.title}
                  </h3>
                  <p className="mt-1.5 text-[15px] leading-relaxed text-muted">{step.text}</p>
                </li>
              ))}
            </ol>
          </section>
        )}

        <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 empty:hidden">
        {error && (
          <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-5 text-[15px] text-danger">
            {error}
          </div>
        )}

        {shipment && <TrackingResult shipment={shipment} t={t} locale={locale} />}
        </div>
      </main>

      <AssistantDock locale={locale} />

      <SiteFooter />
    </>
  );
}

function TrackingResult({
  shipment,
  t,
  locale,
}: {
  shipment: PublicTracking;
  t: Dictionary;
  locale: Locale;
}) {
  const tp = t.trackingPage;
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
            <p className="text-sm text-muted">
              {tp.trackingNumber}
            </p>
            <p className="font-mono text-lg font-semibold">
              {shipment.trackingNumber}
            </p>
          </div>
          <StatusBadge status={shipment.status} />
        </div>

        <dl className="mt-6 grid gap-4 sm:grid-cols-2">
          <Field
            label={tp.route}
            value={
              // Les villes saisies au dépôt passent avant les agences : un colis
              // enregistré sans agence affichait « Non précisé » alors que son
              // trajet était connu.
              origin && destination
                ? `${origin} → ${destination}`
                : (origin ?? destination ?? tp.unspecified)
            }
          />
          {/*
            Le nom du destinataire n'est plus publié : la page de suivi est
            ouverte et indexable, et le numéro de suivi circule sur les
            étiquettes. Seule la ville reste affichée (champ ci-dessous).
          */}
          <Field
            label={tp.deliverTo}
            value={
              shipment.recipient?.city ??
              shipment.destinationCity ??
              tp.unspecified
            }
          />
          <Field
            label={tp.content}
            value={shipment.description ?? tp.unspecified}
          />
          <Field label={tp.postedOn} value={formatDate(shipment.createdAt)} />
          <Field
            label={tp.expected}
            value={formatDate(shipment.expectedAt)}
          />
          <Field label={tp.delivered} value={formatDate(shipment.deliveredAt)} />
        </dl>
      </section>

      {!terminalIssue && (
        <section className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
          <h2 className="text-lg normal-case">{tp.progress}</h2>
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
                    className={`text-[13px] leading-tight ${
                      done ? "font-medium text-foreground" : "text-muted"
                    }`}
                  >
                    {t.statuses.shipment[step]}
                  </span>
                </li>
              );
            })}
          </ol>
        </section>
      )}

      {!terminalIssue && shipment.status !== "DELIVERED" && (
        <PushAlerts
          labels={t.push}
          locale={locale}
          intro="parcel"
          parcel={shipment.trackingNumber}
        />
      )}

      <section className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
        <h2 className="text-lg normal-case">{tp.history}</h2>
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
                <p className="text-[15px] font-medium">
                  {t.statuses.shipment[event.status]}
                </p>
                {event.note && (
                  <p className="text-sm text-muted">{event.note}</p>
                )}
                <p className="mt-0.5 text-xs text-muted">
                  {formatDate(event.createdAt)}
                  {event.location ? `, ${event.location}` : ""}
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
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="mt-0.5 text-[15px] font-medium">{value}</dd>
    </div>
  );
}
