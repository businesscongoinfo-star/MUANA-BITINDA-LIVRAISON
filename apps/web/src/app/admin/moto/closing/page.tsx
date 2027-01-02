import { connection } from "next/server";
import Link from "next/link";
import { card } from "@/app/fournisseur/styles";
import { ApiErrorPanel } from "@/components/admin-api-error";
import { AutoRefresh } from "@/components/moto/refresh";
import { PrintLink } from "@/components/print-link";
import { currentLocale } from "@/lib/i18n/server";
import { rangeOf, rangeQuery } from "@/lib/moto/range";
import { readMoto } from "@/lib/moto/server";
import { motoTools, type MotoKey } from "@/lib/moto/text";
import type { TeamRide } from "@/lib/moto/types";
import { CallForm } from "../call-form";
import { Heading } from "../heading";
import { load } from "../load";

export const instant = false;

/** Closing : appeler chaque client des e-commerçants avant d'envoyer une moto. */
export default async function ClosingPage() {
  // La période part d'aujourd'hui : elle se calcule à la demande.
  await connection();
  const { t, money, moment } = motoTools(await currentLocale());
  const range = rangeOf({}, "7");
  const { data, problem } = await load(() => readMoto<TeamRide[]>(`team/rides?${rangeQuery(range)}&open=1`));
  if (!data) return <ApiErrorPanel problem={problem} />;
  const waiting = data
    .filter((ride) => ride.status === "TO_CONFIRM")
    .sort((a, b) => a.calls.length - b.calls.length || a.createdAt.localeCompare(b.createdAt));
  const called = data.filter((ride) => ride.calls.length > 0);
  const confirmed = called.filter((ride) => ride.calls.some((call) => call.outcome === "CONFIRMED"));

  return (
    <div className="space-y-5">
      <AutoRefresh seconds={45} />
      <Heading title={t("closing")} intro={t("closing-text")}>
        <PrintLink href="/admin/rapport/moto-closing" params={{ du: range.from, au: range.to }}>{t("print")}</PrintLink>
      </Heading>
      <p className="text-[15px]">
        {t("closing-summary", { a: waiting.length, b: confirmed.length, c: called.length })}
      </p>
      {waiting.length === 0 ? (
        <p className={`${card} p-5 text-[15px] text-muted`}>{t("closing-empty")}</p>
      ) : (
        <ul className="space-y-4">
          {waiting.map((ride) => (
            <li key={ride.id} className={`${card} grid gap-5 p-5 lg:grid-cols-2`}>
              <div className="min-w-0">
                <p className="text-lg font-semibold">{ride.dropoff.contactName}</p>
                <p className="text-[15px]">{ride.dropoff.address}</p>
                <p className="mt-2 text-[15px] text-muted">{[ride.merchantName, ride.description].filter(Boolean).join(", ")}</p>
                <p className="mt-2 text-xl font-bold tabular-nums">{money(ride.goodsAmount, ride.currency)}</p>
                {ride.calls.length > 0 && (
                  <ul className="mt-3 space-y-1 text-sm text-muted">
                    {ride.calls.map((call, index) => (
                      <li key={index}>{moment(call.at)}: {t(`call-${call.outcome}` as MotoKey)}{call.note ? `, ${call.note}` : ""}</li>
                    ))}
                  </ul>
                )}
                <Link href={`/admin/moto/courses/${ride.id}`} className="mt-3 inline-flex min-h-11 items-center text-sm font-medium text-brand-dark underline underline-offset-4">
                  {t("open-ride", { ref: ride.reference })}
                </Link>
              </div>
              <CallForm rideId={ride.id} phone={ride.dropoff.contactPhone} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
