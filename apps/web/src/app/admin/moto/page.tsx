import Link from "next/link";
import { connection } from "next/server";
import { card, ghost } from "@/app/fournisseur/styles";
import { ApiErrorPanel } from "@/components/admin-api-error";
import { ActivityChart } from "@/components/dashboard/activity-chart";
import { BarList } from "@/components/dashboard/bar-list";
import { panelButton, panelGhost, ScenePanel } from "@/components/dashboard/scene-panel";
import { TodoList } from "@/components/dashboard/todo-list";
import { Facts, Message } from "@/components/moto/bits";
import { RideMap } from "@/components/moto/map";
import { PeriodPicker } from "@/components/moto/period-picker";
import { AutoRefresh } from "@/components/moto/refresh";
import { PrintLink } from "@/components/print-link";
import { flag } from "@/lib/flag";
import { currentLocale } from "@/lib/i18n/server";
import { rangeOf, rangeQuery, type RangeParams } from "@/lib/moto/range";
import { readMoto } from "@/lib/moto/server";
import { motoTools } from "@/lib/moto/text";
import type { DueSummary, MotoSettings, Overview, TeamRide } from "@/lib/moto/types";
import { load } from "./load";
import { RideRows } from "./ride-rows";

export const instant = false;

/** Tableau de bord de la livraison locale : ce qui attend, ce qui roule, ce qui rentre. */
export default async function MotoDashboard({ searchParams }: PageProps<"/admin/moto">) {
  // La période part d'aujourd'hui : elle se calcule à la demande.
  await connection();
  const params = (await searchParams) as RangeParams & { pays?: string };
  const range = rangeOf(params, "7");
  const pays = /^[A-Z]{2}$/.test(params.pays ?? "") ? params.pays : undefined;
  const only = pays ? `&country=${pays}` : "";
  const tools = motoTools(await currentLocale());
  const { t, money, km } = tools;
  const { data, problem } = await load(() =>
    Promise.all([
      readMoto<Overview>(`team/overview?${rangeQuery(range)}${only}`),
      readMoto<TeamRide[]>(`team/rides?${rangeQuery(range)}&open=1${only}`),
      readMoto<{ riders: DueSummary[]; merchants: DueSummary[] }>(`team/due?${only}`),
      readMoto<MotoSettings>("team/settings"),
    ]),
  );
  if (!data) return <ApiErrorPanel problem={problem} />;
  const [overview, rides, due, settings] = data;
  const { counts, money: totals, fleet } = overview;
  const list = (pick: (row: Overview["money"][number]) => number) =>
    totals.filter((row) => pick(row) !== 0).map((row) => money(pick(row), row.currency)).join(", ") || "0";
  const open = rides.filter((ride) => !["DELIVERED", "FAILED", "CANCELLED"].includes(ride.status));
  const placed = fleet.filter((rider) => rider.position);
  const closed = counts.delivered + counts.failed;
  const dates = { du: range.from, au: range.to };
  const countries = [...new Set(settings.zones.flatMap((zone) => zone.country ?? []))];

  return (
    <div className="space-y-6">
      <AutoRefresh seconds={30} />
      <ScenePanel
        scene="moto"
        title={t("moto-title")}
        intro={t("moto-intro")}
        actions={
          <>
            <Link href="/admin/moto/courses/nouvelle" className={panelButton}>{t("new-ride")}</Link>
            <Link href="/admin/moto/courses" className={panelGhost}>{t("rides")}</Link>
            <PrintLink href="/admin/rapport/moto-courses" params={dates} className={panelGhost}>{t("print")}</PrintLink>
          </>
        }
        figures={[
          { label: t("received-count"), value: String(counts.total), hint: t("open-count", { n: open.length }) },
          {
            label: t("delivered-count"),
            value: String(counts.delivered),
            hint: closed > 0 ? t("success-rate", { n: Math.round((counts.delivered / closed) * 100) }) : undefined,
          },
          { label: t("service-share"), value: list((row) => row.service), hint: t("rider-share", { amount: list((row) => row.riders) }) },
          { label: t("cash-in"), value: list((row) => row.cash), hint: t("km-total", { km: km(overview.distanceKm) }) },
        ]}
      />
      {settings.zones.every((zone) => !zone.active) && (
        <Message tone="warn">
          {t("no-zones")} <Link href="/admin/moto/pays" className="font-semibold underline underline-offset-4">{t("areas-title")}</Link>{" "}
          <Link href="/admin/moto/tarifs" className="font-semibold underline underline-offset-4">{t("open-rates")}</Link>
        </Message>
      )}
      {countries.length > 1 && (
        <nav aria-label={t("country")} className="flex flex-wrap gap-1">
          {["", ...countries].map((code) => (
            <Link
              key={code}
              href={`/admin/moto?${new URLSearchParams({ ...dates, ...(code ? { pays: code } : {}) })}`}
              aria-current={(pays ?? "") === code ? "true" : undefined}
              className={`inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-medium ${
                (pays ?? "") === code ? "bg-brand-soft text-brand-dark" : "text-muted hover:bg-surface-2 hover:text-foreground"
              }`}
            >
              {code && <span aria-hidden>{flag(code)}</span>}
              {code ? tools.country(code) : t("all-countries")}
            </Link>
          ))}
        </nav>
      )}
      <PeriodPicker base="/admin/moto" range={range} keep={{ pays }} t={t} />

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <section className={`${card} p-5`}>
            <h2 className="mb-3 text-lg normal-case">{t("activity")}</h2>
            {overview.days.length > 1 ? (
              <ActivityChart days={overview.days} labels={[t("chart-created"), t("chart-delivered")]} />
            ) : (
              <p className="text-[15px] text-muted">{t("one-day", { a: counts.total, b: counts.delivered })}</p>
            )}
          </section>
          <section className={`${card} overflow-hidden`}>
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-5">
              <h2 className="text-lg normal-case">{t("fleet")}</h2>
              <Link href={`/admin/moto/carte${pays ? `?pays=${pays}` : ""}`} className={ghost}>{t("live-map")}</Link>
            </div>
            <p className="px-5 pb-4 pt-1 text-sm text-muted">
              {t("fleet-text", { a: fleet.filter((rider) => rider.available).length, b: placed.length })}
            </p>
            <RideMap
              label={t("map-fleet")}
              center={(settings.zones.find((zone) => zone.country === pays) ?? settings.zones[0])?.depot}
              fleet={placed.map((rider) => ({ ...rider.position!, id: rider.id, name: rider.name, busy: rider.inHand > 0 }))}
              className="h-80"
            />
          </section>
        </div>
        <div className="space-y-6">
          <section className={`${card} p-5`}>
            <h2 className="text-lg normal-case">{t("to-do")}</h2>
            <TodoList
              empty={t("nothing-to-do")}
              items={[
                { label: t("todo-accept"), count: open.filter((ride) => ride.status === "NEW").length, href: "/admin/moto/courses?etat=NEW", urgent: true },
                { label: t("todo-calls"), count: open.filter((ride) => ride.status === "TO_CONFIRM").length, href: "/admin/moto/closing", urgent: true },
                { label: t("todo-assign"), count: open.filter((ride) => ride.status === "ACCEPTED").length, href: "/admin/moto/courses?etat=ACCEPTED" },
                { label: t("todo-priced"), count: open.filter((ride) => ride.price === null).length, href: "/admin/moto/courses?etat=ouvertes" },
                { label: t("todo-riders-due"), count: due.riders.length, href: "/admin/moto/caisse" },
                { label: t("todo-merchants-due"), count: due.merchants.length, href: "/admin/moto/caisse?qui=marchands" },
              ]}
            />
          </section>
          {totals.map((row) => (
            <section key={row.currency} className={`${card} p-5`}>
              <h2 className="text-lg normal-case">{t("money-of", { currency: row.currency })}</h2>
              <Facts
                rows={[
                  [t("ride-fees"), money(row.fees, row.currency)],
                  [t("closing-fees"), money(row.closing, row.currency)],
                  [t("riders-earn"), money(row.riders, row.currency)],
                  [t("service-earns"), money(row.service, row.currency)],
                  [t("goods-in"), money(row.goods, row.currency)],
                ]}
              />
            </section>
          ))}
          {overview.riders.length > 0 && (
            <section className={`${card} p-5`}>
              <h2 className="mb-2 text-lg normal-case">{t("riders")}</h2>
              <BarList
                format={(count) => t("delivered-n", { n: count })}
                bars={overview.riders.slice(0, 6).map((row) => ({ key: `${row.id}${row.currency}`, label: row.name, count: row.delivered, href: `/admin/moto/courses?motard=${row.id}&du=${range.from}&au=${range.to}` }))}
              />
            </section>
          )}
          {overview.merchants.length > 0 && (
            <section className={`${card} p-5`}>
              <h2 className="mb-2 text-lg normal-case">{t("merchants")}</h2>
              <BarList
                format={(count) => t("delivered-n", { n: count })}
                bars={overview.merchants.slice(0, 6).map((row) => ({ key: `${row.id}${row.currency}`, label: row.name, count: row.delivered, href: `/admin/moto/marchands/${row.id}` }))}
              />
            </section>
          )}
        </div>
      </div>

      <section>
        <h2 className="text-xl normal-case">{t("under-way")}</h2>
        <RideRows rides={open.slice(0, 12)} tools={tools} empty={t("none-under-way")} />
      </section>
    </div>
  );
}
