import Link from "next/link";
import { card } from "@/app/fournisseur/styles";
import { RidePill } from "@/components/moto/bits";
import type { MotoTools } from "@/lib/moto/text";
import type { TeamRide } from "@/lib/moto/types";

/** Courses de l'équipe : une ligne mène à la fiche. */
export function RideRows({ rides, tools, empty }: { rides: TeamRide[]; tools: MotoTools; empty: string }) {
  const { t, money, moment } = tools;
  if (rides.length === 0) return <p className={`${card} mt-3 p-5 text-[15px] text-muted`}>{empty}</p>;
  return (
    <ul className={`${card} mt-3 divide-y divide-line`}>
      {rides.map((ride) => (
        <li key={ride.id}>
          <Link
            href={`/admin/moto/courses/${ride.id}`}
            className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 px-5 py-3.5 hover:bg-surface-2 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1.6fr)_minmax(0,0.9fr)_8.5rem_7.5rem]"
          >
            <span className="min-w-0">
              <span className="block font-semibold tabular-nums">{ride.reference}</span>
              <span className="block truncate text-sm text-muted">{moment(ride.createdAt)}</span>
            </span>
            <span className="col-span-2 min-w-0 text-[15px] max-lg:order-last lg:col-span-1">
              <span className="block truncate">{ride.dropoff.address}</span>
              <span className="block truncate text-sm text-muted">{ride.merchantName ?? ride.customer.name}</span>
            </span>
            <span className="hidden min-w-0 truncate text-[15px] lg:block">
              {ride.riderName ?? <span className="text-muted">{t("no-rider")}</span>}
            </span>
            <span className="justify-self-end lg:justify-self-start"><RidePill status={ride.status} t={t} /></span>
            <span className="hidden text-right font-semibold tabular-nums lg:block">
              {ride.price === null ? <span className="text-sm text-warn">{t("price-later")}</span> : money(ride.price, ride.currency)}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
