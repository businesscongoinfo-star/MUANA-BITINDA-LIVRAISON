import Link from "next/link";
import { DemoBanner, SiteFooter, SiteHeader } from "@/components/site-chrome";
import { StatusBadge } from "@/components/status-badge";
import {
  ApiError,
  formatDate,
  formatMoney,
  listShipments,
  STATUS_LABELS,
  type Shipment,
  type ShipmentStatus,
} from "@/lib/api";

const FILTERS: { value: string; label: string }[] = [
  { value: "", label: "Toutes" },
  ...(
    [
      "PENDING",
      "CONFIRMED",
      "PICKED_UP",
      "IN_TRANSIT",
      "OUT_FOR_DELIVERY",
      "DELIVERED",
      "RETURNED",
      "CANCELLED",
    ] as ShipmentStatus[]
  ).map((status) => ({ value: status, label: STATUS_LABELS[status] })),
];

// Page de données : rendu à la requête (pas de pré-rendu statique).
export const instant = false;

export default async function ExpeditionsPage({
  searchParams,
}: PageProps<"/expeditions">) {
  const params = await searchParams;
  const status = first(params.status) ?? "";
  const search = first(params.search) ?? "";
  const page = Number.parseInt(first(params.page) ?? "1", 10) || 1;

  let result: Awaited<ReturnType<typeof listShipments>> | null = null;
  let error: string | null = null;

  try {
    result = await listShipments({ status, search, page });
  } catch (cause) {
    error =
      cause instanceof ApiError
        ? `L'API a répondu ${cause.status} : ${cause.message}`
        : "Impossible de joindre l'API.";
  }

  return (
    <>
      <SiteHeader active="expeditions" />
      {result?.demo && <DemoBanner />}

      <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Expéditions</h1>
            <p className="mt-1 text-sm text-muted">
              Toutes les expéditions enregistrées dans le système.
            </p>
          </div>
          {result && (
            <p className="text-sm text-muted">
              {result.meta.total} expédition{result.meta.total > 1 ? "s" : ""}
            </p>
          )}
        </div>

        <form
          action="/expeditions"
          className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center"
        >
          <input
            name="search"
            defaultValue={search}
            placeholder="Rechercher un numéro ou un contenu…"
            className="h-11 flex-1 rounded-xl border border-line bg-surface px-4 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/25"
          />
          {status && <input type="hidden" name="status" value={status} />}
          <button
            type="submit"
            className="h-11 rounded-xl bg-brand px-5 text-sm font-semibold text-white transition-colors hover:bg-brand-dark"
          >
            Rechercher
          </button>
        </form>

        <div className="mt-4 flex flex-wrap gap-2">
          {FILTERS.map((filter) => {
            const active = filter.value === status;
            const query = new URLSearchParams();
            if (filter.value) query.set("status", filter.value);
            if (search) query.set("search", search);

            return (
              <Link
                key={filter.value || "all"}
                href={`/expeditions${query.size ? `?${query}` : ""}`}
                className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? "bg-brand text-white"
                    : "border border-line bg-surface text-muted hover:text-foreground"
                }`}
              >
                {filter.label}
              </Link>
            );
          })}
        </div>

        {error && (
          <div className="mt-6 rounded-xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-800">
            <p className="font-medium">API indisponible</p>
            <p className="mt-1">{error}</p>
            <p className="mt-2 text-xs text-rose-700/80">
              Vérifiez que <code>NEXT_PUBLIC_API_URL</code> pointe vers une API
              déployée et que sa base de données est accessible.
            </p>
          </div>
        )}

        {result && result.data.length === 0 && (
          <div className="mt-6 rounded-xl border border-dashed border-line bg-surface p-10 text-center">
            <p className="text-sm font-medium">Aucune expédition</p>
            <p className="mt-1 text-sm text-muted">
              Aucun résultat pour ce filtre.
            </p>
          </div>
        )}

        {result && result.data.length > 0 && (
          <>
            <div className="mt-6 overflow-hidden rounded-xl border border-line bg-surface">
              <table className="w-full text-left text-sm">
                <thead className="bg-black/[0.02] text-xs uppercase tracking-wider text-muted">
                  <tr>
                    <th className="px-4 py-3 font-medium">Numéro</th>
                    <th className="px-4 py-3 font-medium">Trajet</th>
                    <th className="px-4 py-3 font-medium">Destinataire</th>
                    <th className="px-4 py-3 font-medium">Statut</th>
                    <th className="px-4 py-3 font-medium">Prix</th>
                    <th className="px-4 py-3 font-medium">Créée</th>
                  </tr>
                </thead>
                <tbody>
                  {result.data.map((shipment) => (
                    <tr
                      key={shipment.id}
                      className="border-t border-line transition-colors hover:bg-black/[0.015]"
                    >
                      <td className="px-4 py-3">
                        <Link
                          href={`/suivi?numero=${shipment.trackingNumber}`}
                          className="font-mono text-xs font-semibold text-brand-dark hover:underline"
                        >
                          {shipment.trackingNumber}
                        </Link>
                        <p className="mt-0.5 text-xs text-muted">
                          {shipment.description ?? "—"}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {route(shipment)}
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-sm">{shipment.recipient.fullName}</p>
                        <p className="text-xs text-muted">
                          {shipment.recipient.phone}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={shipment.status} />
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {formatMoney(shipment.price, shipment.currency)}
                      </td>
                      <td className="px-4 py-3 text-xs text-muted">
                        {formatDate(shipment.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {result.meta.totalPages > 1 && (
              <div className="mt-4 flex items-center justify-between text-sm">
                <span className="text-muted">
                  Page {result.meta.page} sur {result.meta.totalPages}
                </span>
                <div className="flex gap-2">
                  <PageLink
                    page={result.meta.page - 1}
                    disabled={result.meta.page <= 1}
                    status={status}
                    search={search}
                  />
                  <PageLink
                    page={result.meta.page + 1}
                    disabled={result.meta.page >= result.meta.totalPages}
                    status={status}
                    search={search}
                  />
                </div>
              </div>
            )}
          </>
        )}
      </main>

      <SiteFooter />
    </>
  );
}

function PageLink({
  page,
  disabled,
  status,
  search,
}: {
  page: number;
  disabled: boolean;
  status: string;
  search: string;
}) {
  const query = new URLSearchParams();
  if (status) query.set("status", status);
  if (search) query.set("search", search);
  query.set("page", String(page));

  if (disabled) {
    return (
      <span className="rounded-lg border border-line px-3 py-1.5 text-muted/50">
        Page {page}
      </span>
    );
  }

  return (
    <Link
      href={`/expeditions?${query}`}
      className="rounded-lg border border-line bg-surface px-3 py-1.5 transition-colors hover:border-brand hover:text-brand-dark"
    >
      Page {page}
    </Link>
  );
}

function route(shipment: Shipment): string {
  const from = shipment.originAgency?.city;
  const to = shipment.destinationAgency?.city;
  if (from && to) return `${from} → ${to}`;
  return from ?? to ?? "—";
}

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}
