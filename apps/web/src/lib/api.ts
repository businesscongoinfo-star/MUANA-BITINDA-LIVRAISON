export const API_URL =
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api";

export type ShipmentStatus =
  | "PENDING"
  | "CONFIRMED"
  | "PICKED_UP"
  | "IN_TRANSIT"
  | "OUT_FOR_DELIVERY"
  | "DELIVERED"
  | "RETURNED"
  | "CANCELLED";

export type ShipmentPriority = "STANDARD" | "EXPRESS" | "SAME_DAY";

export const STATUS_LABELS: Record<ShipmentStatus, string> = {
  PENDING: "Enregistrée",
  CONFIRMED: "Confirmée",
  PICKED_UP: "Récupérée",
  IN_TRANSIT: "En transit",
  OUT_FOR_DELIVERY: "En livraison",
  DELIVERED: "Livrée",
  RETURNED: "Retournée",
  CANCELLED: "Annulée",
};

export const STATUS_FLOW: ShipmentStatus[] = [
  "PENDING",
  "CONFIRMED",
  "PICKED_UP",
  "IN_TRANSIT",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
];

export const PRIORITY_LABELS: Record<ShipmentPriority, string> = {
  STANDARD: "Standard",
  EXPRESS: "Express",
  SAME_DAY: "Jour même",
};

export type TrackingEvent = {
  status: ShipmentStatus;
  location: string | null;
  note: string | null;
  createdAt: string;
};

export type PublicTracking = {
  trackingNumber: string;
  status: ShipmentStatus;
  priority: ShipmentPriority;
  description: string | null;
  expectedAt: string | null;
  deliveredAt: string | null;
  createdAt: string;
  originAgency: { name: string; city: string } | null;
  destinationAgency: { name: string; city: string } | null;
  recipient: { fullName: string; city: string | null };
  events: TrackingEvent[];
  /** true quand l'API sert le jeu de données de démonstration. */
  demo?: boolean;
};

export type Shipment = {
  id: string;
  trackingNumber: string;
  status: ShipmentStatus;
  priority: ShipmentPriority;
  description: string | null;
  quantity: number;
  weightKg: number | null;
  price: number | null;
  currency: "USD" | "CDF";
  paymentStatus: "UNPAID" | "PARTIALLY_PAID" | "PAID" | "REFUNDED";
  createdAt: string;
  expectedAt: string | null;
  deliveredAt: string | null;
  sender: { id: string; fullName: string; phone: string; city: string | null };
  recipient: { id: string; fullName: string; phone: string; city: string | null };
  originAgency: { id: string; code: string; name: string; city: string } | null;
  destinationAgency: { id: string; code: string; name: string; city: string } | null;
  courier: { id: string; fullName: string; phone: string | null } | null;
};

export type Paginated<T> = {
  data: T[];
  meta: { total: number; page: number; pageSize: number; totalPages: number };
  /** true quand l'API sert le jeu de données de démonstration. */
  demo?: boolean;
};

/** Erreur API normalisée : le message NestJS est extrait quand il existe. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function parse<T>(response: Response): Promise<T> {
  const text = await response.text();
  const body = text ? JSON.parse(text) : null;

  if (!response.ok) {
    const message = Array.isArray(body?.message)
      ? body.message.join(" · ")
      : (body?.message ?? `Erreur ${response.status}`);
    throw new ApiError(message, response.status);
  }

  return body as T;
}

export async function getTracking(
  trackingNumber: string,
): Promise<PublicTracking | null> {
  const response = await fetch(
    `${API_URL}/shipments/track/${encodeURIComponent(trackingNumber)}`,
    { cache: "no-store" },
  );

  if (response.status === 404) return null;
  return parse<PublicTracking>(response);
}

export async function listShipments(params: {
  status?: string;
  search?: string;
  page?: number;
}): Promise<Paginated<Shipment>> {
  const query = new URLSearchParams();
  if (params.status) query.set("status", params.status);
  if (params.search) query.set("search", params.search);
  if (params.page) query.set("page", String(params.page));
  query.set("pageSize", "20");

  const response = await fetch(`${API_URL}/shipments?${query}`, {
    cache: "no-store",
  });
  return parse<Paginated<Shipment>>(response);
}

export async function createShipment(input: Record<string, unknown>) {
  const response = await fetch(`${API_URL}/shipments`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
  return parse<Shipment>(response);
}

export async function updateStatus(
  id: string,
  body: { status: ShipmentStatus; location?: string; note?: string },
) {
  const response = await fetch(`${API_URL}/shipments/${id}/status`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return parse<Shipment>(response);
}

export function formatDate(value: string | null): string {
  if (!value) return "—";
  return new Intl.DateTimeFormat("fr-FR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

export function formatMoney(
  amount: number | null,
  currency: "USD" | "CDF" = "USD",
): string {
  if (amount === null) return "—";
  return new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(amount);
}
