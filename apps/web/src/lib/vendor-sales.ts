import type { ShopOrderStatus, VendorOrder, VendorProduct } from "@/lib/api";

/**
 * Chiffres du tableau de bord d'un vendeur, calculés depuis ses commandes.
 *
 * Fonctions pures : ni réseau, ni horloge cachée. `today` est un jour
 * (`2026-05-14`) au fuseau de Brazzaville, celui où la boutique travaille.
 */

export type SalesPoint = { day: string; cents: number; orders: number };

export type SalesSummary = {
  /** 84 jours, du plus ancien au plus récent : de quoi faire 12 semaines. */
  series: SalesPoint[];
  salesCents: number;
  previousCents: number;
  orders: number;
  averageCents: number;
};

const DAYS = 84;
const DAY_FORMAT = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Africa/Brazzaville",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function dayKey(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? "" : DAY_FORMAT.format(date);
}

export function shiftDay(day: string, delta: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + delta);
  return date.toISOString().slice(0, 10);
}

/**
 * Où en est vraiment une commande pour la boutique.
 *
 * La boutique avance jusqu'à « prête » ; l'annulation et la remise sont
 * décidées par NATAPHIL sur la commande entière et l'emportent.
 */
export function effectiveStatus(
  order: Pick<VendorOrder, "status" | "orderStatus">,
): ShopOrderStatus {
  return order.orderStatus === "CANCELLED" || order.orderStatus === "DELIVERED"
    ? order.orderStatus
    : order.status;
}

const counts = (order: VendorOrder, currency: string) =>
  order.currency === currency && effectiveStatus(order) !== "CANCELLED";

export function summariseSales(
  orders: VendorOrder[],
  currency: string,
  today: string,
): SalesSummary {
  const series: SalesPoint[] = Array.from({ length: DAYS }, (_, index) => ({
    day: shiftDay(today, index - DAYS + 1),
    cents: 0,
    orders: 0,
  }));
  const byDay = new Map(series.map((point) => [point.day, point]));
  for (const order of orders) {
    if (!counts(order, currency)) continue;
    const point = byDay.get(dayKey(order.createdAt));
    if (!point) continue;
    point.cents += order.subtotalCents;
    point.orders += 1;
  }
  const sum = (points: SalesPoint[]) => points.reduce((total, point) => total + point.cents, 0);
  const recent = series.slice(-30);
  const salesCents = sum(recent);
  const count = recent.reduce((total, point) => total + point.orders, 0);
  return {
    series,
    salesCents,
    previousCents: sum(series.slice(-60, -30)),
    orders: count,
    averageCents: count > 0 ? Math.round(salesCents / count) : 0,
  };
}

export type BestSeller = {
  key: string;
  name: string;
  imageUrl: string | null;
  quantity: number;
  cents: number;
};

export function bestSellers(orders: VendorOrder[], currency: string, limit = 5): BestSeller[] {
  const rows = new Map<string, BestSeller>();
  for (const order of orders) {
    if (!counts(order, currency)) continue;
    for (const line of order.lines) {
      const key = line.productId ?? line.name;
      const row = rows.get(key) ?? {
        key,
        name: line.name,
        imageUrl: line.imageUrl ?? null,
        quantity: 0,
        cents: 0,
      };
      row.quantity += line.quantity;
      row.cents += line.lineTotalCents;
      rows.set(key, row);
    }
  }
  return [...rows.values()].sort((a, b) => b.cents - a.cents).slice(0, limit);
}

/** Articles en vitrine dont il reste cinq exemplaires ou moins. */
export function lowStock(products: VendorProduct[]): VendorProduct[] {
  return products
    .filter((item) => item.published && typeof item.stock === "number" && item.stock <= 5)
    .sort((a, b) => (a.stock ?? 0) - (b.stock ?? 0));
}
