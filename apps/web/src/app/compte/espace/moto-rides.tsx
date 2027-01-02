import Link from "next/link";
import { ghost } from "@/app/fournisseur/styles";
import { RidePill } from "@/components/moto/bits";
import { getSiteSettings } from "@/lib/api";
import { currentLocale } from "@/lib/i18n/server";
import { readMoto, SPACES_DOOR } from "@/lib/moto/server";
import { motoTools } from "@/lib/moto/text";
import type { MyRide, Spaces } from "@/lib/moto/types";

/** Courses à moto du client, et la porte de son espace s'il est motard ou partenaire. */
export async function MyMotoRides() {
  const [rides, spaces, { features }] = await Promise.all([
    readMoto<MyRide[]>("mine").catch(() => [] as MyRide[]),
    readMoto<Spaces>("me").catch(() => null),
    getSiteSettings(),
  ]);
  const inSpace = Boolean(spaces?.rider ?? spaces?.merchant);
  if (rides.length === 0 && !inSpace && !features.moto) return null;
  const { t, money, moment } = motoTools(await currentLocale());
  return (
    <section id="courses-moto" className="mt-8 scroll-mt-20">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg normal-case">{t("my-orders")}</h2>
        <div className="flex flex-wrap gap-2">
          {inSpace && <Link href={SPACES_DOOR} className={ghost}>{t("door-title")}</Link>}
          {features.moto && <Link href="/course-moto" className={ghost}>{t("order")}</Link>}
        </div>
      </div>
      {rides.length > 0 && (
        <ul className="mt-3 divide-y divide-line rounded-xl border border-line bg-surface">
          {rides.map((ride) => (
            <li key={ride.reference} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
              <div className="min-w-0 flex-1 basis-52">
                <p className="truncate text-[15px] font-semibold">{ride.to}</p>
                <p className="text-sm tabular-nums text-muted">{ride.reference}, {moment(ride.createdAt)}</p>
              </div>
              <RidePill status={ride.status} t={t} />
              <p className="font-semibold tabular-nums">{ride.price === null ? t("price-later") : money(ride.price, ride.currency)}</p>
              <Link href={ride.trackingPath} className={ghost}>{t("follow-short")}</Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
