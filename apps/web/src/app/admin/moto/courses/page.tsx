import Link from "next/link";
import { connection } from "next/server";
import { button, fieldLabel, ghost, input } from "@/app/fournisseur/styles";
import { ApiErrorPanel } from "@/components/admin-api-error";
import { PeriodPicker } from "@/components/moto/period-picker";
import { AutoRefresh } from "@/components/moto/refresh";
import { PrintLink } from "@/components/print-link";
import { currentLocale } from "@/lib/i18n/server";
import { rideFilter, type RideFilters } from "@/lib/moto/filter";
import { rangeOf, type RangeParams } from "@/lib/moto/range";
import { readMoto } from "@/lib/moto/server";
import { motoTools, type MotoKey } from "@/lib/moto/text";
import type { Merchant, Rider, RideStatus, TeamRide } from "@/lib/moto/types";
import { Heading } from "../heading";
import { load } from "../load";
import { RideRows } from "../ride-rows";

export const instant = false;

const STATUSES: RideStatus[] = ["TO_CONFIRM", "NEW", "ACCEPTED", "ASSIGNED", "PICKED_UP", "DELIVERED", "FAILED", "CANCELLED"];
export default async function MotoRidesPage({ searchParams }: PageProps<"/admin/moto/courses">) {
  // La période part d'aujourd'hui : elle se calcule à la demande.
  await connection();
  const params = (await searchParams) as RangeParams & RideFilters;
  const range = rangeOf(params, "7");
  const tools = motoTools(await currentLocale());
  const { t } = tools;
  const filters = { etat: params.etat, motard: params.motard, marchand: params.marchand, q: params.q };
  const { path, match } = rideFilter(range, filters);
  const { data, problem } = await load(() =>
    Promise.all([
      readMoto<TeamRide[]>(path),
      readMoto<Rider[]>("team/riders"),
      readMoto<Merchant[]>("team/merchants"),
    ]),
  );
  if (!data) return <ApiErrorPanel problem={problem} />;
  const [all, riders, merchants] = data;
  const rides = all.filter(match);

  return (
    <div className="space-y-5">
      <AutoRefresh seconds={30} />
      <Heading title={t("rides")}>
        <PrintLink href="/admin/rapport/moto-courses" params={{ ...filters, du: range.from, au: range.to }}>{t("print")}</PrintLink>
        <Link href="/admin/moto/courses/nouvelle" className={button}>{t("new-ride")}</Link>
      </Heading>
      <PeriodPicker base="/admin/moto/courses" range={range} keep={filters} t={t} />
      <form action="/admin/moto/courses" className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.5fr)_repeat(3,minmax(0,1fr))_auto]">
        <input type="hidden" name="du" value={range.from} />
        <input type="hidden" name="au" value={range.to} />
        <label>
          <span className={fieldLabel}>{t("search")}</span>
          <input type="search" name="q" defaultValue={params.q} placeholder={t("search-hint")} className={input} />
        </label>
        <label>
          <span className={fieldLabel}>{t("status")}</span>
          <select name="etat" defaultValue={params.etat ?? ""} className={input}>
            <option value="">{t("all")}</option>
            <option value="ouvertes">{t("only-open-short")}</option>
            {STATUSES.map((status) => (
              <option key={status} value={status}>{t(`status-${status}` as MotoKey)}</option>
            ))}
          </select>
        </label>
        <label>
          <span className={fieldLabel}>{t("the-rider")}</span>
          <select name="motard" defaultValue={params.motard ?? ""} className={input}>
            <option value="">{t("all")}</option>
            {riders.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
          </select>
        </label>
        <label>
          <span className={fieldLabel}>{t("seller")}</span>
          <select name="marchand" defaultValue={params.marchand ?? ""} className={input}>
            <option value="">{t("all")}</option>
            {merchants.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
          </select>
        </label>
        <button type="submit" className={ghost}>{t("filter")}</button>
      </form>
      <p role="status" className="text-sm text-muted">{t("rides-count", { n: rides.length })}</p>
      <RideRows rides={rides} tools={tools} empty={t("no-rides")} />
    </div>
  );
}
