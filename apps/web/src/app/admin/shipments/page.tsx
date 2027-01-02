import { PrintLink } from "@/components/print-link";
import Link from "next/link";
import { countryName, getCountry } from "@mb/shared";
import { flag } from "@/lib/flag";
import { ghost } from "@/app/fournisseur/styles";
import { IconScan } from "@/components/icons";
import {
  StatusBadge,
  PriorityBadge,
  PaymentBadge,
} from "@/components/status-badge";
import {
  ApiError,
  formatDate,
  formatMoney,
  getProfile,
  listShipments,
  type ShipmentStatus,
} from "@/lib/api";
import { readSession } from "@/lib/server-api";
import { adminText } from "@/lib/i18n/screens";
import { dictionary, fill } from "@/lib/i18n";
import { currentLocale } from "@/lib/i18n/server";

export const instant = false;

const FILTERS: { value: string; label: string }[] = [
  { value: "", label: "{all}" },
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
  ).map((status) => ({ value: status, label: `{status:${status}}` })),
];

export default async function AdminShipments({
  searchParams,
}: PageProps<"/admin/shipments">) {
  const locale = await currentLocale();
  const text = adminText(locale);
  // Les filtres sont décrits une fois, hors du rendu : "{all}" désigne le
  // filtre « toutes les expéditions", "{status:X}" un statut du dictionnaire.
  const filterLabel = (value: string): string =>
    value === "{all}"
      ? text("shipments/toutes")
      : value.startsWith("{status:")
        ? dictionary(locale).status[value.slice(8, -1) as ShipmentStatus]
        : value;
  const params = await searchParams;
  const status = first(params.status) ?? "";
  const search = first(params.search) ?? "";
  const agency = first(params.agency) ?? "";
  const country = first(params.country) ?? "";
  const page = Number.parseInt(first(params.page) ?? "1", 10) || 1;

  let result: Awaited<ReturnType<typeof listShipments>> | null = null;
  let canCreate = false;
  let error: string | null = null;

  try {
    const session = await readSession();
    const profile = await getProfile(session).catch(() => null);
    canCreate = (profile?.effectivePermissions ?? []).includes("shipments.create");
    result = await listShipments(
      {
        status,
        search,
        agencyId: agency || undefined,
        destinationCountry: country || undefined,
        page,
        pageSize: 15,
      },
      session,
    );
  } catch (cause) {
    error =
      cause instanceof ApiError
        ? fill(text("shipments/cles-api"), { status: cause.status, message: cause.message })
        : text("shipments/api-injoignable");
  }

  return (
    <>
      <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
            {text("shipments/expeditions")}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {text("shipments/creez-recherchez-et-faites-avancer-les-colis-d")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
        <Link href="/admin/scan" className={ghost}>
          <IconScan className="size-5" />
          {text("scan/titre")}
        </Link>
        <PrintLink href="/admin/rapport/colis" params={{ status, search, agency, country }}>
          {text("impression/imprimer")}
        </PrintLink>
        {canCreate && (
          <Link
            href="/admin/shipments/new"
            className="rounded-xl bg-brand px-4 py-2.5 text-center text-sm font-semibold transition-colors hover:bg-brand-dark"
          >
            {text("shipments/nouvelle-expedition")}
          </Link>
        )}
        </div>
      </div>

      <form
        action="/admin/shipments"
        className="mt-5 flex flex-col gap-2 sm:flex-row sm:items-center"
      >
        <input
          name="search"
          defaultValue={search}
          placeholder={text("shipments/numero-contenu-client")}
          className="h-11 min-h-11 flex-1 rounded-xl border border-line bg-surface px-4 text-sm outline-none focus:border-brand focus:ring-4 focus:ring-brand/15"
        />
        {status && <input type="hidden" name="status" value={status} />}
        {agency && <input type="hidden" name="agency" value={agency} />}
        {country && <input type="hidden" name="country" value={country} />}
        <div className="flex gap-2">
          <button
            type="submit"
            className="h-11 min-h-11 flex-1 rounded-xl bg-brand px-5 text-sm font-semibold hover:bg-brand-dark sm:flex-none"
          >
            {text("shipments/rechercher")}
          </button>
          {(search || status || agency || country) && (
            <Link
              href="/admin/shipments"
              className="grid h-11 place-items-center rounded-xl border border-line bg-surface px-4 text-sm"
            >
              {text("shipments/reinitialiser")}
            </Link>
          )}
        </div>
      </form>

      <div className="-mx-4 mt-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
        {FILTERS.map((filter) => {
          const active = filter.value === status;
          const query = new URLSearchParams();
          if (filter.value) query.set("status", filter.value);
          if (search) query.set("search", search);
          return (
            <Link
              key={filter.value || "all"}
              href={`/admin/shipments${query.size ? `?${query}` : ""}`}
              className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? "bg-brand"
                  : "border border-line bg-surface text-muted hover:border-brand hover:text-brand-dark"
              }`}
            >
              {filterLabel(filter.label)}
            </Link>
          );
        })}
      </div>

      {error && (
        <div role="alert" className="mt-6 rounded-xl border border-rose-500/30 bg-rose-500/15 p-4 text-sm text-rose-300">
          {error}
        </div>
      )}

      {result && (
        <>
          <p className="mt-5 flex flex-wrap items-center gap-2 text-xs text-muted">
            {result.meta.total}{" "}
            {result.meta.total > 1
              ? text("shipments/expeditions-singulier")
              : text("shipments/expedition-singulier")}
            {agency && (
              <span className="rounded-full bg-brand/10 px-2 py-0.5 font-medium text-brand-dark">
                {text("shipments/filtre-agence-actif")}
              </span>
            )}
            {country && (
              <span className="inline-flex items-center gap-1 rounded-full bg-brand/10 px-2 py-0.5 font-medium text-brand-dark">
                <span aria-hidden>{flag(country)}</span>
                {countryName(country)}
              </span>
            )}
          </p>

          {result.data.length === 0 ? (
            <div className="mt-3 rounded-xl border border-dashed border-line bg-surface p-10 text-center text-sm text-muted">
              {text("shipments/aucune-expedition-ne-correspond-a-ces-criteres")}
            </div>
          ) : (
            <>
              {/* Ordinateur / tablette : tableau */}
              <div className="mt-3 hidden overflow-x-auto rounded-xl border border-line bg-surface md:block">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-line text-xs text-muted">
                    <tr>
                      <th className="px-4 py-2.5 font-medium">{text("shipments/numero")}</th>
                      <th className="px-3 py-2.5 font-medium">{text("shipments/trajet")}</th>
                      <th className="hidden px-3 py-2.5 font-medium lg:table-cell">
                        {text("shipments/expediteur")}
                      </th>
                      <th className="px-3 py-2.5 font-medium">{text("shipments/destinataire")}</th>
                      <th className="px-3 py-2.5 font-medium">{text("shipments/statut")}</th>
                      <th className="hidden px-3 py-2.5 font-medium xl:table-cell">
                        {text("shipments/paiement")}
                      </th>
                      <th className="px-3 py-2.5 font-medium">{text("shipments/prix")}</th>
                      <th className="hidden px-3 py-2.5 font-medium xl:table-cell">
                        {text("shipments/creee")}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {result.data.map((shipment) => (
                      <tr key={shipment.id} className="hover:bg-black/[0.015]">
                        <td className="px-4 py-3">
                          <Link
                            href={`/admin/shipments/${shipment.id}`}
                            className="font-mono text-xs font-semibold text-brand hover:underline"
                          >
                            {shipment.trackingNumber}
                          </Link>
                          <div className="mt-0.5 flex items-center gap-1.5">
                            <span
                              aria-hidden
                              title={
                                getCountry(shipment.destinationCountry)?.name
                              }
                            >
                              {flag(shipment.destinationCountry)}
                            </span>
                            <PriorityBadge priority={shipment.priority} />
                            <span className="truncate text-[13px] text-muted">
                              {shipment.description ?? "—"}
                            </span>
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 text-xs">
                          {route(shipment)}
                        </td>
                        <td className="hidden px-3 py-3 text-xs lg:table-cell">
                          {shipment.sender?.fullName ?? "—"}
                        </td>
                        <td className="px-3 py-3 text-xs">
                          <p>{shipment.recipient?.fullName ?? "—"}</p>
                          <p className="text-muted">
                            {shipment.recipient?.phone ?? "—"}
                          </p>
                        </td>
                        <td className="px-3 py-3">
                          <StatusBadge status={shipment.status} />
                        </td>
                        <td className="hidden px-3 py-3 xl:table-cell">
                          <PaymentBadge status={shipment.paymentStatus} />
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 text-xs">
                          {formatMoney(shipment.price, shipment.currency)}
                        </td>
                        <td className="hidden whitespace-nowrap px-3 py-3 text-xs text-muted xl:table-cell">
                          {formatDate(shipment.createdAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Téléphone : cartes */}
              <ul className="mt-3 space-y-2 md:hidden">
                {result.data.map((shipment) => (
                  <li key={shipment.id}>
                    <Link
                      href={`/admin/shipments/${shipment.id}`}
                      className="block rounded-xl border border-line bg-surface p-4"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-mono text-xs font-semibold text-brand">
                            {shipment.trackingNumber}
                          </p>
                          <p className="mt-0.5 truncate text-sm">
                            {shipment.description ?? "—"}
                          </p>
                        </div>
                        <StatusBadge status={shipment.status} />
                      </div>
                      <div className="mt-3 flex items-center justify-between gap-3 border-t border-line pt-2.5 text-[13px] text-muted">
                        <span className="truncate">{route(shipment)}</span>
                        <span className="shrink-0">
                          {shipment.recipient?.fullName ?? "—"}
                        </span>
                        <span className="shrink-0 font-medium text-foreground">
                          {formatMoney(shipment.price, shipment.currency)}
                        </span>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}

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
      href={`/admin/shipments?${query}`}
      className="rounded-lg border border-line bg-surface px-3 py-1.5 transition-colors hover:border-brand hover:text-brand-dark"
    >
      Page {page}
    </Link>
  );
}

function route(shipment: {
  originCity?: string | null;
  destinationCity?: string | null;
  originCountry?: string;
  destinationCountry?: string;
  originAgency: { city: string } | null;
  destinationAgency: { city: string } | null;
}): string {
  const from = shipment.originCity ?? shipment.originAgency?.city;
  const to = shipment.destinationCity ?? shipment.destinationAgency?.city;
  const fromCountry = shipment.originCountry;
  const toCountry = shipment.destinationCountry;

  const label = (city: string | null | undefined, code?: string) => {
    if (!city) return code ? countryName(code) : null;
    if (code && code !== "CD") return `${city} (${code})`;
    return city;
  };

  const fromLabel = label(from, fromCountry);
  const toLabel = label(to, toCountry);
  if (fromLabel && toLabel) return `${fromLabel} → ${toLabel}`;
  return fromLabel ?? toLabel ?? "—";
}

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}
