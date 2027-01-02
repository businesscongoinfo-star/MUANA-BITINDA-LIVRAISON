import Link from "next/link";
import {
  ROLE_DESCRIPTIONS,
  countryName,
  effectivePermissions,
  ROLE_PERMISSIONS,
  type Role,
} from "@mb/shared";
import { STAFF_ROLE_OPTIONS } from "@/lib/roles";
import { currentDictionary } from "@/lib/i18n/server";
import { flag } from "@/lib/flag";
import {
  formatRelative,
  getProfile,
  getTeamOverview,
  listAgencies,
  listTeam,
  type TeamMember,
} from "@/lib/api";
import { readSession } from "@/lib/server-api";
import {
  ApiErrorPanel,
  describeApiProblem,
  type AdminApiProblem,
} from "@/components/admin-api-error";
import { card, ghost } from "@/app/fournisseur/styles";
import { motoTools } from "@/lib/moto/text";
import { Notice } from "@/app/fournisseur/ui";
import { MemberForm } from "./member-form";
import { adminText, type AdminTranslator } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";

export const instant = false;

/**
 * Rôles proposés à la création d'une fiche.
 *
 * On ne propose pas ici les rôles partenaires et clients : ils s'obtiennent en
 * ouvrant un compte client ou partenaire (vague « comptes clients »), pas
 * depuis l'écran Équipe. Les 19 rôles restent affectables sur une fiche
 * existante par l'API.
 */
const ROLES: Role[] = STAFF_ROLE_OPTIONS;

/**
 * Couleur de la pastille de rôle.
 *
 * Les 19 rôles sont regroupés par famille (direction, pilotage, opérations,
 * externes) plutôt que coloriés un par un : la lecture reste possible quand on
 * ajoute un métier. `Record<string, …>` évite d'oublier une clé au prochain
 * rôle.
 */
const ROLE_STYLES: Record<string, string> = {
  SUPER_ADMIN: "bg-violet-50 text-violet-700 ring-violet-200",
  ADMIN: "bg-violet-50 text-violet-700 ring-violet-200",
  COUNTRY_ADMIN: "bg-violet-50 text-violet-700 ring-violet-200",
  MANAGER: "bg-blue-500/15 text-blue-300 ring-blue-200",
  LOGISTICS_MANAGER: "bg-blue-500/15 text-blue-300 ring-blue-200",
  IMPORT_EXPORT_MANAGER: "bg-blue-500/15 text-blue-300 ring-blue-200",
  WAREHOUSE_MANAGER: "bg-cyan-50 text-cyan-700 ring-cyan-200",
  DELIVERY_MANAGER: "bg-blue-500/15 text-blue-300 ring-blue-200",
  MOTO_MANAGER: "bg-blue-500/15 text-blue-300 ring-blue-200",
  FINANCE_MANAGER: "bg-emerald-500/15 text-emerald-300 ring-emerald-200",
  SALES_MANAGER: "bg-blue-500/15 text-blue-300 ring-blue-200",
  AGENT: "bg-teal-50 text-teal-700 ring-teal-200",
  TRACKING_AGENT: "bg-teal-50 text-teal-700 ring-teal-200",
  CUSTOMER_SERVICE: "bg-teal-50 text-teal-700 ring-teal-200",
  STOCK_KEEPER: "bg-cyan-50 text-cyan-700 ring-cyan-200",
  DRIVER: "bg-amber-500/15 text-amber-300 ring-amber-200",
  COURIER: "bg-amber-500/15 text-amber-300 ring-amber-200",
  PARTNER: "bg-surface-2 text-muted ring-slate-200",
  CUSTOMER_COMPANY: "bg-surface-2 text-muted ring-slate-200",
  CUSTOMER_INDIVIDUAL: "bg-surface-2 text-muted ring-slate-200",
};

export default async function AdminTeam({
  searchParams,
}: PageProps<"/admin/team">) {
  const locale = await currentLocale();
  const text = adminText(locale);
  const moto = motoTools(locale);
  const { t } = await currentDictionary();

  const params = await searchParams;
  const search = first(params.search) ?? "";
  const role = first(params.role) ?? "";
  const country = first(params.country) ?? "";
  // Par défaut : tout le monde, y compris les comptes suspendus et retirés —
  // c'est là qu'on les réactive. Le filtre sert à ne voir que les actifs.
  const activeOnly = first(params.active) === "1";

  const session = await readSession();

  let team: Awaited<ReturnType<typeof listTeam>> | null = null;
  let overview: Awaited<ReturnType<typeof getTeamOverview>> | null = null;
  let agencies: Awaited<ReturnType<typeof listAgencies>> | null = null;
  let problem: AdminApiProblem | null = null;

  // Les trois appels sont indépendants : un échec partiel (par exemple l'aperçu)
  // ne doit pas masquer la liste des membres, et inversement.
  const [teamResult, agenciesResult, overviewResult, profileResult] = await Promise.allSettled(
    [
      listTeam({ search, role, country, active: activeOnly }, session),
      listAgencies({ pageSize: 100 }, session),
      getTeamOverview(session),
      getProfile(session),
    ],
  );

  if (teamResult.status === "fulfilled") team = teamResult.value;
  if (agenciesResult.status === "fulfilled") agencies = agenciesResult.value;
  if (overviewResult.status === "fulfilled") overview = overviewResult.value;

  const profile = profileResult.status === "fulfilled" ? profileResult.value : null;
  const canAdd = profile?.canManageStaff === true;

  // La cause affichée est celle de la liste (le reste peut encore s'afficher).
  const failure =
    teamResult.status === "rejected"
      ? teamResult.reason
      : agenciesResult.status === "rejected"
        ? agenciesResult.reason
        : overviewResult.status === "rejected"
          ? overviewResult.reason
          : null;

  if (failure) problem = await describeApiProblem(failure);

  // Un écran partiel vaut mieux qu'un écran vide : si seule la liste échoue, le
  // formulaire d'ajout reste utilisable (avec la liste des agences).
  if (!agencies) {
    return (
      <>
        <div>
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
            {text("team/equipe")}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {text("team/roles-pays-de-travail-et-permissions-de-chaq")}
          </p>
        </div>
        {problem && <ApiErrorPanel problem={problem} />}
        {team && <TeamList text={text} team={team} roleLabels={t.admin.roles} />}
      </>
    );
  }

  return (
    <>
      <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
            {text("team/equipe")}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {text("team/roles-pays-de-travail-et-permissions-de-chaq")}
          </p>
        </div>
        <form action="/admin/team" className="flex gap-2">
          <input
            name="search"
            defaultValue={search}
            placeholder={text("team/nom-email-telephone")}
            className="h-10 w-full min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-brand focus:ring-4 focus:ring-brand/15 sm:w-56 sm:flex-none"
          />
          {role && <input type="hidden" name="role" value={role} />}
          {country && <input type="hidden" name="country" value={country} />}
          <label className="flex h-10 items-center gap-1.5 whitespace-nowrap rounded-xl border border-line bg-surface px-3 text-xs text-muted">
            <input
              type="checkbox"
              name="active"
              value="1"
              defaultChecked={activeOnly}
              className="size-4 rounded border-line"
            />
            Actifs
          </label>
          <button
            type="submit"
            className="h-10 shrink-0 rounded-xl bg-brand px-4 text-sm font-semibold hover:bg-brand-dark"
          >
            Chercher
          </button>
        </form>
      </div>

      {/* Effectif puis répartition par rôle.
          Une carte par rôle remplissait deux écrans de tuiles presque vides ;
          une rangée de pastilles donne la même information d'un seul regard. */}
      {overview && (
        <section className="mt-5 rounded-xl border border-line bg-surface">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-b border-line px-4 py-3">
            <div>
              <p className="text-[13px] text-muted">
                Effectif
              </p>
              <p className="text-xl font-semibold tabular-nums">
                {overview.total}
                <span className="ml-2 text-xs font-normal text-muted">
                  {overview.active} actifs
                </span>
              </p>
            </div>
            <div className="h-8 w-px bg-line" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="text-[13px] text-muted">
                {text("team/par-role")}
              </p>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {ROLES.filter((option) => (overview.byRole[option] ?? 0) > 0).map(
                  (option) => (
                    <Link
                      key={option}
                      href={`/admin/team?role=${option}`}
                      className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[13px] font-medium ring-1 ring-inset transition-colors ${
                        role === option
                          ? "bg-brand ring-brand"
                          : `${ROLE_STYLES[option]} hover:brightness-95`
                      }`}
                    >
                      {t.admin.roles[option]}
                      <span className="tabular-nums">
                        {overview.byRole[option]}
                      </span>
                    </Link>
                  ),
                )}
              </div>
            </div>
          </div>
          {overview.byCountry.length > 0 && (
            <div className="px-4 py-3">
              <p className="text-[13px] text-muted">
                Pays couverts par l&apos;équipe
              </p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {overview.byCountry.map(({ code, count }) => (
                  <Link
                    key={code}
                    href={`/admin/team?country=${code}`}
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[13px] font-medium transition-colors ${
                      country === code
                        ? "bg-brand"
                        : "bg-black/[0.04] text-muted hover:bg-brand/10 hover:text-brand-dark"
                    }`}
                  >
                    <span aria-hidden>{flag(code)}</span>
                    {countryName(code)}
                    <span className="tabular-nums opacity-60">{count}</span>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,0.9fr)]">
        <div className="space-y-1.5">
          {team ? (
            <TeamList text={text} team={team} roleLabels={t.admin.roles} />
          ) : (
            <div className="rounded-xl border border-dashed border-line bg-surface p-10 text-center text-sm text-muted">
              La liste des membres n&apos;a pas pu être chargée.
            </div>
          )}
        </div>

        <div className="space-y-4">
          {canAdd ? (
            <>
              {profile?.role !== "SUPER_ADMIN" && (
                <Notice>{text("team/nommer-super")}</Notice>
              )}
              <section className={`${card} p-5`}>
                <h2 className="text-base normal-case">{moto.t("manage-managers")}</h2>
                <p className="mt-1 text-sm leading-relaxed text-muted">{moto.t("manage-managers-text")}</p>
                <Link href="/admin/moto/pays" className={`${ghost} mt-3`}>{moto.t("appoint")}</Link>
              </section>
              <MemberForm agencies={agencies.data} />
            </>
          ) : (
            <section className="rounded-xl border border-line bg-surface p-5">
              <h2 className="text-base normal-case">{text("team/super-titre")}</h2>
              <p className="mt-1 text-sm leading-relaxed text-muted">
                {text("team/super-texte")}
              </p>
            </section>
          )}

          <div className="rounded-xl border border-line bg-surface p-5">
            <h2 className="text-sm font-semibold">
              {text("team/ce-que-chaque-role-peut-faire")}
            </h2>
            <ul className="mt-3 space-y-3">
              {ROLES.map((option) => (
                <li key={option}>
                  <p className="text-xs font-semibold">{t.admin.roles[option]}</p>
                  <p className="text-[13px] text-muted">
                    {ROLE_DESCRIPTIONS[option]}
                  </p>
                  <p className="mt-1 flex flex-wrap gap-1">
                    {ROLE_PERMISSIONS[option].map((permission) => (
                      <span
                        key={permission}
                        className="rounded bg-black/[0.04] px-1.5 py-0.5 font-mono text-xs text-muted"
                      >
                        {permission}
                      </span>
                    ))}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </>
  );
}

/** Liste des membres (réutilisée quand seule une partie des données répond). */
function TeamList({
  text,
  team,
  roleLabels,
}: {
  text: AdminTranslator;
  team: { data: TeamMember[] };
  roleLabels: Record<string, string>;
}) {
  return (
    <>
      {team.data.map((member) => (
        <MemberCard
          key={member.id}
          text={text}
          member={member}
          roleLabels={roleLabels}
        />
      ))}
      {team.data.length === 0 && (
        <div className="rounded-xl border border-dashed border-line bg-surface p-10 text-center text-sm text-muted">
          {text("team/aucun-membre-ne-correspond-a-ces-criteres")}
        </div>
      )}
    </>
  );
}

function MemberCard({
  text,
  member,
  roleLabels,
}: {
  text: AdminTranslator;
  member: TeamMember;
  roleLabels: Record<string, string>;
}) {
  const permissions = effectivePermissions(member.role, member.permissions);

  return (
    <Link
      href={`/admin/team/${member.id}`}
      className="block rounded-xl border border-line bg-surface px-4 py-3 transition-colors hover:border-brand/50 hover:bg-black/[0.015]"
    >
      <div className="flex items-center gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand/10 text-[13px] font-bold text-brand-dark">
          {initials(member.fullName)}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <p className="truncate text-sm font-semibold">{member.fullName}</p>
            {!member.isActive && (
              <span
                className={`rounded-full px-1.5 py-0.5 text-xs font-medium ${
                  member.countries.length === 0
                    ? "bg-rose-500/15 text-rose-300"
                    : "bg-surface-2 text-muted"
                }`}
              >
                {member.countries.length === 0 ? text("team/retire") : "Suspendu"}
              </span>
            )}
          </div>
          <p className="truncate text-[13px] text-muted">{member.email}</p>
        </div>
        <div className="hidden shrink-0 text-right sm:block">
          <p className="text-[13px] text-muted">
            {member.agency
              ? `${member.agency.code} — ${member.agency.city}`
              : "Sans agence"}
          </p>
          <p className="text-xs text-muted">
            {formatRelative(member.lastConnectionAt)}
          </p>
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-line pt-2">
        <span
          className={`rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${ROLE_STYLES[member.role]}`}
        >
          {roleLabels[member.role]}
        </span>
        {member.countries.length === 0 ? (
          <span className="rounded-full bg-brand/10 px-2 py-0.5 text-xs font-medium text-brand-dark">
            {text("team/tous-les-pays")}
          </span>
        ) : (
          member.countries.slice(0, 6).map((code) => (
            <span
              key={code}
              className="inline-flex items-center gap-1 rounded-full bg-black/[0.04] px-1.5 py-0.5 text-xs"
            >
              <span aria-hidden>{flag(code)}</span>
              {code}
            </span>
          ))
        )}
        {member.countries.length > 6 && (
          <span className="text-xs text-muted">
            +{member.countries.length - 6}
          </span>
        )}
        <span className="ml-auto text-xs text-muted">
          {permissions.length} permission{permissions.length > 1 ? "s" : ""}
        </span>
      </div>
    </Link>
  );
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}
