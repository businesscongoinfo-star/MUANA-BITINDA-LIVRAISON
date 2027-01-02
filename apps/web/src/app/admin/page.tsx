import { redirect } from "next/navigation";
import { PrintLink } from "@/components/print-link";
import Link from "next/link";
import { StatusBadge } from "@/components/status-badge";
import { ActivityChart } from "@/components/dashboard/activity-chart";
import { BarList } from "@/components/dashboard/bar-list";
import { panelButton, panelGhost, ScenePanel } from "@/components/dashboard/scene-panel";
import { TodoList } from "@/components/dashboard/todo-list";
import { card, cardTitle } from "@/app/fournisseur/styles";
import { flag } from "@/lib/flag";
import {
  ApiError,
  formatMoney,
  getProfile,
  getStats,
  getTeamOverview,
  listShipments,
  type Profile,
  type ShipmentStatus,
  type Stats,
} from "@/lib/api";
import { dictionary, fill } from "@/lib/i18n";
import { adminText } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";
import { readSession } from "@/lib/server-api";
import { localeTag } from "@/lib/shop-format";

export const instant = false;

const PIPELINE: ShipmentStatus[] = [
  "PENDING",
  "CONFIRMED",
  "PICKED_UP",
  "IN_TRANSIT",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "RETURNED",
  "CANCELLED",
];

/** Au-delà, la liste des pays n'apprend plus rien : le reste est regroupé. */
const COUNTRIES_SHOWN = 6;

/** Réglages que l'administrateur cherche le plus souvent. */
const MANAGE = [
  ["/admin/plateforme", "tableau/gerer-identite"],
  ["/admin/integrations", "tableau/gerer-passerelles"],
  ["/admin/newsletter", "tableau/gerer-newsletter"],
  ["/admin/boutiques", "tableau/gerer-boutiques"],
  ["/admin/team", "tableau/gerer-equipe"],
] as const;

export default async function AdminDashboard() {
  const locale = await currentLocale();
  const text = adminText(locale);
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
        ? cause.message
        : text("tableau/panne");
  }

  const role = profile?.role ?? null;
  // Son tableau de bord est le centre moto : celui-ci ne montre que des colis.
  if (role === "MOTO_MANAGER") redirect("/admin/moto");

  /** Angle de lecture propre à chaque métier (les chiffres sont déjà filtrés). */
  const VIEWS: Record<
    string,
    { title: string; subtitle: string }
  > = {
    ADMIN: {
      title: text("./tableau-de-bord"),
      subtitle: text("./vue-d-ensemble-des-operations-et-acces-rapides"),
    },
    MANAGER: {
      title: text("./tableau-de-bord"),
      subtitle:
        text("./pilotage-des-expeditions-et-de-l-equipe-sur-vo"),
    },
    AGENT: {
      title: text("./mon-agence"),
      subtitle:
        text("./les-colis-de-votre-agence-et-ceux-que-vous-ave"),
    },
    COURIER: {
      title: text("./mes-livraisons"),
      subtitle: text("./les-colis-qui-vous-sont-affectes-a-livrer-et-a"),
    },
  };

  const view = VIEWS[role ?? "ADMIN"] ?? VIEWS.ADMIN;
  // Un livreur n'enregistre pas d'expédition : son bouton principal serait un
  // cul-de-sac (l'API refuserait la création).
  const canCreate = (profile?.effectivePermissions ?? []).includes("shipments.create");

  const tag = localeTag(locale);
  const number = new Intl.NumberFormat(tag);
  const percent = new Intl.NumberFormat(tag, {
    style: "percent",
    maximumFractionDigits: 0,
    signDisplay: "exceptZero",
  });
  const regions = new Intl.DisplayNames(tag, { type: "region", fallback: "code" });
  const statusLabel = dictionary(locale).status;
  const date = new Intl.DateTimeFormat(tag, { day: "numeric", month: "short", year: "numeric" });

  const recentPeriod = stats?.recent;
  const previous = stats?.previous;
  const evolution = (key: "created" | "delivered") =>
    recentPeriod && previous && previous[key] > 0
      ? fill(text("tableau/evolution"), {
          pct: percent.format((recentPeriod[key] - previous[key]) / previous[key]),
        })
      : text("tableau/30-jours");
  // Une devise par ligne : la plus forte en grand, les autres en dessous.
  const revenues = Object.entries(recentPeriod?.revenues ?? {}).sort((a, b) => b[1] - a[1]);
  const amount = ([currency, sum]: [string, number]) => formatMoney(sum, currency as never);

  const figures = stats
    ? [
        {
          label: text("tableau/enregistres"),
          value: number.format(recentPeriod?.created ?? stats.total),
          hint: evolution("created"),
        },
        {
          label: text("tableau/en-route"),
          value: number.format(stats.active),
          hint: text("tableau/aujourdhui"),
        },
        {
          label: text("tableau/livres"),
          value: number.format(recentPeriod?.delivered ?? stats.delivered),
          hint: evolution("delivered"),
        },
        {
          label: text("tableau/recettes"),
          value: revenues[0] ? amount(revenues[0]) : "—",
          hint: revenues.length > 1 ? revenues.slice(1).map(amount).join(", ") : text("tableau/30-jours"),
        },
      ]
    : [];

  const shipmentsBy = (status: ShipmentStatus) => `/admin/shipments?status=${status}`;
  const countries = stats?.byCountry ?? [];
  const others = countries.slice(COUNTRIES_SHOWN).reduce((sum, row) => sum + row.count, 0);

  return (
    <div className="space-y-6">
      <ScenePanel
        scene="port"
        title={view.title}
        intro={view.subtitle}
        figures={figures}
        actions={
          <>
            {canCreate && (
              <Link href="/admin/shipments/new" className={panelButton}>
                {text("./nouvelle-expedition")}
              </Link>
            )}
            <Link href="/admin/shipments" className={panelGhost}>
              {text("./expeditions")}
            </Link>
            <PrintLink href="/admin/rapport/activite" className={panelGhost}>
              {text("impression/activite")}
            </PrintLink>
          </>
        }
      />

      {error && (
        <p role="alert" className="rounded-xl bg-rose-500/15 p-4 text-[15px] text-danger">
          {error}
        </p>
      )}

      {stats && (
          <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <div className="space-y-6">
            {stats.daily && (
              <section className={`${card} p-5`}>
                <h2 className={`${cardTitle} mb-4`}>{text("tableau/activite")}</h2>
                <ActivityChart days={stats.daily} />
              </section>
            )}
            <section className={`${card} p-5`}>
              <h2 className={`${cardTitle} mb-3`}>{text("tableau/etapes")}</h2>
              <BarList
                className="gap-x-8 sm:grid-flow-col sm:grid-cols-2 sm:grid-rows-4"
                format={(count) => number.format(count)}
                bars={PIPELINE.map((status) => ({
                  key: status,
                  label: statusLabel[status],
                  count: stats.byStatus[status] ?? 0,
                  href: shipmentsBy(status),
                }))}
              />
            </section>
            </div>
            <div className="space-y-6">
            <section className={`${card} p-5`}>
              <h2 className={cardTitle}>{text("tableau/a-traiter")}</h2>
              <TodoList
                empty={text("tableau/rien")}
                items={[
                  {
                    label: text("tableau/retard"),
                    count: stats.late ?? 0,
                    href: "/admin/shipments",
                    urgent: true,
                  },
                  {
                    label: text("tableau/a-confirmer"),
                    count: stats.byStatus.PENDING ?? 0,
                    href: shipmentsBy("PENDING"),
                  },
                  {
                    label: text("tableau/a-livrer"),
                    count: stats.byStatus.OUT_FOR_DELIVERY ?? 0,
                    href: shipmentsBy("OUT_FOR_DELIVERY"),
                  },
                  {
                    label: text("tableau/retournes"),
                    count: stats.byStatus.RETURNED ?? 0,
                    href: shipmentsBy("RETURNED"),
                  },
                ]}
              />
            </section>
            {countries.length > 0 && (
              <section className={`${card} p-5`}>
                <h2 className={`${cardTitle} mb-3`}>{text("./destinations-par-pays")}</h2>
                <BarList
                  format={(count) => number.format(count)}
                  bars={[
                    ...countries.slice(0, COUNTRIES_SHOWN).map(({ code, count }) => ({
                      key: code,
                      label: (
                        <>
                          <span aria-hidden>{flag(code)}</span> {regions.of(code)}
                        </>
                      ),
                      count,
                      href: `/admin/shipments?country=${code}`,
                    })),
                    ...(others > 0
                      ? [{ key: "others", label: text("tableau/autres"), count: others }]
                      : []),
                  ]}
                />
              </section>
            )}
            {(role === "SUPER_ADMIN" || role === "ADMIN") && (
              <section className={`${card} p-5`}>
                <h2 className={cardTitle}>{text("tableau/gerer")}</h2>
                <ul className="mt-2 divide-y divide-line">
                  {MANAGE.filter(
                    // Seul un super administrateur ajoute du personnel.
                    ([href]) => href !== "/admin/team" || role === "SUPER_ADMIN",
                  ).map(([href, key]) => (
                    <li key={href}>
                      <Link
                        href={href}
                        className="flex min-h-12 items-center text-[15px] underline-offset-4 hover:underline"
                      >
                        {text(key)}
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            </div>
          </div>
      )}

      {recent && (
        <section className={card}>
          <div className="flex items-center justify-between gap-3 px-5 pt-5">
            <h2 className={cardTitle}>{text("./dernieres-expeditions")}</h2>
            <Link
              href="/admin/shipments"
              className="text-sm text-muted underline underline-offset-4 hover:text-foreground"
            >
              {text("tableau/tout-voir")}
            </Link>
          </div>
          {recent.data.length === 0 ? (
            <p className="px-5 pb-6 pt-3 text-[15px] text-muted">{text("tableau/aucun-colis")}</p>
          ) : (
            <table className="mt-3 w-full table-fixed text-left text-sm">
              <thead className="border-b border-line text-muted">
                <tr>
                  <th className="px-5 py-2 font-medium">{text("./numero")}</th>
                  <th className="hidden px-3 py-2 font-medium sm:table-cell">
                    {text("tableau/destinataire")}
                  </th>
                  <th className="w-36 px-3 py-2 font-medium">{text("boutique/statut")}</th>
                  <th className="hidden w-32 px-3 py-2 text-right font-medium lg:table-cell">
                    {text("tableau/prix")}
                  </th>
                  <th className="hidden w-32 px-5 py-2 text-right font-medium md:table-cell">
                    {text("./creee")}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {recent.data.map((shipment) => (
                  <tr key={shipment.id} className="hover:bg-surface-2">
                    <td className="px-5 py-3">
                      <Link
                        href={`/admin/shipments/${shipment.id}`}
                        className="block truncate font-semibold tabular-nums underline-offset-4 hover:underline"
                      >
                        {shipment.trackingNumber}
                      </Link>
                      <span className="block truncate text-[13px] text-muted">
                        {shipment.description ?? "—"}
                      </span>
                    </td>
                    <td className="hidden px-3 py-3 sm:table-cell">
                      <span className="block truncate">{shipment.recipient?.fullName ?? "—"}</span>
                      <span className="block truncate text-[13px] text-muted">
                        {shipment.recipient?.phone ?? "—"}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      <StatusBadge status={shipment.status} />
                    </td>
                    <td className="hidden px-3 py-3 text-right tabular-nums lg:table-cell">
                      {formatMoney(shipment.price, shipment.currency)}
                    </td>
                    <td className="hidden px-5 py-3 text-right text-muted md:table-cell">
                      {date.format(new Date(shipment.createdAt))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}

      {stats && (
        <nav aria-label={text("tableau/reseau")} className={`${card} grid divide-line sm:grid-cols-3 sm:divide-x`}>
          {(
            [
              ["/admin/customers", text("tableau/clients"), stats.customers],
              ["/admin/team", text("./equipe"), team?.total ?? 0],
              ["/admin/agencies", text("tableau/agences"), stats.agencies],
            ] as const
          ).map(([href, label, count]) => (
            <Link
              key={href}
              href={href}
              className="flex min-h-14 items-center justify-between gap-3 px-5 text-[15px] underline-offset-4 hover:underline"
            >
              {label}
              <span className="text-lg font-bold tabular-nums">{number.format(count)}</span>
            </Link>
          ))}
        </nav>
      )}
    </div>
  );
}
