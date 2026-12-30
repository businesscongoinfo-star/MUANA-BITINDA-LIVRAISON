import Link from "next/link";
import { countryName } from "@mb/shared";
import { getProfile, listAgencies, listShipments, listTeam } from "@/lib/api";
import { groupStaff, loadWholeTeam, type Staffing } from "./staffing";
import { readSession } from "@/lib/server-api";
import {
  ApiErrorPanel,
  describeApiProblem,
  type AdminApiProblem,
} from "@/components/admin-api-error";
import { flag } from "@/lib/flag";
import { AgencyForm } from "./agency-form";
import { AgencyManagerNomination } from "./agency-manager-nomination";
import { AgencyStaffRoster } from "./agency-staff-roster";

/** Premier élément d'un paramètre de recherche pouvant être un tableau. */
function first(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}
import { AgencyManager } from "./agency-manager";
import { adminText } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";

export const instant = false;

export default async function AdminAgencies({
  searchParams,
}: {
  searchParams: Promise<{ supprimee?: string | string[] }>;
}) {
  const text = adminText(await currentLocale());
  const session = await readSession();
  const params = await searchParams;
  const removed = first(params.supprimee);

  let agencies: Awaited<ReturnType<typeof listAgencies>> | null = null;
  let shipments: Awaited<ReturnType<typeof listShipments>> | null = null;
  let team: Awaited<ReturnType<typeof listTeam>> | null = null;
  let staffing: Staffing | null = null;
  let problem: AdminApiProblem | null = null;
  let canManageStaff = false;

  try {
    [agencies, shipments, team, staffing, canManageStaff] = await Promise.all([
      listAgencies({ pageSize: 100 }, session),
      listShipments({ pageSize: 100 }, session).catch(() => null),
      listTeam({}, session).catch(() => null),
      // L'effectif de chaque dépôt, toutes pages confondues : une agence
      // récente n'apparaît qu'au-delà de la première page d'équipe.
      loadWholeTeam(session)
        .then((members) => groupStaff(members))
        .catch(() => null),
      getProfile(session).then(
        (profile) => profile.canManageStaff === true,
        () => false,
      ),
    ]);
  } catch (cause) {
    problem = await describeApiProblem(cause);
  }

  if (!agencies || problem) {
    return (
      <>
        <div>
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
            Agences
          </h1>
          <p className="mt-1 text-sm text-muted">
            {text("agencies/reseau-de-depots-et-volume-traite-par-ville")}
          </p>
        </div>
        {problem && <ApiErrorPanel problem={problem} />}
      </>
    );
  }

  const items = shipments?.data ?? [];
  const members = team?.data ?? [];

  /** Responsables (rôle MANAGER, actifs) rattachés à une agence. */
  const managerOf = (agencyId: string) =>
    members.filter(
      (member) =>
        member.agencyId === agencyId &&
        member.isActive &&
        (member.role === "MANAGER" || member.role === "ADMIN"),
    );

  /**
   * Fiches proposables comme responsable : agents actifs **sans affectation**.
   *
   * On ne propose pas les membres déjà rattachés à un autre dépôt : les
   * déplacer en silence priverait ce dépôt de son responsable.
   */
  const candidates = members
    .filter((member) => member.isActive && !member.agencyId)
    .map((member) => ({
      id: member.id,
      fullName: member.fullName,
      email: member.email,
    }));

  return (
    <>
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
            Agences
          </h1>
          <p className="mt-1 text-sm text-muted">
            {text("agencies/reseau-de-depots-et-volume-traite-par-ville")}
          </p>
        </div>
        <div className="rounded-xl border border-line bg-surface px-4 py-2 text-sm">
          <span className="text-muted">{text("comm/total")}</span>{" "}
          <span className="font-semibold tabular-nums">
            {agencies.meta.total}
          </span>
          <span className="text-muted"> agences</span>
        </div>
      </div>

      {/* Confirmation de suppression : la carte concernée a disparu, le
          message doit donc vivre hors d'elle. */}
      {removed && (
        <div className="mt-6 rounded-xl border border-emerald-500/30 bg-emerald-500/15 p-4 text-sm text-emerald-200">
          <p className="font-semibold">
            {text("agencies/removed").replace("{name}", removed)}
          </p>
          <p className="mt-1 text-[13px] leading-relaxed">
            {text("agencies/colis-citent")}
            <Link href="/admin/history" className="font-medium underline">
              {text("agencies/historique")}
            </Link>{" "}
            {text("agencies/avec-le-nom")}
          </p>
        </div>
      )}

      <div className="mt-6 grid gap-5 xl:grid-cols-[1.4fr_0.9fr]">
        <div className="space-y-3">
          {agencies.data.length === 0 && (
            <div className="rounded-xl border border-dashed border-line bg-surface p-8 text-center text-sm text-muted">
              {text("agencies/aucune-agence-dans-votre-perimetre-pour-le-mom")}
            </div>
          )}

          {agencies.data.map((agency) => {
            const outbound = items.filter(
              (s) => s.originAgency?.id === agency.id,
            );
            const inbound = items.filter(
              (s) => s.destinationAgency?.id === agency.id,
            );
            const outgoing = outbound.length;
            const incoming = inbound.length;
            // Un colis interne (même agence au départ et à l'arrivée) ne
            // compte qu'une fois dans le volume total.
            const total = new Set([
              ...outbound.map((s) => s.id),
              ...inbound.map((s) => s.id),
            ]).size;

            return (
              <div
                key={agency.id}
                className="rounded-xl border border-line bg-surface p-4 sm:p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="grid size-10 place-items-center rounded-xl bg-brand/10 font-mono text-sm font-bold text-brand-dark">
                      {agency.code}
                    </span>
                    <div>
                      <p className="text-sm font-semibold">{agency.name}</p>
                      <p className="text-xs text-muted">
                        <span aria-hidden>{flag(agency.country)} </span>
                        {agency.city}
                        {agency.country
                          ? ` · ${countryName(agency.country)}`
                          : ""}
                        {agency.address ? ` · ${agency.address}` : ""}
                      </p>
                      {(() => {
                        const managers = managerOf(agency.id);
                        if (managers.length === 0) {
                          return (
                            <p className="mt-1 text-[13px] text-amber-300">
                              {text("agencies/aucun-responsable-personne-ne-gere-encore-cett")}
                            </p>
                          );
                        }
                        return (
                          <p className="mt-1 text-[13px] text-muted">
                            Responsable :{" "}
                            <Link
                              href={`/admin/team/${managers[0].id}`}
                              className="font-medium text-brand hover:underline"
                            >
                              {managers[0].fullName}
                            </Link>{" "}
                            · {managers[0].email}
                            {managers.length > 1
                              ? ` (+${managers.length - 1})`
                              : ""}
                          </p>
                        );
                      })()}
                    </div>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[13px] font-medium ${
                      agency.isActive
                        ? "bg-emerald-500/15 text-emerald-300"
                        : "bg-surface-2 text-muted"
                    }`}
                  >
                    {agency.isActive ? "Ouverte" : text("agencies/fermee")}
                  </span>
                </div>

                <div className="mt-4 grid grid-cols-3 gap-3 border-t border-line pt-3 text-center">
                  <div>
                    <p className="text-lg font-semibold tabular-nums">
                      {outgoing}
                    </p>
                    <p className="text-[13px] text-muted">
                      {text("agencies/departs")}
                    </p>
                  </div>
                  <div>
                    <p className="text-lg font-semibold tabular-nums">
                      {incoming}
                    </p>
                    <p className="text-[13px] text-muted">
                      {text("agencies/arrivees")}
                    </p>
                  </div>
                  <div>
                    <p className="text-lg font-semibold tabular-nums">
                      {total}
                    </p>
                    <p className="text-[13px] text-muted">
                      Total
                    </p>
                  </div>
                </div>

                <div className="mt-3 flex gap-3 text-xs">
                  {agency.phone && (
                    <span className="text-muted">{agency.phone}</span>
                  )}
                  <Link
                    href={`/admin/shipments?agency=${agency.id}`}
                    className="ml-auto font-medium text-brand hover:underline"
                  >
                    {text("agencies/voir-les-expeditions")}
                  </Link>
                </div>

                {/* Qui y travaille : un dépôt sans agent n'enregistre aucun
                    colis, et rien ne le signalait. */}
                <AgencyStaffRoster
                  agencyId={agency.id}
                  agencyName={agency.name}
                  staff={staffing?.[agency.id] ?? []}
                  candidates={candidates}
                />

                {/* Nommer le responsable : une agence sans responsable ne peut
                    enregistrer aucun colis, et il fallait jusqu'ici la recréer. */}
                <AgencyManagerNomination
                  canManage={canManageStaff}
                  agencyId={agency.id}
                  agencyName={agency.name}
                  manager={managerOf(agency.id)[0] ?? null}
                  candidates={candidates}
                />

                {/* Renommer, déplacer, suspendre ou rouvrir : sans quitter la
                    fiche, et sans effacer l'historique. */}
                <AgencyManager agency={agency} />
              </div>
            );
          })}
        </div>

        <AgencyForm canAddManager={canManageStaff} />
      </div>
    </>
  );
}
