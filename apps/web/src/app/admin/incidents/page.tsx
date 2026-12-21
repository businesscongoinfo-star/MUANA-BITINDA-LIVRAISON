import Link from "next/link";
import { ApiError, formatDate, listIncidents, type Incident } from "@/lib/api";
import { readSession } from "@/lib/server-api";
import { IncidentForm } from "./incident-form";
import { adminText } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";

export const instant = false;

const TYPE_LABELS: Record<string, string> = {
  DAMAGED: "Colis endommagé",
  LOST: "Colis perdu",
  DELAYED: "Retard",
  WRONG_ADDRESS: "Adresse erronée",
  CUSTOMS: "Blocage douanier",
  PAYMENT: "Litige de paiement",
  OTHER: "Autre",
};

const STATUS_LABELS: Record<string, string> = {
  OPEN: "Ouvert",
  IN_PROGRESS: "En cours",
  RESOLVED: "Résolu",
  REJECTED: "Rejeté",
};

/**
 * Gravité : trois niveaux, trois couleurs. L'agent doit voir d'un coup d'œil
 * ce qui est urgent, sans lire une ligne de texte.
 */
const SEVERITY: Record<string, { label: string; className: string; bar: string }> = {
  LOW: {
    label: "Faible",
    className: "bg-surface-2 text-muted",
    bar: "bg-surface-2",
  },
  MEDIUM: {
    label: "Moyenne",
    className: "bg-amber-500/20 text-amber-300",
    bar: "bg-amber-400",
  },
  HIGH: {
    label: "Élevée",
    className: "bg-rose-500/20 text-rose-300",
    bar: "bg-rose-500",
  },
};

const STATUS_STYLE: Record<string, string> = {
  OPEN: "bg-amber-500/15 text-amber-300 ring-amber-200",
  IN_PROGRESS: "bg-blue-500/15 text-blue-300 ring-blue-200",
  RESOLVED: "bg-emerald-500/15 text-emerald-300 ring-emerald-200",
  REJECTED: "bg-surface-2 text-muted ring-slate-200",
};

const first = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value;

/** Incidents et réclamations — rubrique 9 du tableau de bord d'un bureau. */
export default async function IncidentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const text = adminText(await currentLocale());
  const params = await searchParams;
  const status = first(params.status) ?? "";
  const page = Number.parseInt(first(params.page) ?? "1", 10) || 1;

  let result: Awaited<ReturnType<typeof listIncidents>> | null = null;
  let error: string | null = null;

  try {
    const session = await readSession();
    result = await listIncidents({ status: status || undefined, page, pageSize: 20 }, session);
  } catch (cause) {
    error =
      cause instanceof ApiError
        ? `L'API a répondu ${cause.status} : ${cause.message}`
        : "Impossible de joindre l'API.";
  }

  const incidents: Incident[] = result?.data ?? [];
  const total = result?.meta.total ?? incidents.length;
  const open = incidents.filter((row) => row.status === "OPEN").length;
  const urgent = incidents.filter((row) => row.severity === "HIGH").length;

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-brand">
            Incidents
          </p>
          <h1 className="mt-1 text-xl font-semibold tracking-tight sm:text-2xl">
            {text("incidents/incidents-et-reclamations")}
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-muted">
            {text("incidents/chaque-declaration-entre-dans-la-chronologie-d")}
          </p>
        </div>
        <nav className="flex flex-wrap gap-1.5 text-xs">
          {[
            { value: "", label: "Tous" },
            { value: "OPEN", label: "Ouverts" },
            { value: "IN_PROGRESS", label: "En cours" },
            { value: "RESOLVED", label: text("incidents/resolus") },
          ].map((item) => (
            <Link
              key={item.value || "all"}
              href={{
                pathname: "/admin/incidents",
                query: item.value ? { status: item.value } : {},
              }}
              aria-current={item.value === status ? "page" : undefined}
              className={`rounded-full px-3 py-1.5 font-medium ring-1 ring-inset transition-colors ${
                item.value === status
                  ? "bg-brand text-white ring-brand"
                  : "bg-surface text-muted ring-line hover:text-foreground"
              }`}
            >
              {item.label}
            </Link>
          ))}
        </nav>
      </header>

      {/* Trois chiffres utiles avant la liste : combien sont ouverts, combien
          sont graves, combien au total. Pas de graphique décoratif. */}
      <div className="grid grid-cols-3 gap-3">
        {[
          { label: "Ouverts", value: open, tone: "text-amber-300" },
          { label: text("incidents/gravite-elevee"), value: urgent, tone: "text-rose-300" },
          { label: "Total", value: total, tone: "text-foreground" },
        ].map((stat) => (
          <div key={stat.label} className="rounded-xl border border-line bg-surface p-3">
            <p className="text-[11px] text-muted">{stat.label}</p>
            <p className={`mt-0.5 text-2xl font-semibold tabular-nums ${stat.tone}`}>
              {stat.value}
            </p>
          </div>
        ))}
      </div>

      {error && (
        <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
      )}

      <IncidentForm />

      {incidents.length === 0 && !error && (
        <div className="rounded-xl border border-dashed border-line bg-surface p-8 text-center">
          <p className="text-sm font-medium">{text("incidents/aucun-incident-pour-ces-filtres")}</p>
          <p className="mt-1 text-xs text-muted">
            {text("incidents/un-colis-abime-un-retard-bloque-une-adresse-in")}
          </p>
        </div>
      )}

      <ul className="space-y-2.5">
        {incidents.map((incident) => {
          const severity = SEVERITY[incident.severity] ?? SEVERITY.MEDIUM;
          const photo = incident.photos?.[0];
          return (
            <li
              key={incident.id}
              className="relative overflow-hidden rounded-xl border border-line bg-surface transition-colors hover:border-brand/40"
            >
              {/* Bande de gravité : repère visuel en marge, sans masquer le texte. */}
              <span
                aria-hidden
                className={`absolute inset-y-0 left-0 w-1 ${severity.bar}`}
              />
              <div className="flex gap-3 p-4 pl-5">
                {photo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={photo}
                    alt="Photo de l'incident"
                    className="size-16 shrink-0 rounded-lg border border-line object-cover"
                  />
                ) : (
                  // Sur téléphone, la vignette « sans photo » mangeait la
                  // largeur utile : elle reste sur grand écran, où elle
                  // aligne les cartes entre elles.
                  <div className="hidden size-16 shrink-0 items-center justify-center rounded-lg border border-dashed border-line text-[10px] text-muted sm:flex">
                    sans photo
                  </div>
                )}

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">
                        {TYPE_LABELS[incident.type] ?? incident.type}
                      </p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-muted">
                        {incident.trackingNumber ? (
                          <Link
                            href={`/admin/shipments/${incident.shipmentId}`}
                            className="font-mono font-medium text-brand-dark hover:underline"
                          >
                            {incident.trackingNumber}
                          </Link>
                        ) : (
                          <span>{text("incidents/sans-colis-rattache")}</span>
                        )}
                        <span aria-hidden>·</span>
                        <span>{incident.openedByName ?? "—"}</span>
                        <span aria-hidden>·</span>
                        <span>{formatDate(incident.createdAt)}</span>
                      </p>
                    </div>
                    <div className="flex shrink-0 gap-1.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${severity.className}`}
                      >
                        {severity.label}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-medium ring-1 ring-inset ${
                          STATUS_STYLE[incident.status] ?? STATUS_STYLE.OPEN
                        }`}
                      >
                        {STATUS_LABELS[incident.status] ?? incident.status}
                      </span>
                    </div>
                  </div>

                  <p className="mt-1.5 line-clamp-3 text-sm text-muted">
                    {incident.description}
                  </p>

                  {incident.resolution && (
                    <p className="mt-2 rounded-lg bg-emerald-500/15/70 px-2.5 py-1.5 text-xs text-emerald-200">
                      <span className="font-semibold">{text("incidents/resolution")} </span>
                      {incident.resolution}
                    </p>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
