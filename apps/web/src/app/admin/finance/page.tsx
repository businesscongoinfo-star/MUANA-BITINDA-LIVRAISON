import Link from "next/link";
import {
  formatMoney,
  getFinance,
  getProfile,
  listAgencies,
  type Currency,
  type FinanceSummary,
  type Profile,
} from "@/lib/api";
import { readSession } from "@/lib/server-api";
import { adminText, type AdminTranslator } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";
import { FINANCE_ROLES as EDIT_ROLES } from "./access";
import { EntryForm, EntriesList, PaymentForm } from "./manual-forms";


type SearchParams = {
  period?: string;
  from?: string;
  to?: string;
  agency?: string;
  currency?: string;
};

/** Périodes prêtes à l'emploi : un clic, pas de calcul à la main. */
const PERIODS = [
  { id: "today", labelKey: "finance/periode-ajd" },
  { id: "7", labelKey: "finance/periode-7" },
  { id: "30", labelKey: "finance/periode-30" },
  { id: "year", labelKey: "finance/periode-annee" },
  { id: "all", labelKey: "finance/periode-tout" },
] as const;

const iso = (date: Date): string => {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

/**
 * Bornes `from`/`to` (jours inclus) selon la période choisie.
 *
 * Une saisie manuelle des deux dates prime sur le raccourci.
 */
function resolveRange(params: SearchParams): { from?: string; to?: string } {
  if (params.from || params.to) {
    return { from: params.from || undefined, to: params.to || undefined };
  }
  const today = new Date();
  // Le filtre affiché par défaut est « 30 jours » : les montants le suivent.
  switch (params.period ?? "30") {
    case "today":
      return { from: iso(today), to: iso(today) };
    case "7": {
      const start = new Date(today);
      start.setDate(start.getDate() - 6);
      return { from: iso(start), to: iso(today) };
    }
    case "30": {
      const start = new Date(today);
      start.setDate(start.getDate() - 29);
      return { from: iso(start), to: iso(today) };
    }
    case "year":
      return { from: `${today.getFullYear()}-01-01`, to: iso(today) };
    default:
      return {};
  }
}

/** Lien de filtre qui conserve les autres paramètres. */
function filterHref(params: SearchParams, patch: Partial<SearchParams>): string {
  const merged: SearchParams = { ...params, ...patch };
  const query = new URLSearchParams();
  if (merged.period) query.set("period", merged.period);
  if (merged.from) query.set("from", merged.from);
  if (merged.to) query.set("to", merged.to);
  if (merged.agency) query.set("agency", merged.agency);
  if (merged.currency) query.set("currency", merged.currency);
  const search = query.toString();
  return search ? `/admin/finance?${search}` : "/admin/finance";
}

function PaymentBadge({
  status,
  text,
}: {
  status: string;
  text: AdminTranslator;
}) {
  const style =
    status === "PAID"
      ? "bg-brand-soft text-brand-dark"
      : status === "PARTIALLY_PAID"
        ? "bg-amber-500/20 text-amber-300"
        : status === "REFUNDED"
          ? "bg-surface-2 text-muted"
          : "bg-red-50 text-accent-red";
  const label =
    status === "PAID"
      ? text("finance/badge-paye")
      : status === "PARTIALLY_PAID"
        ? text("finance/badge-partiel")
        : status === "REFUNDED"
          ? text("finance/badge-rembourse")
          : text("finance/badge-impaye");
  return (
    <span className={`rounded-full px-2 py-0.5 text-[13px] font-semibold ${style}`}>
      {label}
    </span>
  );
}

/**
 * Gestion financière : encaissements, impayés, journalier, mensuel,
 * ventilation par agence et historique détaillé.
 *
 * Tous les agrégats viennent de `GET /shipments/finance` (réservé à
 * `finance.manage`) : les filtres sont de simples liens GET, aucune donnée
 * n'est calculée dans le navigateur.
 */
export default async function FinancePage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const session = await readSession();

  let profile: Profile | null = null;
  try {
    profile = await getProfile(session);
  } catch {
    // Sans profil : panneau d'accès explicite, jamais d'erreur brute.
  }
  const allowed = Boolean(profile && EDIT_ROLES.has(profile.role));
  const text = adminText(await currentLocale());

  if (!allowed) {
    return (
      <div className="max-w-lg">
        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
          {text("finance/titre")}
        </h1>
        <div className="mt-5 rounded-xl border border-line bg-surface p-5">
          <p className="text-sm font-semibold">
            {text("finance/acces-reserve")}
          </p>
          <p className="mt-1 text-xs text-muted">
            {text("finance/acces-texte")}
          </p>
          <Link
            href="/admin"
            className="mt-4 inline-flex rounded-lg border border-line px-4 py-2 text-xs font-semibold text-foreground transition hover:border-brand hover:text-brand-dark"
          >
            {text("commun/retour")}
          </Link>
        </div>
      </div>
    );
  }

  const range = resolveRange(params);
  const currency = (params.currency ?? "USD").toUpperCase();

  const [financeResult, agenciesResult] = await Promise.all([
    getFinance(
      { ...range, agencyId: params.agency, currency },
      session,
    ).then(
      (value) => ({ ok: true as const, value }),
      () => ({ ok: false as const }),
    ),
    listAgencies({ pageSize: 100 }, session).then(
      (value) => ({ ok: true as const, value }),
      () => ({ ok: false as const }),
    ),
  ]);

  const finance: FinanceSummary | null = financeResult.ok
    ? financeResult.value
    : null;
  const agencies = agenciesResult.ok ? agenciesResult.value.data : [];

  const money = (amount: number) =>
    formatMoney(amount, currency as Currency);
  const rate = finance && finance.totals.parcels > 0
    ? Math.round((finance.totals.paid / finance.totals.parcels) * 100)
    : 0;

  const kpis = finance
    ? [
        {
          label: text("finance/kpi-encaisse"),
          value: money(finance.totals.revenue + finance.totals.manualRevenue),
          hint: `${finance.totals.paid} ${
            finance.totals.paid > 1
              ? text("finance/colis-paye-s")
              : text("finance/colis-paye")
          }${
            finance.totals.manualRevenue > 0
              ? ` · ${text("finance/manuel")} ${money(finance.totals.manualRevenue)}`
              : ""
          }`,
        },
        {
          label: text("finance/kpi-a-encaisser"),
          value: money(finance.totals.outstanding),
          hint: `${finance.totals.unpaid} ${
            finance.totals.unpaid > 1
              ? text("finance/impaye-s")
              : text("finance/impaye")
          }${
            finance.totals.partiallyPaid > 0
              ? ` · ${finance.totals.partiallyPaid} ${text("finance/partiel")}`
              : ""
          }`,
        },
        {
          label: text("finance/kpi-colis"),
          value: String(finance.totals.parcels),
          hint: `${rate} ${text("finance/pct-pays")}`,
        },
        {
          label: text("finance/kpi-taux"),
          value: `${rate}%`,
          hint: text("finance/taux-hint"),
        },
      ]
    : [];
  if (finance && finance.totals.entryCount > 0) {
    kpis.push({
      label: text("finance/kpi-depenses"),
      value: money(finance.totals.expenses),
      hint: text("finance/kpi-depenses-hint"),
    });
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
          {text("finance/titre")}
        </h1>
        <p className="mt-1 text-sm text-muted">
          {text("finance/sous-titre")}
        </p>
      </div>

      {!finance && (
        <p className="rounded-xl border border-line bg-surface p-4 text-sm text-muted">
          {text("finance/indisponible")}
        </p>
      )}

      {finance && (
        <>
          {/* ————————————————— Filtres ————————————————— */}
          <div className="rounded-xl border border-line bg-surface p-4">
            <div className="flex flex-wrap items-center gap-2">
              {PERIODS.map((period) => {
                const active =
                  (params.period ?? (params.from || params.to ? "" : "30")) ===
                    period.id &&
                  !params.from &&
                  !params.to;
                return (
                  <Link
                    key={period.id}
                    href={filterHref(params, {
                      period: period.id,
                      from: undefined,
                      to: undefined,
                    })}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      active
                        ? "bg-brand"
                        : "border border-line text-muted hover:border-brand hover:text-brand-dark"
                    }`}
                  >
                    {text(period.labelKey)}
                  </Link>
                );
              })}
            </div>

            <form
              method="get"
              action="/admin/finance"
              className="mt-3 flex flex-wrap items-end gap-3"
            >
              <label className="text-xs font-medium text-muted">
                {text("finance/du")}
                <input
                  type="date"
                  name="from"
                  defaultValue={range.from ?? ""}
                  className="ml-2 h-9 rounded-lg border border-line bg-background px-2 text-sm text-foreground outline-none focus:border-brand"
                />
              </label>
              <label className="text-xs font-medium text-muted">
                {text("finance/au")}
                <input
                  type="date"
                  name="to"
                  defaultValue={range.to ?? ""}
                  className="ml-2 h-9 rounded-lg border border-line bg-background px-2 text-sm text-foreground outline-none focus:border-brand"
                />
              </label>
              <label className="text-xs font-medium text-muted">
                {text("finance/agence")}
                <select
                  name="agency"
                  defaultValue={params.agency ?? ""}
                  className="ml-2 h-9 rounded-lg border border-line bg-background px-2 text-sm text-foreground outline-none focus:border-brand"
                >
                  <option value="">{text("shipments/toutes")}</option>
                  {agencies.map((agency) => (
                    <option key={agency.id} value={agency.id}>
                      {agency.name} — {agency.city}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-medium text-muted">
                {text("finance/devise")}
                <select
                  name="currency"
                  defaultValue={currency}
                  className="ml-2 h-9 rounded-lg border border-line bg-background px-2 text-sm text-foreground outline-none focus:border-brand"
                >
                  {["USD", "CNY", "AED", "EUR", "XAF"].map((code) => (
                    <option key={code} value={code}>
                      {code}
                    </option>
                  ))}
                </select>
              </label>
              {params.period && !params.from && !params.to ? (
                <input type="hidden" name="period" value={params.period} />
              ) : null}
              <button
                type="submit"
                className="h-9 rounded-lg bg-brand px-4 text-xs font-semibold transition hover:bg-brand-dark"
              >
                {text("finance/appliquer")}
              </button>
            </form>

            <p className="mt-2 text-[13px] text-muted">
              {text("finance/perimetre")}{" "}
              {finance.range.from && finance.range.to
                ? `${text("finance/du").toLowerCase()} ${finance.range.from} ${text("finance/au").toLowerCase()} ${finance.range.to}`
                : text("finance/toutes-les-dates")}
              {" · "}
              {params.agency
                ? `${text("finance/agence")} ${
                    agencies.find((agency) => agency.id === params.agency)
                      ?.name ?? ""
                  }`
                : text("finance/toutes-agences")}
              {" · "}
              {text("finance/montants-en")} {finance.currency}
              {finance.totals.otherCurrencies.length > 0
                ? ` ${text("finance/a-part")} ${finance.totals.otherCurrencies
                    .map((item) => `${item.parcels} ${item.currency}`)
                    .join(", ")}`
                : ""}
            </p>
          </div>

          {/* ————————————————— KPI ————————————————— */}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {kpis.map((kpi) => (
              <div
                key={kpi.label}
                className="rounded-xl border border-line bg-surface p-4"
              >
                <p className="text-[13px] font-semibold uppercase tracking-wider text-muted">
                  {kpi.label}
                </p>
                <p className="mt-1 text-xl font-extrabold tracking-tight text-foreground">
                  {kpi.value}
                </p>
                <p className="mt-0.5 text-[13px] text-muted">{kpi.hint}</p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <section className="rounded-xl border border-line bg-surface p-5">
              <h2 className="text-sm font-semibold">
                {text("finance/saisie-titre")}
              </h2>
              <p className="mt-1 text-[13px] text-muted">
                {text("finance/saisie-texte")}
              </p>
              <EntryForm agencies={agencies} currency={currency} />
            </section>
            <section className="rounded-xl border border-line bg-surface p-5">
              <h2 className="text-sm font-semibold">
                {text("finance/encaisser-titre")}
              </h2>
              <p className="mt-1 text-[13px] text-muted">
                {text("finance/encaisser-texte")}
              </p>
              <PaymentForm />
            </section>
          </div>

          {finance.entries.length > 0 && (
            <EntriesList entries={finance.entries} />
          )}

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {/* ————————————————— Journalier ————————————————— */}
            <section className="rounded-xl border border-line bg-surface p-5">
              <h2 className="text-sm font-semibold">
                {text("finance/journalier")}
              </h2>
              <p className="mt-0.5 text-[13px] text-muted">
                {text("finance/journalier-texte")}
              </p>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[420px] text-sm">
                  <thead>
                    <tr className="border-b border-line text-left text-[13px] uppercase tracking-wider text-muted">
                      <th className="py-2 pr-3 font-semibold">
                        {text("finance/th-jour")}
                      </th>
                      <th className="py-2 pr-3 text-right font-semibold">
                        {text("finance/th-colis")}
                      </th>
                      <th className="py-2 pr-3 text-right font-semibold">
                        {text("finance/th-payes")}
                      </th>
                      <th className="py-2 text-right font-semibold">
                        {text("finance/th-encaisse")}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {finance.daily.length === 0 ? (
                      <tr>
                        <td
                          colSpan={4}
                          className="py-4 text-center text-xs text-muted"
                        >
                          {text("finance/aucun-colis")}
                        </td>
                      </tr>
                    ) : (
                      [...finance.daily]
                        .reverse()
                        .map((day) => (
                          <tr
                            key={day.key}
                            className="border-b border-line/60 last:border-0"
                          >
                            <td className="py-2 pr-3 font-mono text-xs">
                              {day.key}
                            </td>
                            <td className="py-2 pr-3 text-right">
                              {day.parcels}
                            </td>
                            <td className="py-2 pr-3 text-right text-brand-dark">
                              {day.paid}
                            </td>
                            <td className="py-2 text-right font-semibold">
                              {money(day.revenue)}
                            </td>
                          </tr>
                        ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            {/* ————————————————— Par agence ————————————————— */}
            <section className="rounded-xl border border-line bg-surface p-5">
              <h2 className="text-sm font-semibold">
                {text("finance/par-agence")}
              </h2>
              <p className="mt-0.5 text-[13px] text-muted">
                {text("finance/par-agence-texte")}
              </p>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[420px] text-sm">
                  <thead>
                    <tr className="border-b border-line text-left text-[13px] uppercase tracking-wider text-muted">
                      <th className="py-2 pr-3 font-semibold">
                        {text("finance/th-agence")}
                      </th>
                      <th className="py-2 pr-3 text-right font-semibold">
                        {text("finance/th-colis")}
                      </th>
                      <th className="py-2 pr-3 text-right font-semibold">
                        {text("finance/th-payes")}
                      </th>
                      <th className="py-2 text-right font-semibold">
                        {text("finance/th-encaisse")}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {finance.agencies.length === 0 ? (
                      <tr>
                        <td
                          colSpan={4}
                          className="py-4 text-center text-xs text-muted"
                        >
                          {text("finance/aucune-agence")}
                        </td>
                      </tr>
                    ) : (
                      finance.agencies.map((agency) => (
                        <tr
                          key={agency.agencyId}
                          className="border-b border-line/60 last:border-0"
                        >
                          <td className="py-2 pr-3 font-medium">
                            {agency.name}
                          </td>
                          <td className="py-2 pr-3 text-right">
                            {agency.parcels}
                          </td>
                          <td className="py-2 pr-3 text-right text-brand-dark">
                            {agency.paid}
                          </td>
                          <td className="py-2 text-right font-semibold">
                            {money(agency.revenue)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>

          {/* ————————————————— Mensuel ————————————————— */}
          {finance.monthly.length > 0 && (
            <section className="rounded-xl border border-line bg-surface p-5">
              <h2 className="text-sm font-semibold">
                {text("finance/mensuel")}
              </h2>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[420px] text-sm">
                  <thead>
                    <tr className="border-b border-line text-left text-[13px] uppercase tracking-wider text-muted">
                      <th className="py-2 pr-3 font-semibold">
                        {text("finance/th-mois")}
                      </th>
                      <th className="py-2 pr-3 text-right font-semibold">
                        {text("finance/th-colis")}
                      </th>
                      <th className="py-2 pr-3 text-right font-semibold">
                        {text("finance/th-payes")}
                      </th>
                      <th className="py-2 text-right font-semibold">
                        {text("finance/th-encaisse")}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {finance.monthly.map((month) => (
                      <tr
                        key={month.key}
                        className="border-b border-line/60 last:border-0"
                      >
                        <td className="py-2 pr-3 font-mono text-xs">
                          {month.key}
                        </td>
                        <td className="py-2 pr-3 text-right">{month.parcels}</td>
                        <td className="py-2 pr-3 text-right text-brand-dark">
                          {month.paid}
                        </td>
                        <td className="py-2 text-right font-semibold">
                          {money(month.revenue)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* ————————————————— Historique ————————————————— */}
          <section className="rounded-xl border border-line bg-surface p-5">
            <h2 className="text-sm font-semibold">
              {text("finance/historique")}
            </h2>
            <p className="mt-0.5 text-[13px] text-muted">
              {finance.rows.length} {text("finance/derniers-colis")}
            </p>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead>
                  <tr className="border-b border-line text-left text-[13px] uppercase tracking-wider text-muted">
                    <th className="py-2 pr-3 font-semibold">
                      {text("finance/th-suivi")}
                    </th>
                    <th className="py-2 pr-3 font-semibold">
                      {text("finance/th-date")}
                    </th>
                    <th className="py-2 pr-3 font-semibold">
                      {text("finance/th-agence")}
                    </th>
                    <th className="py-2 pr-3 text-right font-semibold">
                      {text("finance/th-montant")}
                    </th>
                    <th className="py-2 text-right font-semibold">
                      {text("finance/th-etat")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {finance.rows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="py-4 text-center text-xs text-muted"
                      >
                        {text("finance/aucun-colis")}
                      </td>
                    </tr>
                  ) : (
                    finance.rows.map((row) => (
                      <tr
                        key={row.id}
                        className="border-b border-line/60 last:border-0"
                      >
                        <td className="py-2 pr-3">
                          <Link
                            href={`/admin/shipments/${row.id}`}
                            className="font-mono text-xs font-semibold text-brand hover:text-brand-dark"
                          >
                            {row.trackingNumber}
                          </Link>
                        </td>
                        <td className="py-2 pr-3 text-xs text-muted">
                          {row.createdAt.slice(0, 10)}
                        </td>
                        <td className="py-2 pr-3 text-xs">{row.agency}</td>
                        <td className="py-2 pr-3 text-right font-semibold">
                          {row.price === null ? "—" : money(row.price)}
                        </td>
                        <td className="py-2 text-right">
                          <PaymentBadge
                            status={row.paymentStatus}
                            text={text}
                          />
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
