import type { ReactNode } from "react";
import type { MotoKey, MotoTools } from "@/lib/moto/text";
import type { RideStatus } from "@/lib/moto/types";

/** Petites pièces communes aux écrans de livraison, côté serveur comme client. */

const TONES: Record<RideStatus, string> = {
  TO_CONFIRM: "bg-amber-500/15 text-warn",
  NEW: "bg-amber-500/15 text-warn",
  ACCEPTED: "bg-sky-500/15 text-info",
  ASSIGNED: "bg-sky-500/15 text-info",
  PICKED_UP: "bg-sky-500/15 text-info",
  DELIVERED: "bg-emerald-500/15 text-ok",
  FAILED: "bg-rose-500/15 text-danger",
  CANCELLED: "bg-surface-2 text-muted",
};

export function RidePill({ status, t }: { status: RideStatus; t: MotoTools["t"] }) {
  return (
    <span className={`inline-block whitespace-nowrap rounded-md px-2 py-1 text-[13px] font-semibold ${TONES[status]}`}>
      {t(`status-${status}` as MotoKey)}
    </span>
  );
}

export function Message({ tone, children }: { tone: "ok" | "danger" | "warn"; children: ReactNode }) {
  const style = {
    warn: "bg-amber-500/12 text-warn",
    danger: "bg-rose-500/12 text-danger",
    ok: "bg-emerald-500/12 text-ok",
  }[tone];
  return (
    <p role={tone === "danger" ? "alert" : "status"} className={`rounded-lg px-4 py-3 text-[15px] ${style}`}>
      {children}
    </p>
  );
}

/** Les deux adresses, reliées comme sur la carte. */
export function Trip({
  from,
  to,
}: {
  from: { address: string; details?: string | null; extra?: ReactNode };
  to: { address: string; details?: string | null; extra?: ReactNode };
}) {
  return (
    <ol className="relative">
      <span aria-hidden className="absolute bottom-6 left-[7px] top-4 w-0.5 bg-line" />
      {[from, to].map((stop, index) => (
        <li key={index} className="relative pb-4 pl-7 last:pb-0">
          <span
            aria-hidden
            className={`absolute left-0 top-1 size-4 rounded-full border-[3px] bg-surface ${
              index === 0 ? "border-[#0f9d58]" : "border-[#d23b32]"
            }`}
          />
          <p className="text-[15px] font-semibold leading-snug">{stop.address}</p>
          {stop.details && <p className="text-sm text-muted">{stop.details}</p>}
          {stop.extra}
        </li>
      ))}
    </ol>
  );
}

export function Facts({ rows }: { rows: [label: string, value: ReactNode][] }) {
  return (
    <dl className="divide-y divide-line text-[15px]">
      {rows
        .filter(([, value]) => value !== null && value !== undefined && value !== "")
        .map(([label, value]) => (
          <div key={label} className="flex items-baseline justify-between gap-4 py-2.5">
            <dt className="shrink-0 text-muted">{label}</dt>
            <dd className="min-w-0 break-words text-right font-medium">{value}</dd>
          </div>
        ))}
    </dl>
  );
}
