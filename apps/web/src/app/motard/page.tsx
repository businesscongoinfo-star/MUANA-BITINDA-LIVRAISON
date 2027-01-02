import Link from "next/link";
import { card } from "@/app/fournisseur/styles";
import { ApiErrorPanel, describeApiProblem } from "@/components/admin-api-error";
import { ScenePanel } from "@/components/dashboard/scene-panel";
import { PushAlerts } from "@/components/push-alerts";
import { RidePill, Trip } from "@/components/moto/bits";
import { AutoRefresh } from "@/components/moto/refresh";
import { dictionary } from "@/lib/i18n";
import { currentLocale } from "@/lib/i18n/server";
import { readMoto } from "@/lib/moto/server";
import { motoTools, sumByCurrency } from "@/lib/moto/text";
import type { RiderHome } from "@/lib/moto/types";
import { Availability } from "./availability";
import { PositionSharing } from "./position";

export const instant = false;

/** Accueil du motard : ce qu'il a entre les mains, puis sa journée. */
export default async function RiderPage() {
  const locale = await currentLocale();
  const { t, money, km } = motoTools(locale);
  const answer = await readMoto<RiderHome>("rider").then(
    (home) => ({ home, problem: null }),
    async (cause: unknown) => ({ home: null, problem: await describeApiProblem(cause) }),
  );
  if (!answer.home) return <ApiErrorPanel problem={answer.problem} />;
  const { rider, inHand, done, due } = answer.home;
  const delivered = done.filter((ride) => ride.status === "DELIVERED");
  const list = (rows: [string, number][]) => rows.map(([currency, sum]) => money(sum, currency)).join(", ") || "0";

  return (
    <div className="space-y-5">
      <AutoRefresh />
      <ScenePanel
        scene="moto"
        title={t("hello", { name: rider.name })}
        intro={rider.available ? t("available-text") : t("paused-text")}
        actions={<Availability available={rider.available} />}
        figures={[
          { label: t("earned-today"), value: list(sumByCurrency(delivered, (ride) => ride.earning)) },
          { label: t("delivered-today"), value: String(delivered.length) },
          { label: t("my-share"), value: `${rider.percent} %` },
          {
            label: t("to-hand-over"),
            value: list(due.map((row) => [row.currency, Math.max(0, row.expected)])),
            hint: due.length > 0 ? t("rides-count", { n: due.reduce((sum, row) => sum + row.count, 0) }) : undefined,
          },
        ]}
      />
      <PositionSharing active={inHand.length > 0 || rider.available} />

      <section>
        <h2 className="text-xl normal-case">{t("in-hand")}</h2>
        {inHand.length === 0 ? (
          <p className={`${card} mt-3 p-5 text-[15px] leading-relaxed text-muted`}>{t("in-hand-empty")}</p>
        ) : (
          <ul className="mt-3 grid gap-4 lg:grid-cols-2">
            {inHand.map((ride) => (
              <li key={ride.id}>
                <Link href={`/motard/course/${ride.id}`} className={`${card} block p-5 hover:border-foreground`}>
                  <span className="mb-4 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold tabular-nums">{ride.reference}</span>
                    <RidePill status={ride.status} t={t} />
                  </span>
                  <Trip from={ride.pickup} to={ride.dropoff} />
                  <span className="mt-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-t border-line pt-3 text-[15px]">
                    <span className="text-muted">
                      {ride.distanceKm !== null && km(ride.distanceKm)}
                      {ride.express && ` ${t("express")}`}
                    </span>
                    <span>
                      {t("you-earn")} <strong className="tabular-nums">{money(ride.earning, ride.currency)}</strong>
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {done.length > 0 && (
        <section>
          <h2 className="text-xl normal-case">{t("today")}</h2>
          <ul className={`${card} mt-3 divide-y divide-line`}>
            {done.map((ride) => (
              <li key={ride.id}>
                <Link href={`/motard/course/${ride.id}`} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 py-3.5 hover:bg-surface-2">
                  <span className="min-w-0">
                    <span className="block truncate text-[15px] font-medium">{ride.dropoff.address}</span>
                    <span className="text-sm tabular-nums text-muted">{ride.reference}</span>
                  </span>
                  <span className="flex items-center gap-3">
                    <RidePill status={ride.status} t={t} />
                    <span className="font-semibold tabular-nums">{money(ride.earning, ride.currency)}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <PushAlerts labels={dictionary(locale).push} locale={locale} intro="staff" />
    </div>
  );
}
