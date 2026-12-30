import Link from "next/link";
import { notFound } from "next/navigation";
import {
  countryName,
  effectivePermissions,
  PERMISSION_LABELS,
  type Permission,
} from "@mb/shared";
import { flag } from "@/lib/flag";
import { currentDictionary } from "@/lib/i18n/server";
import { StatusBadge } from "@/components/status-badge";
import {
  formatDate,
  formatRelative,
  getProfile,
  getTeamMember,
  listAgencies,
  listShipments,
} from "@/lib/api";
import { readSession } from "@/lib/server-api";
import {
  ApiErrorPanel,
  describeApiProblem,
  type AdminApiProblem,
} from "@/components/admin-api-error";
import { MemberEditor } from "./member-editor";
import { MemberIdentity } from "./member-identity";
import { adminText } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";

export const instant = false;

export default async function MemberDetail({
  params,
}: PageProps<"/admin/team/[id]">) {
  const text = adminText(await currentLocale());
  const { t } = await currentDictionary();

  const { id } = await params;
  const session = await readSession();

  let member: Awaited<ReturnType<typeof getTeamMember>> | null = null;
  let agencies: Awaited<ReturnType<typeof listAgencies>> | null = null;
  let assigned: Awaited<ReturnType<typeof listShipments>> | null = null;
  let problem: AdminApiProblem | null = null;
  let canManage = false;
  let isSelf = false;

  try {
    member = await getTeamMember(id, session);
    if (member) {
      const [allAgencies, shipments, profile] = await Promise.all([
        listAgencies({ pageSize: 100 }, session),
        listShipments({ courierId: id, pageSize: 50 }, session).catch(
          () => null,
        ),
        getProfile(session).catch(() => null),
      ]);
      agencies = allAgencies;
      assigned = shipments;
      canManage = profile?.canManageStaff === true;
      isSelf = profile?.memberId === member.id;
    }
  } catch (cause) {
    problem = await describeApiProblem(cause);
  }

  if (!member) {
    if (!problem) notFound();

    return (
      <>
        <Link
          href="/admin/team"
          className="text-sm text-muted hover:text-foreground"
        >
          {text("team-[id]/equipe")}
        </Link>
        <ApiErrorPanel problem={problem} />
      </>
    );
  }

  const permissions = effectivePermissions(member.role, member.permissions);
  const extra = member.permissions.filter(
    (permission) =>
      !effectivePermissions(member.role, []).includes(permission as Permission),
  );

  return (
    <>
      <Link
        href="/admin/team"
        className="text-sm text-muted transition-colors hover:text-foreground"
      >
        {text("team-[id]/equipe")}
      </Link>

      <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="grid size-12 place-items-center rounded-full bg-brand/10 text-sm font-bold text-brand-dark">
            {member.fullName
              .split(/\s+/)
              .slice(0, 2)
              .map((part) => part[0])
              .join("")}
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
                {member.fullName}
              </h1>
              <span className="rounded-full bg-brand/10 px-2 py-0.5 text-[13px] font-medium text-brand-dark">
                {t.admin.roles[member.role]}
              </span>
              <span
                className={`rounded-full px-2 py-0.5 text-[13px] font-medium ${
                  member.isActive
                    ? "bg-emerald-500/15 text-emerald-300"
                    : "bg-surface-2 text-muted"
                }`}
              >
                {member.isActive ? "Actif" : "Suspendu"}
              </span>
            </div>
            <p className="text-sm text-muted">{member.email}</p>
            <p className="text-xs text-muted">
              {member.phone ?? "—"} ·{" "}
              {member.agency
                ? `${member.agency.code} — ${member.agency.city}`
                : "Sans agence"}{" "}
              · {formatRelative(member.lastConnectionAt)}
            </p>
          </div>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          label="Pays de travail"
          value={String(member.countries.length || "Tous")}
        />
        <Stat label="Permissions" value={String(permissions.length)} />
        <Stat
          label={text("team-[id]/colis-affectes")}
          value={String(assigned?.meta.total ?? 0)}
        />
        <Stat label="Membre depuis" value={formatDate(member.createdAt)} />
      </div>

      <div className="mt-6 grid gap-4 xl:grid-cols-[0.9fr_1.1fr]">
        <div className="space-y-4">
          {canManage ? (
            <MemberEditor member={member} agencies={agencies?.data ?? []} />
          ) : (
            <section className="rounded-xl border border-line bg-surface p-5">
              <h2 className="text-base normal-case">{text("team/super-titre")}</h2>
              <p className="mt-1 text-sm leading-relaxed text-muted">
                {text("team/super-texte")}
              </p>
            </section>
          )}
          <MemberIdentity member={member} canManage={canManage} isSelf={isSelf} />
        </div>

        <div className="space-y-4">
          <section className="rounded-xl border border-line bg-surface p-5">
            <h2 className="text-sm font-semibold">{text("team-[id]/couverture-geographique")}</h2>
            {member.countries.length === 0 ? (
              <p className="mt-2 text-sm text-muted">
                Aucun pays limité : ce membre peut travailler sur{" "}
                <strong>{text("team-[id]/tous-les-pays")}</strong>.
              </p>
            ) : (
              <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
                {member.countries.map((code) => (
                  <li
                    key={code}
                    className="flex items-center gap-2 rounded-lg bg-black/[0.03] px-2.5 py-1.5 text-xs"
                  >
                    <span aria-hidden>{flag(code)}</span>
                    {countryName(code)}
                    <span className="ml-auto font-mono text-xs text-muted">
                      {code}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-xl border border-line bg-surface p-5">
            <h2 className="text-sm font-semibold">Permissions effectives</h2>
            <ul className="mt-3 space-y-1.5">
              {permissions.map((permission) => (
                <li
                  key={permission}
                  className="flex items-center justify-between gap-2 text-xs"
                >
                  <span>{PERMISSION_LABELS[permission]}</span>
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-xs ${
                      extra.includes(permission)
                        ? "bg-violet-50 text-violet-700"
                        : "bg-black/[0.04] text-muted"
                    }`}
                  >
                    {extra.includes(permission) ? text("team-[id]/accordee") : text("team-[id]/role")}
                  </span>
                </li>
              ))}
            </ul>
          </section>

          {assigned && assigned.data.length > 0 && (
            <section className="rounded-xl border border-line bg-surface">
              <div className="border-b border-line px-5 py-3">
                <h2 className="text-sm font-semibold">
                  Colis affectés ({assigned.meta.total})
                </h2>
              </div>
              <ul className="divide-y divide-line">
                {assigned.data.slice(0, 8).map((shipment) => (
                  <li key={shipment.id}>
                    <Link
                      href={`/admin/shipments/${shipment.id}`}
                      className="flex items-center justify-between gap-3 px-5 py-2.5 hover:bg-black/[0.015]"
                    >
                      <div>
                        <p className="font-mono text-xs font-semibold text-brand">
                          {shipment.trackingNumber}
                        </p>
                        <p className="text-[13px] text-muted">
                          {shipment.originCity ?? "—"} →{" "}
                          {shipment.destinationCity ?? "—"}
                        </p>
                      </div>
                      <StatusBadge status={shipment.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-line bg-surface p-4">
      <p className="text-[13px] text-muted">{label}</p>
      <p className="mt-1 truncate text-sm font-semibold sm:text-base">
        {value}
      </p>
    </div>
  );
}
