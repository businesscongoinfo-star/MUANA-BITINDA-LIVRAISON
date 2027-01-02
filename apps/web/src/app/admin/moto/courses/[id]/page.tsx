import Link from "next/link";
import { notFound } from "next/navigation";
import { card } from "@/app/fournisseur/styles";
import { ApiErrorPanel, describeApiProblem } from "@/components/admin-api-error";
import { Facts, RidePill, Trip } from "@/components/moto/bits";
import { RideMap } from "@/components/moto/map";
import { AutoRefresh } from "@/components/moto/refresh";
import { PrintLink } from "@/components/print-link";
import { ApiError } from "@/lib/api";
import { telHref } from "@/lib/contact";
import { currentLocale } from "@/lib/i18n/server";
import { readMoto } from "@/lib/moto/server";
import { motoTools, type MotoKey } from "@/lib/moto/text";
import type { Rider, Stop, TeamRide } from "@/lib/moto/types";
import { isSuperAdmin } from "../../load";
import { AssignRider, CorrectRide, MoveRide } from "./ride-tools";
import { CallForm } from "../../call-form";

export const instant = false;

const pointOf = ({ lat, lng }: Stop) => (lat !== null && lng !== null ? { lat, lng } : null);

export default async function TeamRidePage({ params }: PageProps<"/admin/moto/courses/[id]">) {
  const { id } = await params;
  const { t, money, km, moment, time } = motoTools(await currentLocale());
  const answer = await Promise.all([
    readMoto<TeamRide>(`team/rides/${encodeURIComponent(id)}`),
    readMoto<Rider[]>("team/riders"),
    isSuperAdmin(),
  ]).then(
    ([ride, riders, superAdmin]) => ({ ride, riders, superAdmin, cause: null }),
    (cause: unknown) => ({ ride: null, riders: [], superAdmin: false, cause }),
  );
  if (!answer.ride) {
    if (answer.cause instanceof ApiError && answer.cause.status === 404) notFound();
    return <ApiErrorPanel problem={await describeApiProblem(answer.cause)} />;
  }
  const { ride, riders, superAdmin } = answer;
  // Sans destination ni distance, rien ne peut partir : c'est la première chose à faire.
  const waiting = ["TO_CONFIRM", "NEW", "ACCEPTED"].includes(ride.status) && (ride.addressMissing || ride.price === null);
  const contact = (stop: Stop) => (
    <p className="text-sm text-muted">
      {stop.contactName}{" "}
      <a href={telHref(stop.contactPhone)} className="font-medium text-brand-dark underline-offset-4 hover:underline">{stop.contactPhone}</a>
    </p>
  );
  const journal = [
    ...ride.timeline.map((step) => ({ at: step.at, by: step.by, text: t(`step-${step.status}` as MotoKey) })),
    ...ride.calls.map((call) => ({ at: call.at, by: call.by ?? null, text: [t(`call-${call.outcome}` as MotoKey), call.note].filter(Boolean).join(". ") })),
  ].sort((a, b) => b.at.localeCompare(a.at));

  return (
    <div className="space-y-5">
      <AutoRefresh seconds={15} />
      <div>
        <Link href="/admin/moto/courses" className="inline-flex min-h-11 items-center text-sm font-medium text-muted hover:text-foreground">
          {t("back-rides")}
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="flex flex-wrap items-center gap-3 text-2xl normal-case tabular-nums">
            {ride.reference} <RidePill status={ride.status} t={t} />
          </h1>
          <div className="flex flex-wrap gap-2">
            <PrintLink href="/admin/rapport/moto-bon" params={{ id: ride.id }}>{t("print-slip")}</PrintLink>
            <Link href={ride.trackingPath} target="_blank" className="inline-flex min-h-11 items-center rounded-lg border border-line bg-surface px-3.5 text-sm font-medium hover:border-foreground">
              {t("customer-view")}
            </Link>
          </div>
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] xl:items-start">
        <div className="space-y-5">
          <section className={`${card} overflow-hidden`}>
            <RideMap
              label={t("map-track")}
              pickup={pointOf(ride.pickup)}
              dropoff={pointOf(ride.dropoff)}
              path={ride.live?.path.length ? ride.live.path : ride.path}
              trail={ride.trail}
              rider={ride.live}
              className="h-80"
            />
            <div className="p-5">
              {ride.live?.minutes != null && (
                <p className="mb-4 font-semibold">
                  {t(ride.status === "PICKED_UP" ? "eta-dropoff" : "eta-pickup", { min: ride.live.minutes, km: km(ride.live.km ?? 0) })}
                </p>
              )}
              {ride.live?.late && <p className="mb-4 font-semibold text-warn">{t("signal-lost", { at: time(ride.live.at) })}</p>}
              <Trip from={{ ...ride.pickup, extra: contact(ride.pickup) }} to={{ ...ride.dropoff, extra: contact(ride.dropoff) }} />
            </div>
          </section>

          <section className={`${card} p-5`}>
            <h2 className="text-lg normal-case">{t("details-title")}</h2>
            <Facts
              rows={[
                [t("customer"), `${ride.customer.name}, ${ride.customer.phone}`],
                [t("email"), ride.customer.email],
                [t("seller"), ride.merchantName],
                [t("content"), ride.description],
                [t("items"), ride.items.map((item) => `${item.quantity} ${item.name}`).join(", ")],
                [t("size"), t(`size-${ride.size}` as MotoKey)],
                [t("express"), ride.express ? t("yes") : null],
                [t("wanted"), ride.wantedAt && moment(ride.wantedAt)],
                [t("note"), ride.note],
                [t("code"), ride.code],
                [t("received-who"), ride.receivedBy],
                [t("reason"), ride.reason],
              ]}
            />
          </section>

          <section className={`${card} p-5`}>
            <h2 className="text-lg normal-case">{t("journal")}</h2>
            <ol className="mt-3 space-y-2.5 text-[15px]">
              {journal.map((row, index) => (
                <li key={index} className="grid gap-x-4 sm:grid-cols-[9rem_minmax(0,1fr)]">
                  <time className="text-sm leading-6 tabular-nums text-muted">{moment(row.at)}</time>
                  <span>{row.text}{row.by && <span className="text-muted"> ({row.by})</span>}</span>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <div className="space-y-5">
          {waiting && (
            <section className={`${card} border-brand p-5`}>
              <h2 className="text-lg normal-case">{t("set-destination")}</h2>
              <p className="mt-1 text-[15px] leading-relaxed text-muted">
                {t("set-destination-text", { name: ride.dropoff.contactName, phone: ride.dropoff.contactPhone })}
              </p>
              <CorrectRide key="first" ride={ride} superAdmin={superAdmin} first />
            </section>
          )}
          {ride.status === "TO_CONFIRM" && (
            <section className={`${card} p-5`}>
              <h2 className="text-lg normal-case">{t("call-customer")}</h2>
              <CallForm rideId={ride.id} phone={ride.dropoff.contactPhone} />
            </section>
          )}
          <MoveRide ride={ride} />
          <AssignRider ride={ride} riders={riders} />
          <section className={`${card} p-5`}>
            <h2 className="text-lg normal-case">{t("money")}</h2>
            <Facts
              rows={[
                [t("distance"), ride.distanceKm === null ? t("unknown") : `${km(ride.distanceKm)}${ride.distanceSource === "ROAD" ? "" : ` (${t(`source-${ride.distanceSource}` as MotoKey)})`}`],
                [t("price"), ride.price === null ? t("price-later") : `${money(ride.price, ride.currency)}, ${t(`paid-${ride.payer}` as MotoKey)}`],
                [t("rider-part", { n: ride.riderPercent }), money(ride.expectedEarning, ride.currency)],
                [t("service-earns"), money(ride.expectedService, ride.currency)],
                [t("goods-in"), ride.merchantId ? money(ride.status === "DELIVERED" ? ride.goodsCollected : ride.goodsAmount, ride.currency) : null],
                [t("closing-fee"), ride.closingFee > 0 ? money(ride.closingFee, ride.currency) : null],
                [t("collected"), ride.status === "DELIVERED" ? money(ride.cashCollected, ride.currency) : null],
                [t("settlement"), ride.status === "DELIVERED" ? t(ride.settled ? "settled" : "not-settled") : null],
              ]}
            />
            {!waiting && !ride.settled && ride.status !== "CANCELLED" && <CorrectRide ride={ride} superAdmin={superAdmin} />}
          </section>
        </div>
      </div>
    </div>
  );
}
