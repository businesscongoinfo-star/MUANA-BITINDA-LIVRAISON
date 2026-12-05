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
export type PaymentStatus = "UNPAID" | "PARTIALLY_PAID" | "PAID" | "REFUNDED";
export type Currency = "USD" | "CDF";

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

export const PAYMENT_LABELS: Record<PaymentStatus, string> = {
  UNPAID: "Non payé",
  PARTIALLY_PAID: "Partiellement payé",
  PAID: "Payé",
  REFUNDED: "Remboursé",
};

/** Transitions autorisées — miroir de la machine à états de l'API. */
export const ALLOWED_TRANSITIONS: Record<ShipmentStatus, ShipmentStatus[]> = {
  PENDING: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["PICKED_UP", "CANCELLED"],
  PICKED_UP: ["IN_TRANSIT", "RETURNED", "CANCELLED"],
  IN_TRANSIT: ["OUT_FOR_DELIVERY", "RETURNED"],
  OUT_FOR_DELIVERY: ["DELIVERED", "RETURNED"],
  DELIVERED: ["RETURNED"],
  RETURNED: [],
  CANCELLED: [],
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
  lengthCm: number | null;
  widthCm: number | null;
  heightCm: number | null;
  declaredValue: number | null;
  price: number | null;
  currency: Currency;
  paymentStatus: PaymentStatus;
  notes: string | null;
  createdAt: string;
  updatedAt?: string;
  expectedAt: string | null;
  pickedUpAt?: string | null;
  deliveredAt: string | null;
  cancelledAt?: string | null;
  sender: { id: string; fullName: string; phone: string; city: string | null };
  recipient: { id: string; fullName: string; phone: string; city: string | null };
  originAgency: { id: string; code: string; name: string; city: string } | null;
  destinationAgency: {
    id: string;
    code: string;
    name: string;
    city: string;
  } | null;
  courier: { id: string; fullName: string; phone: string | null } | null;
  events?: TrackingEvent[];
  demo?: boolean;
};

export type Customer = {
  id: string;
  type: "INDIVIDUAL" | "COMPANY";
  fullName: string;
  phone: string;
  email: string | null;
  address: string | null;
  city: string | null;
  taxId: string | null;
  notes: string | null;
  isActive: boolean;
  createdAt: string;
  counts?: { sent: number; received: number };
};

export type Agency = {
  id: string;
  code: string;
  name: string;
  city: string;
  address: string | null;
  phone: string | null;
  isActive: boolean;
  counts?: { shipments: number };
};

export type Courier = {
  id: string;
  fullName: string;
  phone: string | null;
  agencyId?: string | null;
};

export type Stats = {
  total: number;
  active: number;
  delivered: number;
  cancelled: number;
  revenue: number | null;
  customers: number;
  agencies: number;
  byStatus: Record<ShipmentStatus, number>;
  demo?: boolean;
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

const json = (body: unknown) => ({
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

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
  priority?: string;
  search?: string;
  customerId?: string;
  courierId?: string;
  agencyId?: string;
  page?: number;
  pageSize?: number;
}): Promise<Paginated<Shipment>> {
  const query = new URLSearchParams();
  if (params.status) query.set("status", params.status);
  if (params.priority) query.set("priority", params.priority);
  if (params.search) query.set("search", params.search);
  if (params.customerId) query.set("customerId", params.customerId);
  if (params.courierId) query.set("courierId", params.courierId);
  if (params.agencyId) query.set("agencyId", params.agencyId);
  if (params.page) query.set("page", String(params.page));
  query.set("pageSize", String(params.pageSize ?? 20));

  const response = await fetch(`${API_URL}/shipments?${query}`, {
    cache: "no-store",
  });
  return parse<Paginated<Shipment>>(response);
}

export async function getShipment(id: string): Promise<Shipment | null> {
  const response = await fetch(`${API_URL}/shipments/${id}`, {
    cache: "no-store",
  });
  if (response.status === 404) return null;
  return parse<Shipment>(response);
}

export async function createShipment(input: Record<string, unknown>) {
  const response = await fetch(`${API_URL}/shipments`, {
    method: "POST",
    ...json(input),
  });
  return parse<Shipment>(response);
}

export async function updateStatus(
  id: string,
  body: { status: ShipmentStatus; location?: string; note?: string },
) {
  const response = await fetch(`${API_URL}/shipments/${id}/status`, {
    method: "PATCH",
    ...json(body),
  });
  return parse<Shipment>(response);
}

export async function getStats(): Promise<Stats> {
  const response = await fetch(`${API_URL}/shipments/stats`, {
    cache: "no-store",
  });
  return parse<Stats>(response);
}

export async function listCouriers(): Promise<Courier[]> {
  const response = await fetch(`${API_URL}/shipments/couriers`, {
    cache: "no-store",
  });
  return parse<Courier[]>(response);
}

export async function listCustomers(params: {
  search?: string;
  type?: string;
  page?: number;
  pageSize?: number;
} = {}): Promise<Paginated<Customer>> {
  const query = new URLSearchParams();
  if (params.search) query.set("search", params.search);
  if (params.type) query.set("type", params.type);
  if (params.page) query.set("page", String(params.page));
  query.set("pageSize", String(params.pageSize ?? 50));

  const response = await fetch(`${API_URL}/customers?${query}`, {
    cache: "no-store",
  });
  return parse<Paginated<Customer>>(response);
}

export async function getCustomer(id: string): Promise<Customer | null> {
  const response = await fetch(`${API_URL}/customers/${id}`, {
    cache: "no-store",
  });
  if (response.status === 404) return null;
  return parse<Customer>(response);
}

export async function createCustomer(input: Record<string, unknown>) {
  const response = await fetch(`${API_URL}/customers`, {
    method: "POST",
    ...json(input),
  });
  return parse<Customer>(response);
}

/** Retrouve un client par son numéro de téléphone (espace client). */
export async function findCustomerByPhone(
  phone: string,
): Promise<Customer | null> {
  const result = await listCustomers({ search: phone, pageSize: 50 });
  const digits = phone.replace(/\D/g, "").slice(-9);
  const match = result.data.find(
    (customer) =>
      customer.isActive &&
      customer.phone.replace(/\D/g, "").endsWith(digits),
  );
  return match ?? null;
}

export async function listAgencies(
  params: { city?: string; pageSize?: number } = {},
): Promise<Paginated<Agency>> {
  const query = new URLSearchParams();
  if (params.city) query.set("city", params.city);
  query.set("pageSize", String(params.pageSize ?? 50));

  const response = await fetch(`${API_URL}/agencies?${query}`, {
    cache: "no-store",
  });
  return parse<Paginated<Agency>>(response);
}

export async function createAgency(input: Record<string, unknown>) {
  const response = await fetch(`${API_URL}/agencies`, {
    method: "POST",
    ...json(input),
  });
  return parse<Agency>(response);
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

export function formatDay(value: string | null): string {
  if (!value) return "—";
  return new Intl.DateTimeFormat("fr-FR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(value));
}

export function formatMoney(
  amount: number | null,
  currency: Currency = "USD",
): string {
  if (amount === null) return "—";
  return new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(amount);
}
