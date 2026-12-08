import Link from "next/link";
import { ApiError, formatDate, listIncidents, type Incident } from "@/lib/api";
import { readSession } from "@/lib/server-api";
import { IncidentForm } from "./incident-form";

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

const first = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value;

/** Incidents et réclamations — rubrique 9 du tableau de bord d'un bureau. */
export default async function IncidentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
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

  return (
    <div className="space-y-4">
      <header className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
            Incidents et réclamations
          </h1>
          <p className="mt-1 text-sm text-muted">
            Chaque déclaration est inscrite dans la chronologie du colis et
            notifiée au client concerné.
          </p>
        </div>
        <nav className="flex flex-wrap gap-1.5 text-xs">
          {[
            { value: "", label: "Tous" },
            { value: "OPEN", label: "Ouverts" },
            { value: "IN_PROGRESS", label: "En cours" },
            { value: "RESOLVED", label: "Résolus" },
          ].map((item) => (
            <Link
              key={item.value || "all"}
              href={{
                pathname: "/admin/incidents",
                query: item.value ? { status: item.value } : {},
              }}
              className={`rounded-lg border px-2.5 py-1.5 ${
                item.value === status
                  ? "border-brand bg-brand/10 font-semibold text-brand-dark"
                  : "border-line bg-surface text-muted hover:text-ink"
              }`}
            >
              {item.label}
            </Link>
          ))}
        </nav>
      </header>

      {error && (
        <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
      )}

      <IncidentForm />

      {incidents.length === 0 && (
        <p className="rounded-xl border border-dashed border-line bg-surface p-6 text-center text-sm text-muted">
          Aucun incident pour ces filtres.
        </p>
      )}

      <ul className="space-y-2">
        {incidents.map((incident) => (
          <li key={incident.id} className="rounded-xl border border-line bg-surface p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="text-sm font-semibold">
                  {TYPE_LABELS[incident.type] ?? incident.type}
                  {incident.trackingNumber && (
                    <Link
                      href={`/admin/shipments/${incident.shipmentId}`}
                      className="ml-2 font-mono text-xs text-brand-dark hover:underline"
                    >
                      {incident.trackingNumber}
                    </Link>
                  )}
                </p>
                <p className="mt-1 text-sm text-muted">{incident.description}</p>
                <p className="mt-1 text-[11px] text-muted">
                  {incident.openedByName ?? "—"} · {formatDate(incident.createdAt)} ·
                  gravité {incident.severity}
                </p>
              </div>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                  incident.status === "RESOLVED"
                    ? "bg-emerald-50 text-emerald-700"
                    : incident.status === "REJECTED"
                      ? "bg-slate-100 text-slate-600"
                      : "bg-amber-50 text-amber-700"
                }`}
              >
                {STATUS_LABELS[incident.status] ?? incident.status}
              </span>
            </div>
            {incident.resolution && (
              <p className="mt-2 rounded-lg bg-black/[0.02] px-2 py-1 text-xs text-muted">
                Résolution : {incident.resolution}
              </p>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
