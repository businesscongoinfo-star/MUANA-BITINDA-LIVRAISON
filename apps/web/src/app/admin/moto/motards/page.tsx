import { connection } from "next/server";
import { card } from "@/app/fournisseur/styles";
import { ApiErrorPanel } from "@/components/admin-api-error";
import { PrintLink } from "@/components/print-link";
import { PeriodPicker } from "@/components/moto/period-picker";
import { currentLocale } from "@/lib/i18n/server";
import { rangeOf, rangeQuery, type RangeParams } from "@/lib/moto/range";
import { readMoto } from "@/lib/moto/server";
import { motoTools } from "@/lib/moto/text";
import type { DueSummary, MotoSettings, Overview, Rider } from "@/lib/moto/types";
import { Heading } from "../heading";
import { isSuperAdmin, load } from "../load";
import { AddRider, RiderCard } from "./rider-tools";

export const instant = false;

export default async function RidersPage({ searchParams }: PageProps<"/admin/moto/motards">) {
  // La période part d'aujourd'hui : elle se calcule à la demande.
  await connection();
  const range = rangeOf((await searchParams) as RangeParams, "30");
  const { t, money } = motoTools(await currentLocale());
  const { data, problem } = await load(() =>
    Promise.all([
      readMoto<Rider[]>("team/riders"),
      readMoto<Overview>(`team/overview?${rangeQuery(range)}`),
      readMoto<{ riders: DueSummary[] }>("team/due"),
      readMoto<MotoSettings>("team/settings"),
      isSuperAdmin(),
    ]),
  );
  if (!data) return <ApiErrorPanel problem={problem} />;
  const [riders, overview, due, settings, superAdmin] = data;
  const zones = settings.zones.map(({ id, name }) => ({ id, name }));
  const sums = (rows: { currency: string; amount: number }[]) => rows.map((row) => money(row.amount, row.currency)).join(", ") || "0";

  return (
    <div className="space-y-5">
      <Heading title={t("riders")} intro={t("riders-text", { n: settings.riderPercent })}>
        <PrintLink href="/admin/rapport/moto-motards" params={{ du: range.from, au: range.to }}>{t("print")}</PrintLink>
      </Heading>
      {superAdmin ? <AddRider zones={zones} usual={settings.riderPercent} /> : <p className="text-sm text-muted">{t("only-super")}</p>}
      <PeriodPicker base="/admin/moto/motards" range={range} t={t} />
      {riders.length === 0 ? (
        <p className={`${card} p-5 text-[15px] text-muted`}>{t("no-riders")}</p>
      ) : (
        <ul className="space-y-4">
          {riders.map((rider) => {
            const done = overview.riders.filter((row) => row.id === rider.id);
            const owes = due.riders.filter((row) => row.partyId === rider.id);
            const fleet = overview.fleet.find((row) => row.id === rider.id);
            return (
              <li key={rider.id}>
                <RiderCard
                  rider={rider}
                  zones={zones}
                  usual={settings.riderPercent}
                  superAdmin={superAdmin}
                  currency={settings.zones.find((zone) => zone.id === rider.zoneId)?.currency ?? settings.zones[0]?.currency ?? "XAF"}
                  figures={[
                    [t("delivered-count"), String(done.reduce((sum, row) => sum + row.delivered, 0))],
                    [t("earned"), sums(done.map((row) => ({ currency: row.currency, amount: row.earned })))],
                    [t("to-hand-over"), sums(owes.map((row) => ({ currency: row.currency, amount: row.expected })))],
                    [t("in-hand"), String(fleet?.inHand ?? 0)],
                  ]}
                />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
