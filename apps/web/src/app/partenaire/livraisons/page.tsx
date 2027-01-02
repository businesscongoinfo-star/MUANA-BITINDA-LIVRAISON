import Link from "next/link";
import { connection } from "next/server";
import { button, ghost } from "@/app/fournisseur/styles";
import { ApiErrorPanel, describeApiProblem } from "@/components/admin-api-error";
import { MerchantRides } from "@/components/moto/merchant-rides";
import { PeriodPicker } from "@/components/moto/period-picker";
import { PrintLink } from "@/components/print-link";
import { currentLocale } from "@/lib/i18n/server";
import { rangeOf, rangeQuery, type RangeParams } from "@/lib/moto/range";
import { readMoto } from "@/lib/moto/server";
import { motoTools } from "@/lib/moto/text";
import type { MerchantRide } from "@/lib/moto/types";

export const instant = false;

export default async function PartnerDeliveriesPage({ searchParams }: PageProps<"/partenaire/livraisons">) {
  // La période part d'aujourd'hui : elle se calcule à la demande.
  await connection();
  const params = (await searchParams) as RangeParams & { etat?: string };
  const range = rangeOf(params, "7");
  const open = params.etat === "ouvertes";
  const tools = motoTools(await currentLocale());
  const { t } = tools;
  const answer = await readMoto<MerchantRide[]>(`merchant/rides?${rangeQuery(range)}${open ? "&open=1" : ""}`).then(
    (rides) => ({ rides, cause: null }),
    (cause: unknown) => ({ rides: null, cause }),
  );
  if (!answer.rides) return <ApiErrorPanel problem={await describeApiProblem(answer.cause)} />;
  const closed = ["DELIVERED", "FAILED", "CANCELLED"];
  const rides = open ? answer.rides.filter((ride) => !closed.includes(ride.status)) : answer.rides;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl normal-case sm:text-3xl">{t("deliveries")}</h1>
        <div className="flex flex-wrap gap-2">
          <PrintLink href="/partenaire/rapport/livraisons" params={{ du: range.from, au: range.to }}>{t("print")}</PrintLink>
          <Link href="/partenaire/livraisons/nouvelle" className={button}>{t("new-delivery")}</Link>
        </div>
      </div>
      {open ? (
        <p className="flex flex-wrap items-center gap-3 text-[15px] text-muted">
          {t("only-open")}
          <Link href="/partenaire/livraisons" className={ghost}>{t("all-deliveries")}</Link>
        </p>
      ) : (
        <PeriodPicker base="/partenaire/livraisons" range={range} t={t} />
      )}
      <MerchantRides rides={rides} tools={tools} empty={t("no-deliveries")} />
    </div>
  );
}
