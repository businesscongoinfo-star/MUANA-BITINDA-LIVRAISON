import Link from "next/link";
import { connection } from "next/server";
import { card } from "@/app/fournisseur/styles";
import { ApiErrorPanel } from "@/components/admin-api-error";
import { PeriodPicker } from "@/components/moto/period-picker";
import { PrintLink } from "@/components/print-link";
import { currentLocale } from "@/lib/i18n/server";
import { rangeOf, rangeQuery, type RangeParams } from "@/lib/moto/range";
import { readMoto } from "@/lib/moto/server";
import { motoTools } from "@/lib/moto/text";
import type { Due, Settlement } from "@/lib/moto/types";
import { Heading } from "../heading";
import { isSuperAdmin, load } from "../load";
import { CancelSettlement, SettleForm } from "./settle-form";

export const instant = false;

/** Caisse : ce que chaque motard rend, ce que l'on verse à chaque e-commerçant. */
export default async function CashPage({ searchParams }: PageProps<"/admin/moto/caisse">) {
  // La période part d'aujourd'hui : elle se calcule à la demande.
  await connection();
  const params = (await searchParams) as RangeParams & { qui?: string };
  const range = rangeOf(params, "30");
  const merchants = params.qui === "marchands";
  const { t, money, moment, date } = motoTools(await currentLocale());
  const { data, problem } = await load(() =>
    Promise.all([
      readMoto<{ riders: Due[]; merchants: Due[] }>("team/due"),
      readMoto<Settlement[]>(`team/settlements?${rangeQuery(range)}`),
      isSuperAdmin(),
    ]),
  );
  if (!data) return <ApiErrorPanel problem={problem} />;
  const [due, settlements, superAdmin] = data;
  const groups = merchants ? due.merchants : due.riders;
  const kind = merchants ? "MERCHANT" : "RIDER";
  const rows = settlements.filter((row) => row.kind === kind);

  return (
    <div className="space-y-6">
      <Heading title={t("cash-desk")} intro={t("cash-desk-text")} />
      <nav aria-label={t("cash-desk")} className="flex gap-1 border-b border-line">
        {(
          [
            ["riders", "/admin/moto/caisse", !merchants, due.riders.length],
            ["merchants", "/admin/moto/caisse?qui=marchands", merchants, due.merchants.length],
          ] as const
        ).map(([key, href, on, count]) => (
          <Link
            key={key}
            href={href}
            aria-current={on ? "page" : undefined}
            className={`-mb-px flex min-h-12 items-center gap-2 border-b-[3px] px-4 text-[15px] font-medium ${on ? "border-brand" : "border-transparent text-muted hover:text-foreground"}`}
          >
            {t(key)}
            {count > 0 && <span className="rounded-md bg-amber-500/15 px-2 py-0.5 text-sm font-bold text-warn">{count}</span>}
          </Link>
        ))}
      </nav>

      <section>
        <h2 className="text-xl normal-case">{t(merchants ? "to-pay-out" : "to-collect-from")}</h2>
        {groups.length === 0 ? (
          <p className={`${card} mt-3 p-5 text-[15px] text-muted`}>{t(merchants ? "nothing-to-pay" : "nothing-to-collect")}</p>
        ) : (
          <ul className="mt-3 space-y-4">
            {groups.map((group) => (
              <li key={`${group.partyId}-${group.currency}`} className={`${card} p-5`}>
                <SettleForm key={group.rides.map((ride) => ride.id).join()} due={group} since={date(group.since)} superAdmin={superAdmin} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className="text-xl normal-case">{t("history")}</h2>
        <div className="mt-3"><PeriodPicker base="/admin/moto/caisse" range={range} keep={{ qui: params.qui }} t={t} /></div>
        {rows.length === 0 ? (
          <p className={`${card} mt-4 p-5 text-[15px] text-muted`}>{t("no-closings")}</p>
        ) : (
          <ul className={`${card} mt-4 divide-y divide-line`}>
            {rows.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3 px-5 py-4">
                <div className="min-w-0 flex-1 basis-60">
                  <p className="text-[15px] font-semibold">{row.partyName}</p>
                  <p className="text-sm tabular-nums text-muted">
                    {row.number}, {moment(row.createdAt)}{row.by ? `, ${row.by}` : ""}
                  </p>
                  {row.cancelledAt ? (
                    <p className="text-sm text-danger">{t("cancelled-by", { name: row.cancelledBy ?? "" })}</p>
                  ) : row.walletCredit > 0 ? (
                    <p className="text-sm text-ok">{t("sent-to-wallet", { amount: money(row.walletCredit, row.currency) })}</p>
                  ) : row.walletCredit < 0 ? (
                    <p className="text-sm text-muted">{t("taken-from-wallet", { amount: money(-row.walletCredit, row.currency) })}</p>
                  ) : row.gap !== 0 ? (
                    <p className="text-sm text-warn">{t("gap", { amount: money(row.gap, row.currency) })}</p>
                  ) : null}
                </div>
                <p className={`text-lg font-bold tabular-nums ${row.cancelledAt ? "text-muted line-through" : ""}`}>{money(row.paid, row.currency)}</p>
                <div className="flex flex-wrap gap-2">
                  <PrintLink href="/admin/rapport/moto-cloture" params={{ id: row.id }}>{t("receipt")}</PrintLink>
                  {superAdmin && !row.cancelledAt && <CancelSettlement id={row.id} />}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
