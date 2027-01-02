import Link from "next/link";
import { connection } from "next/server";
import { card } from "@/app/fournisseur/styles";
import { ApiErrorPanel, describeApiProblem } from "@/components/admin-api-error";
import { RidePill } from "@/components/moto/bits";
import { PeriodPicker } from "@/components/moto/period-picker";
import { Settlements } from "@/components/moto/settlements";
import { PrintLink } from "@/components/print-link";
import { currentLocale } from "@/lib/i18n/server";
import { rangeOf, rangeQuery, type RangeParams } from "@/lib/moto/range";
import { readMoto } from "@/lib/moto/server";
import { motoTools, sumByCurrency } from "@/lib/moto/text";
import type { RiderRide, Settlement } from "@/lib/moto/types";

export const instant = false;

/** Gains du motard : chaque course, sa part, et les clôtures signées avec l'équipe. */
export default async function RiderEarningsPage({ searchParams }: PageProps<"/motard/gains">) {
  // La période part d'aujourd'hui : elle se calcule à la demande.
  await connection();
  const range = rangeOf((await searchParams) as RangeParams, "7");
  const { t, money, moment } = motoTools(await currentLocale());
  const answer = await Promise.all([
    readMoto<RiderRide[]>(`rider/rides?${rangeQuery(range)}`),
    readMoto<Settlement[]>(`rider/settlements?${rangeQuery(range)}`),
  ]).then(
    ([rides, settlements]) => ({ rides, settlements, cause: null }),
    (cause: unknown) => ({ rides: null, settlements: [], cause }),
  );
  if (!answer.rides) return <ApiErrorPanel problem={await describeApiProblem(answer.cause)} />;
  const { rides, settlements } = answer;
  const delivered = rides.filter((ride) => ride.status === "DELIVERED");
  const total = (pick: (ride: RiderRide) => number) =>
    sumByCurrency(delivered, pick).map(([currency, sum]) => money(sum, currency)).join(", ") || "0";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl normal-case sm:text-3xl">{t("my-earnings")}</h1>
        <PrintLink href="/motard/rapport/gains" params={{ du: range.from, au: range.to }}>{t("print")}</PrintLink>
      </div>
      <PeriodPicker base="/motard/gains" range={range} t={t} />

      <section className={`${card} grid gap-px overflow-hidden bg-line sm:grid-cols-3`}>
        {(
          [
            ["earned", total((ride) => ride.earning)],
            ["delivered-count", String(delivered.length)],
            ["collected", total((ride) => ride.toCollect)],
          ] as const
        ).map(([key, value]) => (
          <div key={key} className="bg-surface px-5 py-4">
            <p className="text-sm text-muted">{t(key)}</p>
            <p className="mt-1 text-2xl font-bold tabular-nums">{value}</p>
          </div>
        ))}
      </section>

      <section>
        <h2 className="text-xl normal-case">{t("rides")}</h2>
        {rides.length === 0 ? (
          <p className={`${card} mt-3 p-5 text-[15px] text-muted`}>{t("no-rides")}</p>
        ) : (
          <ul className={`${card} mt-3 divide-y divide-line`}>
            {rides.map((ride) => (
              <li key={ride.id}>
                <Link href={`/motard/course/${ride.id}`} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 py-3.5 hover:bg-surface-2">
                  <span className="min-w-0 flex-1 basis-52">
                    <span className="block truncate text-[15px] font-medium">{ride.dropoff.address}</span>
                    <span className="text-sm tabular-nums text-muted">{ride.reference}, {moment(ride.createdAt)}</span>
                  </span>
                  <span className="flex items-center gap-3">
                    <RidePill status={ride.status} t={t} />
                    <span className="min-w-24 text-right font-semibold tabular-nums">
                      {ride.status === "DELIVERED" ? money(ride.earning, ride.currency) : ""}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      <Settlements rows={settlements} kind="RIDER" t={t} money={money} day={moment} printBase="/motard/rapport/cloture" />
    </div>
  );
}
