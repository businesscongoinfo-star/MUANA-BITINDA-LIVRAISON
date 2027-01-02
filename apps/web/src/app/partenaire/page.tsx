import Link from "next/link";
import { connection } from "next/server";
import { card, ghost } from "@/app/fournisseur/styles";
import { ApiErrorPanel, describeApiProblem } from "@/components/admin-api-error";
import { ActivityChart } from "@/components/dashboard/activity-chart";
import { panelButton, panelGhost, ScenePanel } from "@/components/dashboard/scene-panel";
import { TodoList } from "@/components/dashboard/todo-list";
import { LiveFleet } from "@/components/moto/live-fleet";
import { PeriodPicker } from "@/components/moto/period-picker";
import { AutoRefresh } from "@/components/moto/refresh";
import { MerchantRides } from "@/components/moto/merchant-rides";
import { PushAlerts } from "@/components/push-alerts";
import { dictionary } from "@/lib/i18n";
import { currentLocale } from "@/lib/i18n/server";
import { rangeOf, rangeQuery, type RangeParams } from "@/lib/moto/range";
import { readMoto } from "@/lib/moto/server";
import { motoTools } from "@/lib/moto/text";
import type { FleetRider, MerchantHome, PartnerWallet } from "@/lib/moto/types";

export const instant = false;

/** Tableau de bord de l'e-commerçant : ses ventes livrées, son argent, son stock. */
export default async function PartnerPage({ searchParams }: PageProps<"/partenaire">) {
  // La période part d'aujourd'hui : elle se calcule à la demande.
  await connection();
  const range = rangeOf((await searchParams) as RangeParams, "30");
  const locale = await currentLocale();
  const tools = motoTools(locale);
  const { t, money } = tools;
  const answer = await Promise.all([
    readMoto<MerchantHome>(`merchant?${rangeQuery(range)}`),
    readMoto<PartnerWallet>("merchant/wallet").catch(() => null),
    readMoto<FleetRider[]>("merchant/fleet").catch(() => []),
  ]).then(
    ([home, wallet, fleet]) => ({ home, wallet, fleet, cause: null }),
    (cause: unknown) => ({ home: null, wallet: null, fleet: [], cause }),
  );
  if (!answer.home) return <ApiErrorPanel problem={await describeApiProblem(answer.cause)} />;
  const { merchant, counts, days, money: totals, due, open, products } = answer.home;
  const low = products.filter((product) => product.active && product.quantity <= product.alertAt);
  const list = (rows: [number, string][]) => rows.map(([amount, currency]) => money(amount, currency)).join(", ") || "0";
  const closed = counts.delivered + counts.failed;

  return (
    <div className="space-y-5">
      <AutoRefresh seconds={45} />
      <ScenePanel
        scene="moto"
        title={merchant.name}
        intro={t("partner-intro")}
        actions={
          <>
            <Link href="/partenaire/livraisons/nouvelle" className={panelButton}>{t("new-delivery")}</Link>
            <Link href="/partenaire/portefeuille" className={panelGhost}>{t("withdraw")}</Link>
          </>
        }
        figures={[
          {
            label: t("delivered-count"),
            value: String(counts.delivered),
            hint: closed > 0 ? t("success-rate", { n: Math.round((counts.delivered / closed) * 100) }) : undefined,
          },
          { label: t("goods-in"), value: list(totals.filter((row) => row.goods > 0).map((row) => [row.goods, row.currency])) },
          {
            label: t("to-receive"),
            value: list(due.map((row) => [row.expected, row.currency])),
            hint: due.length > 0 ? t("rides-count", { n: due.reduce((sum, row) => sum + row.count, 0) }) : undefined,
          },
          {
            label: t("wallet"),
            value: answer.wallet ? list(answer.wallet.balances.map((row) => [row.available, row.currency])) : "—",
          },
        ]}
      />
      <PeriodPicker base="/partenaire" range={range} t={t} />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)] lg:items-start">
        <section className={`${card} p-5 sm:p-6`}>
          <h2 className="mb-3 text-lg normal-case">{t("activity")}</h2>
          {days.length > 1 ? (
            <ActivityChart days={days} labels={[t("chart-created"), t("chart-delivered")]} />
          ) : (
            <p className="text-[15px] text-muted">{t("one-day", { a: days[0]?.created ?? 0, b: days[0]?.delivered ?? 0 })}</p>
          )}
        </section>
        <section className={`${card} p-5 sm:p-6`}>
          <h2 className="text-lg normal-case">{t("to-watch")}</h2>
          <TodoList
            empty={t("nothing-to-watch")}
            items={[
              { label: t("todo-confirm"), count: counts.toConfirm, href: "/partenaire/livraisons?etat=ouvertes" },
              { label: t("todo-waiting"), count: counts.waiting, href: "/partenaire/livraisons?etat=ouvertes" },
              { label: t("todo-road"), count: counts.pickedUp, href: "/partenaire/livraisons?etat=ouvertes" },
              { label: t("todo-failed"), count: counts.failed, href: "/partenaire/livraisons", urgent: true },
              { label: t("todo-stock"), count: low.length, href: "/partenaire/stock", urgent: true },
            ]}
          />
        </section>
      </div>

      {answer.fleet.length > 0 && (
        <section>
          <h2 className="mb-3 text-xl normal-case">{t("partner-map")}</h2>
          <LiveFleet initial={answer.fleet} source="merchant/fleet" />
        </section>
      )}

      <section>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl normal-case">{t("under-way")}</h2>
          <Link href="/partenaire/livraisons" className={ghost}>{t("all-deliveries")}</Link>
        </div>
        <MerchantRides rides={open} tools={tools} empty={t("none-under-way")} />
      </section>
      <PushAlerts labels={dictionary(locale).push} locale={locale} intro="staff" />
    </div>
  );
}
