import { rangeQuery, type Range } from "./range";
import type { TeamRide } from "./types";

export type RideFilters = { etat?: string; motard?: string; marchand?: string; q?: string };

const CLOSED = ["DELIVERED", "FAILED", "CANCELLED"];
const plain = (text: string) => text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** La liste à l'écran et son impression partagent ce filtre. */
export function rideFilter(range: Range, { etat, motard, marchand, q }: RideFilters) {
  const query = new URLSearchParams(rangeQuery(range));
  // Une course d'hier encore ouverte reste à faire aujourd'hui.
  if (!etat || !CLOSED.includes(etat)) query.set("open", "1");
  if (motard) query.set("rider", motard);
  if (marchand) query.set("merchant", marchand);
  const words = plain(q ?? "").split(/\s+/).filter(Boolean);
  const match = (ride: TeamRide) => {
    if (etat === "ouvertes" ? CLOSED.includes(ride.status) : etat && ride.status !== etat) return false;
    const text = plain(
      [ride.reference, ride.customer.name, ride.customer.phone, ride.dropoff.contactName, ride.dropoff.contactPhone, ride.dropoff.address, ride.pickup.address, ride.merchantName, ride.riderName].join(" "),
    );
    return words.every((word) => text.includes(word));
  };
  return { path: `team/rides?${query}`, match };
}
