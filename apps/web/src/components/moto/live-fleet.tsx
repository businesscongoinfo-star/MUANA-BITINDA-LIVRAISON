"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { card } from "@/app/fournisseur/styles";
import { IconPhone } from "@/components/icons";
import { RideMap } from "@/components/moto/map";
import { telHref } from "@/lib/contact";
import { callMoto, useMoto } from "@/lib/moto/client";
import type { FleetRider, Point } from "@/lib/moto/types";

const EVERY_MS = 10_000;
const ORDER = { RIDING: 0, FREE: 1, OFF: 2 } as const;
const DOT = { RIDING: "bg-[#f2b61f]", FREE: "bg-[#2fe084]", OFF: "bg-line" } as const;

/**
 * Motards en direct : la carte, et la liste qui dit ce que fait chacun.
 *
 * Relue toutes les dix secondes tant que l'écran est visible. Un motard sans
 * signal reste à sa dernière place, en gris, avec l'heure : c'est justement
 * celui que l'on cherche.
 */
export function LiveFleet({ initial, source, center, rideLinks = false }: {
  initial: FleetRider[];
  /** Route de l'API à relire. */
  source: string;
  center?: Point;
  /** L'équipe ouvre la fiche d'une course ; un e-commerçant n'y a pas accès. */
  rideLinks?: boolean;
}) {
  const { t, time } = useMoto();
  const [riders, setRiders] = useState(initial);
  const [lost, setLost] = useState(false);
  const [focus, setFocus] = useState<{ id: string; n: number } | null>(null);

  useEffect(() => {
    let left = false;
    let timer: ReturnType<typeof setTimeout>;
    const read = async () => {
      clearTimeout(timer);
      if (document.visibilityState === "visible") {
        try {
          const next = await callMoto<FleetRider[]>(source);
          if (left) return;
          setRiders(next);
          setLost(false);
        } catch {
          if (left) return;
          setLost(true);
        }
      }
      timer = setTimeout(read, EVERY_MS);
    };
    timer = setTimeout(read, EVERY_MS);
    const wake = () => document.visibilityState === "visible" && void read();
    document.addEventListener("visibilitychange", wake);
    return () => {
      left = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", wake);
    };
  }, [source]);

  const sorted = [...riders].sort((a, b) => ORDER[a.state] - ORDER[b.state] || a.name.localeCompare(b.name));
  const count = (state: FleetRider["state"]) => riders.filter((rider) => rider.state === state).length;

  return (
    <div className={`${card} overflow-hidden lg:grid lg:grid-cols-[minmax(0,1fr)_22rem]`}>
      <RideMap
        label={t("map-fleet")}
        center={center}
        fleet={sorted.flatMap((rider) =>
          rider.position ? [{ lat: rider.position.lat, lng: rider.position.lng, id: rider.id, name: rider.name, busy: rider.state === "RIDING", lost: !rider.live }] : [],
        )}
        focus={focus}
        roam
        className="h-[52vh] min-h-80 lg:h-[40rem]"
      />
      <div className="border-t border-line lg:max-h-[40rem] lg:overflow-y-auto lg:border-l lg:border-t-0">
        <p className="border-b border-line px-5 py-4 text-sm text-muted">
          {t("live-count", { a: count("RIDING"), b: count("FREE"), c: count("OFF") })}
        </p>
        {lost && <p role="status" className="bg-amber-500/12 px-5 py-3 text-sm text-warn">{t("live-stopped")}</p>}
        <ul className="divide-y divide-line">
          {sorted.map((rider) => {
            const seen = rider.position && time(rider.position.at);
            return (
              <li key={rider.id} className="flex items-start gap-3 px-5 py-4">
                <span aria-hidden className={`mt-1.5 size-3 shrink-0 rounded-full ${DOT[rider.state]}`} />
                <div className="min-w-0 flex-1">
                  {rider.position ? (
                    <button
                      type="button"
                      aria-label={t("position-of", { name: rider.name })}
                      onClick={() => setFocus((last) => ({ id: rider.id, n: (last?.n ?? 0) + 1 }))}
                      className="-my-2.5 flex min-h-11 max-w-full items-center text-left text-[15px] font-semibold underline decoration-line underline-offset-4 hover:decoration-foreground"
                    >
                      <span className="truncate">{rider.name}</span>
                    </button>
                  ) : (
                    <p className="truncate text-[15px] font-semibold">{rider.name}</p>
                  )}
                  <p className="text-sm text-muted">
                    {[t(rider.state === "RIDING" ? "live-riding" : rider.state === "FREE" ? "available" : "paused"), rider.zoneName, rider.plate].filter(Boolean).join(", ")}
                  </p>
                  <p className={`text-sm ${rider.state === "OFF" ? "text-muted" : rider.live ? "text-ok" : "text-warn"}`}>
                    {rider.state === "OFF" ? t("live-off") : !seen ? t("live-never") : t(rider.live ? "live-now" : "live-last", { at: seen })}
                  </p>
                  {rider.rides.map((ride) => {
                    const text = t(ride.status === "PICKED_UP" ? "live-to-dropoff" : "live-to-pickup", { ref: ride.reference, place: ride.address });
                    return rideLinks ? (
                      <Link key={ride.id} href={`/admin/moto/courses/${ride.id}`} className="flex min-h-11 items-center text-sm font-medium text-brand-dark underline decoration-brand/40 underline-offset-4 hover:decoration-brand">
                        {text}
                      </Link>
                    ) : (
                      <p key={ride.id} className="mt-1 text-sm">{text}</p>
                    );
                  })}
                </div>
                <a href={telHref(rider.phone)} aria-label={`${t("call")} ${rider.name}`} className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg border border-line hover:border-foreground">
                  <IconPhone className="size-5" />
                </a>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
