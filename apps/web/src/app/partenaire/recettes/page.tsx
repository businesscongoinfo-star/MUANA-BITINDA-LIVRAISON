import { connection } from "next/server";
import { card } from "@/app/fournisseur/styles";
import { ApiErrorPanel, describeApiProblem } from "@/components/admin-api-error";
import { Facts } from "@/components/moto/bits";
import { PeriodPicker } from "@/components/moto/period-picker";
import { Settlements } from "@/components/moto/settlements";
import { PrintLink } from "@/components/print-link";
import { currentLocale } from "@/lib/i18n/server";
import { rangeOf, rangeQuery, type RangeParams } from "@/lib/moto/range";
import { readMoto } from "@/lib/moto/server";
import { motoTools } from "@/lib/moto/text";
import type { MerchantHome, Settlement } from "@/lib/moto/types";

export const instant = false;

/** Recettes : ce que l'on doit encore à l'e-commerçant, et ce qui lui a été versé. */
export default async function PartnerIncomePage({ searchParams }: PageProps<"/partenaire/recettes">) {
  // La période part d'aujourd'hui : elle se calcule à la demande.
  await connection();
  const range = rangeOf((await searchParams) as RangeParams, "30");
  const { t, money, moment, date } = motoTools(await currentLocale());
  const answer = await Promise.all([
    readMoto<MerchantHome>(`merchant?${rangeQuery(range)}`),
    readMoto<Settlement[]>(`merchant/settlements?${rangeQuery(range)}`),
  ]).then(
    ([home, settlements]) => ({ home, settlements, cause: null }),
    (cause: unknown) => ({ home: null, settlements: [], cause }),
  );
  if (!answer.home) return <ApiErrorPanel problem={await describeApiProblem(answer.cause)} />;
  const { due } = answer.home;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl normal-case sm:text-3xl">{t("income")}</h1>
        <PrintLink href="/partenaire/rapport/recettes" params={{ du: range.from, au: range.to }}>{t("print")}</PrintLink>
      </div>
      <section>
        <h2 className="text-xl normal-case">{t("to-receive")}</h2>
        {due.length === 0 ? (
          <p className={`${card} mt-3 p-5 text-[15px] text-muted`}>{t("nothing-due")}</p>
        ) : (
          <div className="mt-3 grid gap-4 lg:grid-cols-2">
            {due.map((row) => (
              <div key={row.currency} className={`${card} p-5 sm:p-6`}>
                <p className="text-3xl font-bold tabular-nums tracking-tight">{money(row.expected, row.currency)}</p>
                <p className="mt-1 text-[15px] text-muted">{t("due-since", { n: row.count, date: date(row.since) })}</p>
                <div className="mt-4 border-t border-line">
                  <Facts
                    rows={[
                      [t("goods-in"), money(row.goods, row.currency)],
                      [t("fees-yours"), row.fees ? `− ${money(row.fees, row.currency)}` : null],
                      [t("closing-fee"), row.closingFees ? `− ${money(row.closingFees, row.currency)}` : null],
                    ]}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
      <PeriodPicker base="/partenaire/recettes" range={range} t={t} />
      <Settlements rows={answer.settlements} kind="MERCHANT" t={t} money={money} day={moment} printBase="/partenaire/rapport/versement" />
    </div>
  );
}
