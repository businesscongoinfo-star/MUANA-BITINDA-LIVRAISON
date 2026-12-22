import Link from "next/link";
import { StatusBadge } from "@/components/status-badge";
import { countryName } from "@mb/shared";
import { flag } from "@/lib/flag";
import {
  ApiError,
  formatDate,
  formatMoney,
  getStats,
  getTeamOverview,
  listShipments,
  STATUS_LABELS,
  type ShipmentStatus,
  type Stats,
} from "@/lib/api";
import { readSession } from "@/lib/server-api";
import { getProfile, type Profile } from "@/lib/api";
import { adminText } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";

export const instant = false;

const PIPELINE: ShipmentStatus[] = [
  "PENDING",
  "CONFIRMED",
  "PICKED_UP",
  "IN_TRANSIT",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
];

export default async function AdminDashboard() {
  const text = adminText(await currentLocale());
  let stats: Stats | null = null;
  let recent: Awaited<ReturnType<typeof listShipments>> | null = null;
  let team: Awaited<ReturnType<typeof getTeamOverview>> | null = null;
  let profile: Profile | null = null;
  let error: string | null = null;

  try {
    const session = await readSession();
    // Le rôle décide de la lecture du tableau de bord : les chiffres affichés
    // sont déjà restreints par l'API, l'interface ne fait que choisir l'angle.
    profile = await getProfile(session).catch(() => null);
    [stats, recent, team] = await Promise.all([
      getStats(session),
      listShipments({ pageSize: 8 }, session),
      getTeamOverview(session).catch(() => null),
    ]);
  } catch (cause) {
    error =
      cause instanceof ApiError
        ? `L'API a répondu ${cause.status} : ${cause.message}`
        : "Impossible de joindre l'API.";
  }

  const role = profile?.role ?? null;

  /** Angle de lecture propre à chaque métier (les chiffres sont déjà filtrés). */
  const VIEWS: Record<
    string,
    { title: string; subtitle: string; hints: [string, string, string, string] }
  > = {
    ADMIN: {
      title: text("./tableau-de-bord"),
      subtitle: text("./vue-d-ensemble-des-operations-et-acces-rapides"),
      hints: [text("./au-total"), text("./a-traiter"), text("./terminees"), text("./hors-annulees")],
    },
    MANAGER: {
      title: text("./tableau-de-bord"),
      subtitle:
        text("./pilotage-des-expeditions-et-de-l-equipe-sur-vo"),
      hints: [text("./sur-vos-pays"), text("./a-traiter"), text("./terminees"), text("./sur-vos-pays")],
    },
    AGENT: {
      title: text("./mon-agence"),
      subtitle:
        text("./les-colis-de-votre-agence-et-ceux-que-vous-ave"),
      hints: [text("./dans-votre-perimetre"), text("./a-faire-avancer"), text("./livres"), text("./recettes-suivies")],
    },
    COURIER: {
      title: text("./mes-livraisons"),
      subtitle: text("./les-colis-qui-vous-sont-affectes-a-livrer-et-a"),
      hints: [text("./affectes"), text("./en-cours"), text("./livres"), text("./valeur-suivie")],
    },
  };

  const view = VIEWS[role ?? "ADMIN"] ?? VIEWS.ADMIN;

  // Un livreur n'enregistre pas d'expédition : son bouton principal serait un
  // cul-de-sac (l'API refuserait la création).
  const canCreate = (profile?.effectivePermissions ?? []).includes(
    "shipments.create",
  );

  const cards = stats
    ? [
        { label: text("./expeditions"), value: String(stats.total), hint: view.hints[0] },
        { label: text("./en-cours"), value: String(stats.active), hint: view.hints[1] },
        {
          label: text("./livrees"),
          value: String(stats.delivered),
          hint: view.hints[2],
        },
        {
          label: text("./recettes"),
          value: formatMoney(stats.revenue),
          hint: view.hints[3],
        },
      ]
    : [];

  return (
    <>
      <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
            {view.title}
          </h1>
          <p className="mt-1 text-sm text-muted">{view.subtitle}</p>
        </div>
        <div className="flex gap-2">
          {canCreate && (
            <Link
              href="/admin/shipments/new"
              className="flex-1 rounded-xl bg-brand px-4 py-2.5 text-center text-sm font-semibold transition-colors hover:bg-brand-dark sm:flex-none"
            >
              {text("./nouvelle-expedition")}
            </Link>
          )}
          <Link
            href="/admin/shipments"
            className="flex-1 rounded-xl border border-line bg-surface px-4 py-2.5 text-center text-sm font-semibold transition-colors hover:border-brand sm:flex-none"
          >
            {text("./expeditions")}
          </Link>
        </div>
      </div>

      {error && (
        <div className="mt-6 rounded-xl border border-rose-500/30 bg-rose-500/15 p-4 text-sm text-rose-300">
          {error}
        </div>
      )}

      <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cards.map((card) => (
          <div
            key={card.label}
            className="rounded-xl border border-line bg-surface p-4 sm:p-5"
          >
            <p className="text-xs uppercase tracking-wider text-muted">
              {card.label}
            </p>
            <p className="mt-1.5 text-xl font-semibold tabular-nums sm:text-2xl">
              {card.value}
            </p>
            <p className="text-xs text-muted">{card.hint}</p>
          </div>
        ))}
      </div>

      {stats && (
        <section className="mt-6 grid gap-4 lg:grid-cols-[1.35fr_0.65fr]">
          <div className="rounded-xl border border-line bg-surface p-5">
            <h2 className="text-sm font-semibold">{text("./repartition-par-statut")}</h2>
            <div className="mt-4 space-y-2.5">
              {PIPELINE.concat(["RETURNED", "CANCELLED"]).map((status) => {
                const count = stats.byStatus[status] ?? 0;
                const percent = stats.total
                  ? Math.round((count / stats.total) * 100)
                  : 0;
                return (
                  <div key={status} className="flex items-center gap-3">
                    <span className="w-24 shrink-0 text-xs text-muted sm:w-32">
                      {STATUS_LABELS[status]}
                    </span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-black/[0.06]">
                      <div
                        className="h-full rounded-full bg-brand"
                        style={{ width: `${percent}%` }}
                      />
                    </div>
                    <span className="w-14 shrink-0 text-right text-xs tabular-nums text-muted sm:w-16">
                      {count} · {percent}%
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="space-y-3">
            <Link
              href="/admin/customers"
              className="block rounded-xl border border-line bg-surface p-5 transition-shadow hover:shadow-sm"
            >
              <p className="text-xs uppercase tracking-wider text-muted">
                Clients
              </p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">
                {stats.customers}
              </p>
              <p className="text-xs text-brand">{text("./gerer-les-clients")}</p>
            </Link>
            <Link
              href="/admin/team"
              className="block rounded-xl border border-line bg-surface p-5 transition-shadow hover:shadow-sm"
            >
              <p className="text-xs uppercase tracking-wider text-muted">
                {text("./equipe")}
              </p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">
                {team?.total ?? 0}
              </p>
              <p className="text-xs text-brand">{text("./roles-et-pays")}</p>
            </Link>
            <Link
              href="/admin/agencies"
              className="block rounded-xl border border-line bg-surface p-5 transition-shadow hover:shadow-sm"
            >
              <p className="text-xs uppercase tracking-wider text-muted">
                Agences
              </p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">
                {stats.agencies}
              </p>
              <p className="text-xs text-brand">{text("./voir-le-reseau")}</p>
            </Link>
          </div>
        </section>
      )}

      {stats?.byCountry && stats.byCountry.length > 0 && (
        <section className="mt-6 rounded-xl border border-line bg-surface p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">{text("./destinations-par-pays")}</h2>
            <Link
              href="/admin/shipments"
              className="text-xs font-semibold text-brand hover:text-brand-dark"
            >
              {text("./filtrer-les-expeditions")}
            </Link>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {stats.byCountry.map(({ code, count }) => {
              const percent = stats.total
                ? Math.round((count / stats.total) * 100)
                : 0;
              return (
                <Link
                  key={code}
                  href={`/admin/shipments?country=${code}`}
                  className="flex items-center gap-2 rounded-xl border border-line px-3 py-2 text-xs transition-colors hover:border-brand"
                >
                  <span aria-hidden className="text-base leading-none">
                    {flag(code)}
                  </span>
                  <span className="font-medium">{countryName(code)}</span>
                  <span className="text-muted">
                    {count} · {percent}%
                  </span>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {recent && (
        <section className="mt-6 rounded-xl border border-line bg-surface">
          <div className="flex items-center justify-between border-b border-line px-5 py-3">
            <h2 className="text-sm font-semibold">{text("./dernieres-expeditions")}</h2>
            <Link
              href="/admin/shipments"
              className="text-xs font-semibold text-brand hover:text-brand-dark"
            >
              Tout voir →
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase tracking-wider text-muted">
                <tr>
                  <th className="px-4 py-2 font-medium sm:px-5">{text("./numero")}</th>
                  <th className="px-3 py-2 font-medium">Destinataire</th>
                  <th className="px-3 py-2 font-medium">{text("boutique/statut")}</th>
                  <th className="hidden px-3 py-2 font-medium sm:table-cell">
                    Prix
                  </th>
                  <th className="hidden px-3 py-2 font-medium md:table-cell">
                    {text("./creee")}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {recent.data.map((shipment) => (
                  <tr key={shipment.id} className="hover:bg-black/[0.015]">
                    <td className="px-4 py-3 sm:px-5">
                      <Link
                        href={`/admin/shipments/${shipment.id}`}
                        className="font-mono text-xs font-semibold text-brand hover:underline"
                      >
                        {shipment.trackingNumber}
                      </Link>
                      <p className="text-xs text-muted">
                        {shipment.description ?? "—"}
                      </p>
                    </td>
                    <td className="px-3 py-3">
                      <p className="text-sm">
                        {shipment.recipient?.fullName ?? "—"}
                      </p>
                      <p className="text-xs text-muted">
                        {shipment.recipient?.phone ?? "—"}
                      </p>
                    </td>
                    <td className="px-3 py-3">
                      <StatusBadge status={shipment.status} />
                    </td>
                    <td className="hidden px-3 py-3 text-xs sm:table-cell">
                      {formatMoney(shipment.price, shipment.currency)}
                    </td>
                    <td className="hidden px-3 py-3 text-xs text-muted md:table-cell">
                      {formatDate(shipment.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
