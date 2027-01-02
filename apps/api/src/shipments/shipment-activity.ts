/** Fenêtre du graphique, et période précédente à laquelle on la compare. */
const DAYS = 30;
const DAY_MS = 86_400_000;
/** Brazzaville et Kinshasa : un colis déposé à 23 h 30 compte pour ce jour-là. */
const OFFSET_MS = 60 * 60_000;

type Dated = {
  status: string;
  price?: number | null;
  currency?: string | null;
  createdAt?: unknown;
  deliveredAt?: unknown;
  expectedAt?: unknown;
};

export type ShipmentActivity = {
  /** Un point par jour, du plus ancien à aujourd'hui, jours vides compris. */
  daily: { date: string; created: number; delivered: number }[];
  recent: Period;
  previous: Period;
  /** En route alors que la date de livraison annoncée est passée. */
  late: number;
};

type Period = {
  created: number;
  delivered: number;
  /** Par devise : additionner des francs et des dollars ne veut rien dire. */
  revenues: Record<string, number>;
};

const CLOSED = new Set(['DELIVERED', 'RETURNED', 'CANCELLED']);

function time(value: unknown): number | null {
  if (!value) return null;
  const raw =
    typeof (value as { toDate?: unknown }).toDate === 'function'
      ? (value as { toDate: () => Date }).toDate()
      : value;
  const parsed = new Date(raw as string | number | Date).getTime();
  return Number.isNaN(parsed) ? null : parsed;
}

const dayOf = (at: number) => Math.floor((at + OFFSET_MS) / DAY_MS);
const isoDay = (day: number) => new Date(day * DAY_MS).toISOString().slice(0, 10);

/** Activité des trente derniers jours, comparée aux trente précédents. */
export function shipmentActivity(shipments: Dated[], now = Date.now()): ShipmentActivity {
  const today = dayOf(now);
  const first = today - DAYS + 1;
  const daily = Array.from({ length: DAYS }, (_, index) => ({
    date: isoDay(first + index),
    created: 0,
    delivered: 0,
  }));
  const recent: Period = { created: 0, delivered: 0, revenues: {} };
  const previous: Period = { created: 0, delivered: 0, revenues: {} };
  let late = 0;

  const periodOf = (day: number) =>
    day > today || day < first - DAYS ? null : day >= first ? recent : previous;

  for (const shipment of shipments) {
    const created = time(shipment.createdAt);
    if (created !== null && shipment.status !== 'CANCELLED') {
      const day = dayOf(created);
      const period = periodOf(day);
      if (period) {
        period.created += 1;
        if (shipment.price) {
          const currency = shipment.currency ?? 'USD';
          period.revenues[currency] = (period.revenues[currency] ?? 0) + shipment.price;
        }
        if (day >= first) daily[day - first].created += 1;
      }
    }
    const delivered = shipment.status === 'DELIVERED' ? time(shipment.deliveredAt) : null;
    if (delivered !== null) {
      const day = dayOf(delivered);
      const period = periodOf(day);
      if (period) {
        period.delivered += 1;
        if (day >= first) daily[day - first].delivered += 1;
      }
    }
    const expected = CLOSED.has(shipment.status) ? null : time(shipment.expectedAt);
    if (expected !== null && dayOf(expected) < today) late += 1;
  }

  const round = (period: Period) => ({
    ...period,
    revenues: Object.fromEntries(
      Object.entries(period.revenues).map(([key, sum]) => [key, Math.round(sum * 100) / 100]),
    ),
  });
  return { daily, recent: round(recent), previous: round(previous), late };
}
