import { card } from "@/app/fournisseur/styles";
import { RidePill } from "@/components/moto/bits";
import type { MotoKey, MotoTools } from "@/lib/moto/text";
import type { MerchantRide } from "@/lib/moto/types";

/** Livraisons d'un e-commerçant, chacune dépliable : étapes, appels, argent. */
export function MerchantRides({ rides, tools, empty }: { rides: MerchantRide[]; tools: MotoTools; empty: string }) {
  const { t, money, moment } = tools;
  if (rides.length === 0) return <p className={`${card} mt-3 p-5 text-[15px] text-muted`}>{empty}</p>;
  return (
    <ul className={`${card} mt-3 divide-y divide-line`}>
      {rides.map((ride) => (
        <li key={ride.id}>
          <details className="group">
            <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 py-4 hover:bg-surface-2 [&::-webkit-details-marker]:hidden">
              <span className="min-w-0 flex-1 basis-60">
                <span className="block truncate text-[15px] font-semibold">{ride.dropoff.contactName}</span>
                <span className="block truncate text-sm text-muted">{ride.addressMissing ? t("address-missing") : ride.dropoff.address}</span>
              </span>
              <span className="hidden text-sm tabular-nums text-muted sm:block">{ride.reference}</span>
              <RidePill status={ride.status} t={t} />
              <span className="min-w-24 text-right font-semibold tabular-nums">
                {ride.goodsAmount > 0 ? money(ride.status === "DELIVERED" ? ride.goodsCollected : ride.goodsAmount, ride.currency) : ""}
              </span>
            </summary>
            <div className="grid gap-5 border-t border-line bg-surface-2/50 px-5 py-4 sm:grid-cols-2">
              <dl className="space-y-1.5 text-[15px]">
                {(
                  [
                    [t("reference"), ride.reference],
                    [t("content"), ride.description],
                    [t("items"), ride.items.map((item) => `${item.quantity} ${item.name}`).join(", ")],
                    [t("phone"), ride.dropoff.contactPhone],
                    [t("the-rider"), ride.riderName],
                    [t("delivery-fee"), ride.price === null ? t("price-later") : `${money(ride.price, ride.currency)}, ${t(`paid-${ride.payer}` as MotoKey)}`],
                    [t("closing-fee"), ride.closingFee > 0 ? money(ride.closingFee, ride.currency) : null],
                    [t("split-net-own"), ride.expected === null || ride.expected < 0 ? null : money(ride.expected, ride.currency)],
                    [t("split-owe-own"), ride.expected !== null && ride.expected < 0 ? money(-ride.expected, ride.currency) : null],
                    [t("net"), ride.net === null ? null : money(ride.net, ride.currency)],
                    [t("received-who"), ride.receivedBy],
                    [t("reason"), ride.reason],
                  ] as const
                )
                  .filter(([, value]) => value)
                  .map(([label, value]) => (
                    <div key={label} className="flex gap-3">
                      <dt className="w-36 shrink-0 text-muted">{label}</dt>
                      <dd className="min-w-0 break-words font-medium">{value}</dd>
                    </div>
                  ))}
              </dl>
              <ol className="space-y-1.5 text-[15px]">
                {[
                  ...ride.timeline.map((step) => ({ at: step.at, text: t(`step-${step.status}` as MotoKey) })),
                  ...ride.calls.map((call) => ({ at: call.at, text: [t(`call-${call.outcome}` as MotoKey), call.note].filter(Boolean).join(". ") })),
                ]
                  .sort((a, b) => a.at.localeCompare(b.at))
                  .map((row, index) => (
                    <li key={index} className="flex gap-3">
                      <time className="w-32 shrink-0 text-sm leading-6 tabular-nums text-muted">{moment(row.at)}</time>
                      <span className="min-w-0">{row.text}</span>
                    </li>
                  ))}
              </ol>
            </div>
          </details>
        </li>
      ))}
    </ul>
  );
}
