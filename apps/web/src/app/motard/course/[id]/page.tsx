import Link from "next/link";
import { notFound } from "next/navigation";
import { button, card, ghost } from "@/app/fournisseur/styles";
import { ApiErrorPanel, describeApiProblem } from "@/components/admin-api-error";
import { IconPhone } from "@/components/icons";
import { Facts, RidePill, Trip } from "@/components/moto/bits";
import { RideMap } from "@/components/moto/map";
import { PrintLink } from "@/components/print-link";
import { ApiError } from "@/lib/api";
import { telHref } from "@/lib/contact";
import { currentLocale } from "@/lib/i18n/server";
import { readMoto } from "@/lib/moto/server";
import { motoTools } from "@/lib/moto/text";
import type { RiderRide, Stop } from "@/lib/moto/types";
import { PositionSharing } from "../../position";
import { RideActions } from "../../ride-actions";

export const instant = false;

const pointOf = ({ lat, lng }: Stop) => (lat !== null && lng !== null ? { lat, lng } : null);
/** Guidage de l'application de cartes du téléphone ; sans point, l'adresse écrite. */
const guideTo = (stop: Stop, city: string) => {
  const target = stop.lat !== null ? `${stop.lat},${stop.lng}` : `${stop.address}, ${city}`;
  return `https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=${encodeURIComponent(target)}`;
};

/** Une course, vue du guidon : où aller, qui appeler, combien encaisser. */
export default async function RiderRidePage({ params }: PageProps<"/motard/course/[id]">) {
  const { id } = await params;
  const { t, money, km, moment } = motoTools(await currentLocale());
  const answer = await readMoto<RiderRide>(`rider/rides/${encodeURIComponent(id)}`).then(
    (ride) => ({ ride, cause: null }),
    (cause: unknown) => ({ ride: null, cause }),
  );
  if (!answer.ride) {
    if (answer.cause instanceof ApiError && [403, 404].includes(answer.cause.status)) notFound();
    return <ApiErrorPanel problem={await describeApiProblem(answer.cause)} />;
  }
  const { ride } = answer;
  const moving = ride.status === "ASSIGNED" || ride.status === "PICKED_UP";
  // L'étape en cours décide de l'adresse et de la personne mises en avant.
  const next = ride.status === "PICKED_UP" ? ride.dropoff : ride.pickup;

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] lg:items-start">
      <div className="space-y-5">
        <div>
          <Link href="/motard" className="inline-flex min-h-11 items-center text-sm font-medium text-muted hover:text-foreground">
            {t("back-rides")}
          </Link>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-2xl normal-case tabular-nums">{ride.reference}</h1>
            <RidePill status={ride.status} t={t} />
          </div>
        </div>

        {moving && (
          <section className={`${card} p-5`}>
            <h2 className="text-base normal-case text-muted">{t(ride.status === "PICKED_UP" ? "go-dropoff" : "go-pickup")}</h2>
            <p className="mt-1 text-xl font-semibold leading-snug">{next.address}</p>
            {next.details && <p className="mt-1 text-[15px] text-muted">{next.details}</p>}
            <p className="mt-2 text-[15px]">{next.contactName}</p>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <a href={telHref(next.contactPhone)} className={`${ghost} min-h-13`}>
                <IconPhone className="size-5" />
                {t("call")}
              </a>
              <a href={guideTo(next, ride.zoneName)} target="_blank" rel="noopener noreferrer" className={`${ghost} min-h-13`}>
                {t("navigate")}
              </a>
            </div>
          </section>
        )}
        <PositionSharing active={moving} />
        {moving && <RideActions key={ride.status} ride={ride} requireCode={Boolean(ride.requireCode)} />}

        <section className={`${card} p-5`}>
          <Trip
            from={{ ...ride.pickup, extra: <p className="text-sm text-muted">{ride.pickup.contactName}</p> }}
            to={{ ...ride.dropoff, extra: <p className="text-sm text-muted">{ride.dropoff.contactName}</p> }}
          />
          <div className="mt-3 border-t border-line">
            <Facts
              rows={[
                [t("you-earn"), `${money(ride.earning, ride.currency)} (${ride.percent} %)`],
                [t(ride.status === "DELIVERED" ? "collected" : "to-collect"), money(ride.toCollect, ride.currency)],
                [t("content"), ride.description],
                [t("items"), ride.items.map((item) => `${item.quantity} ${item.name}`).join(", ")],
                [t("seller"), ride.merchantName],
                [t("note"), ride.note],
                [t("wanted"), ride.wantedAt && moment(ride.wantedAt)],
                [t("distance"), ride.distanceKm === null ? null : km(ride.distanceKm)],
                [t("received-who"), ride.receivedBy],
                [t("reason"), ride.reason],
                [t("closed"), ride.closedAt && moment(ride.closedAt)],
              ]}
            />
          </div>
          <div className="mt-4">
            <PrintLink href="/motard/rapport/bon" params={{ id: ride.id }}>{t("print-slip")}</PrintLink>
          </div>
        </section>
        {!moving && (
          <Link href="/motard" className={`${button} w-full`}>
            {t("back-rides")}
          </Link>
        )}
      </div>

      <div className={`${card} overflow-hidden lg:sticky lg:top-24`}>
        <RideMap
          label={t("map-track")}
          pickup={pointOf(ride.pickup)}
          dropoff={pointOf(ride.dropoff)}
          path={ride.path}
          className="h-80 lg:h-[36rem]"
        />
      </div>
    </div>
  );
}
