import type { CargoCategory, Role } from "@mb/shared";
import type { MailFailureReason } from "./mail-failure";
import { DEFAULT_BRAND } from "./brand";

/**
 * Adresse de base de l'API.
 *
 * Les deux contextes passent par le relais du site (`/api-proxy`) : le
 * navigateur reste sur son propre domaine (aucun CORS, aucune adresse figée
 * au build) et le serveur Next relaie vers `API_PROXY_TARGET`, lu à
 * l'exécution.
 *
 * `NEXT_PUBLIC_API_URL` est **ignorée** : figée au build, elle a déjà pointé
 * vers un déploiement Vercel mis en pause (compte bloqué) — le rendu serveur
 * échouait alors sur toutes les pages qui lisent l'API (page des talons
 * d'étiquette en panne). `API_PROXY_TARGET` est la seule source de vérité en
 * production, comme le documente `src/app/api-proxy/…/route.ts`.
 */
function resolveApiUrl(): string {
  // Navigateur : chemin relatif → le site lui-même, via le relais interne
  // (`/api-proxy`, voir `src/app/api-proxy/…/route.ts`).
  if (typeof window !== "undefined") return "/api-proxy";

  // Côté serveur, `fetch` exige une URL absolue : on vise l'API directement.
  // `API_PROXY_TARGET` est lu à l'exécution (pas au build).
  //
  // Repli sur l'API locale — et surtout PAS sur `NEXT_PUBLIC_SITE_URL` ni
  // `RENDER_EXTERNAL_URL` : ces deux-là désignent le site lui-même, et le
  // rendu serveur s'envoyait alors des requêtes à sa propre adresse
  // (`/api/…` n'existe pas côté Next) — pages lentes ou bloquées au lieu
  // d'un échec net. Sans variable, le message d'erreur est immédiat et le
  // diagnostic (« API_PROXY_TARGET manquant ») saute aux yeux.
  const origin = (process.env.API_PROXY_TARGET ?? "http://127.0.0.1:3001")
    .trim()
    .replace(/\/+$/, "");
  return `${origin}/api`;
}

export const API_URL = resolveApiUrl();

/* --------------------------------------------------------------- réseau */

/**
 * Délai maximal d'une requête vers l'API.
 *
 * Sur un hébergement aux ressources modestes (Render gratuit : 512 Mo), un
 * `fetch` sans plafond contre une API endormie ou injoignable suspend le rendu
 * serveur de la page… jusqu'à ce que la plateforme tue la requête (502). Les
 * pages qui n'appellent pas l'API répondaient, les autres non : c'est ce
 * clignotement qu'on supprime ici.
 *
 * 8 s par défaut : au-delà, l'API est considérée comme indisponible et
 * l'écran bascule sur son repli. Réglable par `API_TIMEOUT_MS` (borné
 * entre 1 et 30 s).
 */
const API_TIMEOUT_MS = Math.min(
  30_000,
  Math.max(1_000, Number(process.env.API_TIMEOUT_MS) || 8_000),
);

/**
 * `fetch` vers l'API, borné dans le temps.
 *
 * Même signature que `fetch` : remplacer `fetch(` par `apiFetch(` suffit.
 * Une coupure (délai dépassé, DNS, connexion refusée) devient un `ApiError`
 * de statut 503, comparable aux réponses d'erreur du serveur : les écrans qui
 * testent `cause.status` ou le message continuent de fonctionner, et ceux qui
 * retombent sur un repli (`getSiteSettings`, `getShopSettings`…) le font sans
 * changer.
 *
 * Côté navigateur seulement : une requête déjà annulée par l'appelant (changement
 * de page) n'est pas transformée en erreur, elle est relayée telle quelle.
 */
export async function apiFetch(
  input: RequestInfo | URL,
  init?: RequestInit,
  /** Délai propre à l'appel (ms). Les lectures lourdes (synthèse financière
   * qui lit toute la collection) montent leur plafond sans modifier le
   * défaut de 8 s des pages courantes. */
  timeoutMs?: number,
): Promise<Response> {
  const controller = new AbortController();
  const delay = Math.min(30_000, Math.max(1_000, timeoutMs || API_TIMEOUT_MS));
  const timer = setTimeout(() => controller.abort(), delay);
  // Respecte une annulation éventuelle venue de l'appelant.
  const outer = init?.signal;
  if (outer) {
    if (outer.aborted) controller.abort();
    else outer.addEventListener("abort", () => controller.abort(), { once: true });
  }
  try {
    // NB : `fetch` natif ici, et non `apiFetch` (ce serait une récursion infinie).
    return await globalThis.fetch(input, { ...init, signal: controller.signal });
  } catch (cause) {
    if (outer?.aborted) throw cause;
    throw new ApiError(
      `Le serveur ne répond pas (${delay / 1000} s).`,
      503,
    );
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Options `fetch` pour une **lecture publique** (pages du site).
 *
 * Deux effets, tous deux voulus :
 *  - la réponse est gardée 2 minutes par le cache serveur de Next : la page
 *    s'affiche instantanément à la visite suivante ;
 *  - surtout, si l'API est endormie au moment de la régénération, Next
 *    **resert la dernière réponse connue** au lieu de vider la section :
 *    l'affichage des données ne dépend plus du réveil exact de l'API.
 *
 * Les données personnelles (espace client, administration) n'utilisent jamais
 * ceci : elles restent en `cache: "no-store"`.
 */
const publicRead = { next: { revalidate: 120 } } as const;


/**
 * Session courante transportée jusqu'à l'API.
 *
 * Le serveur Next.js la fabrique à partir du cookie `mb_session` (voir
 * `server-api.ts`) ; le navigateur la fournit à partir de Firebase
 * (`currentIdToken`). Sans session, seules les routes publiques répondent.
 */
export type ApiSession = { token: string | null };

const NO_SESSION: ApiSession = { token: null };

/** En-têtes d'authentification (vides quand il n'y a pas de session). */
function authHeaders(session: ApiSession): Record<string, string> {
  return session.token ? { authorization: `Bearer ${session.token}` } : {};
}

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
/**
 * Devises proposées au guichet — miroir de `apps/api/src/common/enums.ts`.
 * L'entreprise travaille avec la Chine, la Turquie, les Émirats, le Nigeria,
 * l'Afrique centrale et de l'Ouest : une seule devise obligerait à convertir
 * à la main et fausserait les recettes.
 */
export type Currency =
  | "USD"
  | "EUR"
  | "GBP"
  | "CNY"
  | "AED"
  | "TRY"
  | "NGN"
  | "ZAR"
  | "XAF"
  | "XOF"
  | "CDF"
  | "AOA"
  | "RWF"
  | "KES"
  | "MAD";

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
  originCountry?: string;
  destinationCountry?: string;
  originCity?: string | null;
  destinationCity?: string | null;
  originAgency: { name: string; city: string } | null;
  destinationAgency: { name: string; city: string } | null;
  /**
   * Destinataire réduit au strict nécessaire.
   *
   * Le nom complet n'est plus servi publiquement (page indexable) : seule la
   * ville aide le client à reconnaître son colis. Les 4 derniers chiffres du
   * téléphone, second facteur du suivi vérifié, ne sont jamais renvoyés.
   */
  recipient: { city: string | null } | null;
  sender?: { city: string | null } | null;
  events: TrackingEvent[];
  /** true quand l'API sert le jeu de données de démonstration. */
  demo?: boolean;
};

/**
 * Rôle d'une fiche équipe.
 *
 * Le type vient du paquet partagé (`@mb/shared`) : une seule définition pour
 * l'API, l'interface et les tests. Les quatre rôles d'origine gardent leur
 * sens, les quinze autres précisent un métier.
 */
export type UserRole = Role;

export type TeamMember = {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  role: UserRole;
  isActive: boolean;
  countries: string[];
  permissions: string[];
  agencyId: string | null;
  lastConnectionAt: string | null;
  createdAt: string;
  agency: {
    id: string;
    code: string;
    name: string;
    city: string;
    country: string;
  } | null;
  stats?: { assigned: number; delivered: number };
  demo?: boolean;
  /** Double authentification active sur ce compte. */
  twoFactorEnabled?: boolean;
};

export type TeamOverview = {
  total: number;
  active: number;
  inactive: number;
  byRole: Partial<Record<UserRole, number>>;
  byCountry: { code: string; count: number }[];
};

export type Shipment = {
  id: string;
  trackingNumber: string;
  status: ShipmentStatus;
  priority: ShipmentPriority;
  originCountry: string;
  destinationCountry: string;
  originCity: string | null;
  destinationCity: string | null;
  description: string | null;
  quantity: number;
  weightKg: number | null;
  /** Nature de la marchandise (supplément de prix). */
  cargoCategory?: CargoCategory | null;
  lengthCm: number | null;
  widthCm: number | null;
  heightCm: number | null;
  declaredValue: number | null;
  /** TOTAL du colis (prix de base + frais additionnels éventuels). */
  price: number | null;
  currency: Currency;
  paymentStatus: PaymentStatus;
  /** Détail des frais inclus dans `price` (« dont taxe… »). */
  extras?: { label: string; amount: number }[];
  notes: string | null;
  createdAt: string;
  updatedAt?: string;
  expectedAt: string | null;
  pickedUpAt?: string | null;
  deliveredAt: string | null;
  cancelledAt?: string | null;
  // `null` quand la fiche client a été supprimée depuis la création du colis :
  // l'écran affiche le reste du talon plutôt que de tomber en panne.
  sender: {
    id: string;
    fullName: string;
    phone: string;
    city: string | null;
    email?: string | null;
  } | null;
  recipient: {
    id: string;
    fullName: string;
    phone: string;
    city: string | null;
    email?: string | null;
  } | null;
  originAgency: { id: string; code: string; name: string; city: string } | null;
  destinationAgency: {
    id: string;
    code: string;
    name: string;
    city: string;
  } | null;
  courier: { id: string; fullName: string; phone: string | null } | null;
  /** E-mail saisi au guichet comme propriétaire du colis. */
  ownerEmail?: string | null;
  /** Adresse qui a réellement reçu le message automatique. */
  notifyEmail?: string | null;
  events?: TrackingEvent[];
  demo?: boolean;
  /** Bureaux concernés par le dossier (voir vague 4). */
  officeIds?: string[];
  /** Bureaux de transit, dans l'ordre. */
  itinerary?: string[];
  transportMode?: TransportMode | null;
  serviceLevel?: ServiceLevel | null;
  containerId?: string | null;
  supplier?: string | null;
  clientRef?: string | null;
  volumeM3?: number | null;
  photoUrl?: string | null;
  availableForPickup?: boolean;
  /** Étapes d'itinéraire (réception physique par bureau). */
  stops?: ShipmentStop[];
  /** File de notifications du dossier. */
  notifications?: QueueEntry[];
  /** Rubriques du bureau (tableau de bord uniquement). */
  buckets?: OfficeBucket[];
  officeRole?: "ORIGIN" | "TRANSIT" | "DESTINATION" | null;
  overdue?: boolean;
};

/** Mode de transport retenu par l'entreprise. */
export type TransportMode = "AIR" | "SEA" | "ROAD" | "RAIL";
export type ServiceLevel = "STANDARD" | "EXPRESS";

/** Étape d'itinéraire : « annoncé » n'est pas « reçu ». */
export type ShipmentStop = {
  id: string;
  shipmentId: string;
  agencyId: string;
  position: number;
  status: "ANNOUNCED" | "DEPARTED" | "RECEIVED" | "TRANSFERRED" | "CLOSED";
  announcedAt: string;
  departedAt: string | null;
  receivedAt: string | null;
  receivedByName: string | null;
  weightKg: number | null;
  condition: string | null;
  photoUrls?: string[];
  note: string | null;
};

export type OfficeBucket =
  | "INCOMING"
  | "PREPARING"
  | "IN_TRANSIT"
  | "ARRIVED"
  | "TO_RECEIVE"
  | "READY_FOR_PICKUP"
  | "TO_DELIVER"
  | "DELIVERED"
  | "INCIDENTS";

/** Message de la file d'envoi. */
export type QueueEntry = {
  id: string;
  shipmentId: string;
  trackingNumber: string;
  event: string;
  channel: "email" | "sms";
  status: "PENDING" | "SENDING" | "SENT" | "DELIVERED" | "FAILED" | "RETRY" | "SKIPPED";
  recipient: string | null;
  recipientName: string | null;
  subject: string | null;
  body: string | null;
  attempts: number;
  maxAttempts: number;
  nextAttemptAt: string | null;
  lastError: string | null;
  provider: string | null;
  providerStatus: string | null;
  sentAt: string | null;
  createdAt: string;
};

export type InboxMessage = {
  id: string;
  agencyId: string;
  shipmentId: string;
  trackingNumber: string;
  kind: "NEW_SHIPMENT" | "TRANSFER" | "RECEIVED" | "INCIDENT";
  title: string;
  body: string | null;
  readAt: string | null;
  createdAt: string;
};

export type Incident = {
  id: string;
  shipmentId: string | null;
  trackingNumber: string | null;
  agencyId: string | null;
  type: string;
  severity: string;
  status: "OPEN" | "IN_PROGRESS" | "RESOLVED" | "REJECTED";
  description: string;
  resolution: string | null;
  openedByName: string | null;
  /** Photos jointes à la déclaration (avarie, colis ouvert…). */
  photos?: string[];
  createdAt: string;
  updatedAt: string;
};

export type Container = {
  id: string;
  number: string;
  sealNumber: string | null;
  billOfLading: string | null;
  transportMode: TransportMode;
  departurePort: string | null;
  arrivalPort: string | null;
  departureAt: string | null;
  arrivalAt: string | null;
  carrier: string | null;
  status: string;
  shipments?: number;
  parcels?: number;
  weightKg?: number;
};

/** Tableau de bord d'un bureau : rubriques, compteurs, dossiers. */
export type OfficeBoard = Paginated<Shipment> & {
  counts: Record<OfficeBucket, number>;
  labels: Record<OfficeBucket, string>;
  agencyId: string | null;
};

export type Customer = {
  id: string;
  type: "INDIVIDUAL" | "COMPANY";
  fullName: string;
  phone: string;
  email: string | null;
  address: string | null;
  city: string | null;
  /** Pays du client (ISO 3166-1 alpha-2) ; absent sur les fiches anciennes. */
  country?: string | null;
  /** Langue de correspondance (`fr`, `en`, `pt`). */
  preferredLocale?: string | null;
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
  country: string;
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
  byCountry?: { code: string; count: number }[];
  /** Trente derniers jours, jour par jour ; absent d'une API plus ancienne. */
  daily?: { date: string; created: number; delivered: number }[];
  recent?: StatsPeriod;
  /** Les trente jours d'avant, pour comparer. */
  previous?: StatsPeriod;
  /** En route alors que la date annoncée est passée. */
  late?: number;
  demo?: boolean;
};

export type StatsPeriod = {
  created: number;
  delivered: number;
  /** Un montant par devise. */
  revenues: Record<string, number>;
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
    /** Motif stable renvoyé par l'API, pour traduire ou réagir sans lire la phrase. */
    readonly code?: string,
  ) {
    super(message);
  }
}

async function parse<T>(response: Response): Promise<T> {
  const text = await response.text();
  // Une page HTML (interstitiel de réveil Render, 404 d'un proxy) n'est pas
  // du JSON : sans cette garde, `JSON.parse` lève une exception muette et
  // l'écran n'affiche qu'un message d'erreur générique. On la traite comme
  // une réponse d'erreur portant son vrai code HTTP.
  let body: { message?: unknown; code?: unknown } | null = null;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      if (response.ok) {
        throw new ApiError(
          `Réponse illisible de l'API (statut ${response.status}).`,
          502,
        );
      }
    }
  }

  if (!response.ok) {
    const message = Array.isArray(body?.message)
      ? body.message.join(" · ")
      : (typeof body?.message === "string"
          ? body.message
          : `Erreur ${response.status}`);
    throw new ApiError(
      message,
      response.status,
      typeof body?.code === "string" ? body.code : undefined,
    );
  }

  return body as T;
}

/** Appel générique d'une route : corps en JSON, erreur lisible en `ApiError`. */
export async function callApi<T>(
  path: string,
  session: ApiSession = NO_SESSION,
  init: { method?: string; body?: unknown; timeoutMs?: number } = {},
): Promise<T> {
  const response = await apiFetch(
    `${API_URL}${path}`,
    {
      method: init.method ?? (init.body === undefined ? "GET" : "POST"),
      cache: "no-store",
      headers: {
        ...(init.body === undefined ? {} : { "content-type": "application/json" }),
        ...authHeaders(session),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    },
    init.timeoutMs,
  );
  return parse<T>(response);
}

const json = (body: unknown, session: ApiSession) => ({
  headers: { "content-type": "application/json", ...authHeaders(session) },
  body: JSON.stringify(body),
});

export async function getTracking(
  trackingNumber: string,
  session: ApiSession = NO_SESSION,
): Promise<PublicTracking | null> {
  const response = await apiFetch(
    `${API_URL}/shipments/track/${encodeURIComponent(trackingNumber)}`,
    { cache: "no-store", headers: authHeaders(session) },
  );

  if (response.status === 404) return null;
  return parse<PublicTracking>(response);
}

export async function listShipments(
  params: {
    status?: string;
    priority?: string;
    destinationCountry?: string;
    originCountry?: string;
    search?: string;
    customerId?: string;
    courierId?: string;
    agencyId?: string;
    containerId?: string;
    page?: number;
    pageSize?: number;
  },
  session: ApiSession = NO_SESSION,
): Promise<Paginated<Shipment>> {
  const query = new URLSearchParams();
  if (params.status) query.set("status", params.status);
  if (params.priority) query.set("priority", params.priority);
  if (params.destinationCountry) {
    query.set("destinationCountry", params.destinationCountry);
  }
  if (params.originCountry) query.set("originCountry", params.originCountry);
  if (params.search) query.set("search", params.search);
  if (params.customerId) query.set("customerId", params.customerId);
  if (params.courierId) query.set("courierId", params.courierId);
  if (params.agencyId) query.set("agencyId", params.agencyId);
  if (params.containerId) query.set("containerId", params.containerId);
  if (params.page) query.set("page", String(params.page));
  query.set("pageSize", String(params.pageSize ?? 20));

  const response = await apiFetch(`${API_URL}/shipments?${query}`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return parse<Paginated<Shipment>>(response);
}

export async function getShipment(
  id: string,
  session: ApiSession = NO_SESSION,
): Promise<Shipment | null> {
  const response = await apiFetch(
    `${API_URL}/shipments/${id}`,
    {
      cache: "no-store",
      headers: authHeaders(session),
    },
    // Détail complet (colis + clients + agences + agents) : sur Render gratuit
    // au réveil, le défaut de 8 s coupait la fiche avant la réponse.
    20_000,
  );
  if (response.status === 404) return null;
  return parse<Shipment>(response);
}

export async function createShipment(
  input: Record<string, unknown>,
  session: ApiSession = NO_SESSION,
) {
  const response = await apiFetch(`${API_URL}/shipments`, {
    method: "POST",
    ...json(input, session),
  });
  return parse<Shipment>(response);
}

/** Corrige une expédition (trajet, poids, prix, notes, échéance…). */
export async function updateShipment(
  id: string,
  input: Record<string, unknown>,
  session: ApiSession = NO_SESSION,
): Promise<Shipment> {
  const response = await apiFetch(`${API_URL}/shipments/${id}`, {
    method: "PATCH",
    ...json(input, session),
  });
  return parse<Shipment>(response);
}

// ---------------------------------------------------------------------------
// Module inter-bureaux (vague 4)
// ---------------------------------------------------------------------------

/** Tableau de bord d'un bureau : 9 rubriques + filtres. */
export async function getOfficeBoard(
  params: {
    agencyId?: string;
    bucket?: string;
    search?: string;
    originAgencyId?: string;
    destinationAgencyId?: string;
    originCountry?: string;
    destinationCountry?: string;
    originCity?: string;
    destinationCity?: string;
    transportMode?: string;
    createdFrom?: string;
    createdTo?: string;
    etaFrom?: string;
    etaTo?: string;
    page?: number;
    pageSize?: number;
  },
  session: ApiSession = NO_SESSION,
): Promise<OfficeBoard> {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") query.set(key, String(value));
  }
  query.set("pageSize", String(params.pageSize ?? 15));

  const response = await apiFetch(`${API_URL}/offices/board?${query}`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return parse<OfficeBoard>(response);
}

/** Messages internes du bureau + compteur de nouveautés. */
export async function getOfficeInbox(session: ApiSession = NO_SESSION) {
  const response = await apiFetch(`${API_URL}/offices/inbox`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return parse<{ data: InboxMessage[]; unread: number; agencyId: string | null }>(
    response,
  );
}

export async function markInboxRead(
  ids: string[] | undefined,
  session: ApiSession = NO_SESSION,
) {
  const response = await apiFetch(`${API_URL}/offices/inbox/read`, {
    method: "POST",
    ...json({ ids }, session),
  });
  return parse<{ updated: number; unread: number }>(response);
}

/** Réception physique d'un colis (scan du QR / du numéro de suivi). */
export async function receiveShipment(
  id: string,
  input: {
    trackingNumber?: string;
    weightKg?: number;
    volumeM3?: number;
    condition?: "GOOD" | "DAMAGED" | "PARTIAL" | "MISSING";
    availableForPickup?: boolean;
    courierId?: string;
    photoUrls?: string[];
    note?: string;
    location?: string;
  },
  session: ApiSession = NO_SESSION,
) {
  const response = await apiFetch(`${API_URL}/shipments/${id}/receive`, {
    method: "POST",
    ...json(input, session),
  });
  return parse(response);
}

/** Colis disponible au retrait. */
export async function markAvailable(id: string, session: ApiSession = NO_SESSION) {
  const response = await apiFetch(`${API_URL}/shipments/${id}/available`, {
    method: "POST",
    ...json({}, session),
  });
  return parse(response);
}

export type DeliveryProof = {
  receivedBy: string;
  relation: "RECIPIENT" | "FAMILY" | "COLLEAGUE" | "OTHER";
  /** Tracé SVG dans un cadre de 999 × 400. */
  signature: string | null;
  noSignatureReason: "UNABLE" | "REFUSED" | "DEVICE" | null;
  photoUrl: string | null;
  deliveredAt: string;
  /** Réservé au personnel : absent de la version lue par le client. */
  pieceId?: string | null;
  note?: string | null;
  handedByName?: string | null;
};

/** Remise du colis contre preuve (clôture du dossier). */
export async function confirmPickup(
  id: string,
  input: {
    pickedUpBy: string;
    relation: DeliveryProof["relation"];
    signature?: string;
    noSignatureReason?: DeliveryProof["noSignatureReason"];
    pieceId?: string;
    photoUrl?: string;
    note?: string;
  },
  session: ApiSession = NO_SESSION,
) {
  const response = await apiFetch(`${API_URL}/shipments/${id}/pickup`, {
    method: "POST",
    ...json(input, session),
  });
  return parse(response);
}

/** Preuve de livraison, et si le colis peut être remis maintenant. */
export async function getDeliveryProof(id: string, session: ApiSession) {
  const response = await apiFetch(`${API_URL}/shipments/${id}/proof`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return parse<{ proof: DeliveryProof | null; deliverable: boolean }>(response);
}

/** La même preuve, pour le client connecté. */
export async function getClientDeliveryProof(id: string, session: ApiSession) {
  const response = await apiFetch(`${API_URL}/client/shipments/${id}/proof`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return parse<{ proof: DeliveryProof | null }>(response);
}

export type ScannedShipment = {
  id: string;
  trackingNumber: string;
  status: ShipmentStatus;
  quantity: number;
  originCity: string | null;
  destinationCity: string | null;
  recipientName: string | null;
  /** Étapes proposées d'un geste ; les statuts finaux se posent sur la fiche. */
  next: ShipmentStatus[];
  deliverable: boolean;
};

/** Colis correspondant à une étiquette scannée. */
export async function scanShipment(trackingNumber: string, session: ApiSession) {
  const response = await apiFetch(
    `${API_URL}/shipments/scan/${encodeURIComponent(trackingNumber)}`,
    { cache: "no-store", headers: authHeaders(session) },
  );
  return parse<ScannedShipment>(response);
}

/** Transmission du dossier au bureau suivant (réception à confirmer). */
export async function transferShipment(
  id: string,
  input: { toAgencyId: string; reference?: string; note?: string; transportMode?: string },
  session: ApiSession = NO_SESSION,
) {
  const response = await apiFetch(`${API_URL}/shipments/${id}/transfer`, {
    method: "POST",
    ...json(input, session),
  });
  return parse(response);
}

/** Départ physique du colis du bureau courant. */
export async function departShipment(
  id: string,
  input: { reference?: string; note?: string },
  session: ApiSession = NO_SESSION,
) {
  const response = await apiFetch(`${API_URL}/shipments/${id}/depart`, {
    method: "POST",
    ...json(input, session),
  });
  return parse(response);
}

/** Chronologie unique d'un dossier. */
export async function getTimeline(id: string, session: ApiSession = NO_SESSION) {
  const response = await apiFetch(`${API_URL}/shipments/${id}/timeline`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return parse<{
    shipmentId: string;
    trackingNumber: string;
    events: (TrackingEvent & {
      event?: string;
      agencyId?: string | null;
      actorName?: string | null;
      attachments?: string[];
    })[];
    stops: ShipmentStop[];
    itinerary: string[];
    officeIds: string[];
  }>(response);
}

/** File de notifications (supervision). */
export async function listNotificationQueue(
  params: { status?: string; shipmentId?: string; page?: number; pageSize?: number },
  session: ApiSession = NO_SESSION,
) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") query.set(key, String(value));
  }
  const response = await apiFetch(`${API_URL}/notifications/queue?${query}`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return parse<
    Paginated<QueueEntry> & { counts: Record<string, number> }
  >(response);
}

/** Lance le worker (cron ou bouton « Traiter la file »). */
export async function runNotificationQueue(limit = 20, session: ApiSession = NO_SESSION) {
  const response = await apiFetch(`${API_URL}/notifications/queue/run`, {
    method: "POST",
    ...json({ limit }, session),
  });
  return parse<{
    processed: number;
    sent: number;
    failed: number;
    scheduled: number;
    skipped: number;
  }>(response);
}

/** Relance un message en échec. */
export async function retryNotification(id: string, session: ApiSession = NO_SESSION) {
  const response = await apiFetch(`${API_URL}/notifications/queue/${id}/retry`, {
    method: "POST",
    ...json({}, session),
  });
  return parse(response);
}

/** Incidents et réclamations. */
export async function listIncidents(
  params: { status?: string; agencyId?: string; page?: number; pageSize?: number },
  session: ApiSession = NO_SESSION,
) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") query.set(key, String(value));
  }
  const response = await apiFetch(`${API_URL}/incidents?${query}`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return parse<Paginated<Incident>>(response);
}

export async function createIncident(
  input: {
    shipmentId?: string;
    type: string;
    severity?: string;
    description: string;
    photoUrls?: string[];
  },
  session: ApiSession = NO_SESSION,
) {
  const response = await apiFetch(`${API_URL}/incidents`, {
    method: "POST",
    ...json(input, session),
  });
  return parse<Incident>(response);
}

export async function updateIncident(
  id: string,
  input: { status?: string; resolution?: string; severity?: string },
  session: ApiSession = NO_SESSION,
) {
  const response = await apiFetch(`${API_URL}/incidents/${id}`, {
    method: "PATCH",
    ...json(input, session),
  });
  return parse<Incident>(response);
}

/** Conteneurs et groupages. */
export async function listContainers(session: ApiSession = NO_SESSION) {
  const response = await apiFetch(`${API_URL}/containers`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return parse<Container[]>(response);
}

export async function createContainer(
  input: Record<string, unknown>,
  session: ApiSession = NO_SESSION,
) {
  const response = await apiFetch(`${API_URL}/containers`, {
    method: "POST",
    ...json(input, session),
  });
  return parse<Container>(response);
}

export async function updateStatus(
  id: string,
  body: { status: ShipmentStatus; location?: string; note?: string },
  session: ApiSession = NO_SESSION,
) {
  const response = await apiFetch(`${API_URL}/shipments/${id}/status`, {
    method: "PATCH",
    ...json(body, session),
  });
  return parse<Shipment>(response);
}

export async function getStats(
  session: ApiSession = NO_SESSION,
): Promise<Stats> {
  const response = await apiFetch(`${API_URL}/shipments/stats`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return parse<Stats>(response);
}

export async function listCouriers(
  session: ApiSession = NO_SESSION,
): Promise<Courier[]> {
  const response = await apiFetch(`${API_URL}/shipments/couriers`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return parse<Courier[]>(response);
}

export async function listCustomers(
  params: {
    search?: string;
    type?: string;
    page?: number;
    pageSize?: number;
  } = {},
  session: ApiSession = NO_SESSION,
): Promise<Paginated<Customer>> {
  const query = new URLSearchParams();
  if (params.search) query.set("search", params.search);
  if (params.type) query.set("type", params.type);
  if (params.page) query.set("page", String(params.page));
  query.set("pageSize", String(params.pageSize ?? 50));

  const response = await apiFetch(`${API_URL}/customers?${query}`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return parse<Paginated<Customer>>(response);
}

export async function getCustomer(
  id: string,
  session: ApiSession = NO_SESSION,
): Promise<Customer | null> {
  const response = await apiFetch(`${API_URL}/customers/${id}`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  if (response.status === 404) return null;
  return parse<Customer>(response);
}

export async function createCustomer(
  input: Record<string, unknown>,
  session: ApiSession = NO_SESSION,
) {
  const response = await apiFetch(`${API_URL}/customers`, {
    method: "POST",
    ...json(input, session),
  });
  return parse<Customer>(response);
}

/** Corrige la fiche d'un client (nom, téléphone, e-mail, ville, adresse…). */
/** Fiche telle que la liste des doublons la présente. */
export type DuplicateCustomer = {
  id: string;
  fullName: string;
  phone: string;
  email: string | null;
  city: string | null;
  country: string | null;
  createdAt: string | null;
  shipments: number;
};

export type DuplicateGroup = {
  phone: string;
  keep: DuplicateCustomer;
  merge: DuplicateCustomer[];
};

/**
 * Fiches clients en double, regroupées par numéro de téléphone.
 *
 * Le guichet crée une fiche à la volée : deux agents le même jour produisent
 * deux dossiers pour une même personne, avec des colis répartis entre les deux.
 */
export async function listCustomerDuplicates(
  session: ApiSession = NO_SESSION,
): Promise<DuplicateGroup[]> {
  const response = await apiFetch(`${API_URL}/customers/duplicates`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return parse<DuplicateGroup[]>(response);
}

/** Fusionne des fiches en double dans celle qui porte l'historique. */
export async function mergeCustomerDuplicates(
  input: { keepId: string; mergeIds: string[] },
  session: ApiSession = NO_SESSION,
): Promise<{ merged: number; shipmentsMoved: number; message: string }> {
  const response = await apiFetch(`${API_URL}/customers/merge`, {
    method: "POST",
    ...json(input, session),
  });
  return parse(response);
}

export async function updateCustomer(
  id: string,
  input: Record<string, unknown>,
  session: ApiSession = NO_SESSION,
): Promise<Customer> {
  const response = await apiFetch(`${API_URL}/customers/${id}`, {
    method: "PATCH",
    ...json(input, session),
  });
  return parse<Customer>(response);
}

/**
 * Supprime définitivement la fiche d'un client.
 *
 * `DELETE /customers/:id` efface le document quand aucune expédition ne cite
 * la personne, et répond 409 quand elle est expéditrice ou destinataire : les
 * reçus et le suivi doivent garder le nom. L'appelant affiche alors la réponse
 * et propose la désactivation (`isActive: false`), qui coupe l'espace client
 * sans toucher aux dossiers.
 */
export async function deleteCustomer(
  id: string,
  session: ApiSession = NO_SESSION,
): Promise<void> {
  const response = await apiFetch(
    `${API_URL}/customers/${encodeURIComponent(id)}`,
    {
      method: "DELETE",
      headers: authHeaders(session),
    },
  );
  await parse<void>(response);
}

/** Retrouve un client par son numéro de téléphone (espace client). */
export async function findCustomerByPhone(
  phone: string,
  session: ApiSession = NO_SESSION,
): Promise<Customer | null> {
  const result = await listCustomers({ pageSize: 100 }, session);
  const digits = phone.replace(/\D/g, "").slice(-9);
  const match = result.data.find(
    (customer) =>
      customer.isActive && customer.phone.replace(/\D/g, "").endsWith(digits),
  );
  return match ?? null;
}

export async function listAgencies(
  params: { city?: string; country?: string; pageSize?: number } = {},
  session: ApiSession = NO_SESSION,
): Promise<Paginated<Agency>> {
  const query = new URLSearchParams();
  if (params.city) query.set("city", params.city);
  if (params.country) query.set("country", params.country);
  query.set("pageSize", String(params.pageSize ?? 50));

  const response = await apiFetch(`${API_URL}/agencies?${query}`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return parse<Paginated<Agency>>(response);
}

export type AgencyAdminInput = {
  fullName: string;
  email: string;
  phone?: string;
  password?: string;
};

/** Crée l'agence et, s'il est fourni, son responsable (créé avec elle). */
export type AgencyAdminResult = {
  id?: string;
  fullName?: string;
  email?: string;
  initialPassword?: string;
  accountCreated?: boolean;
  error?: string;
};

export async function createAgency(
  input: Record<string, unknown> & { admin?: AgencyAdminInput },
  session: ApiSession = NO_SESSION,
): Promise<Agency & { admin?: AgencyAdminResult }> {
  const response = await apiFetch(`${API_URL}/agencies`, {
    method: "POST",
    ...json(input, session),
  });
  return parse<Agency & { admin?: AgencyAdminResult }>(response);
}

/** Modification d'une agence : nom, code, ville, coordonnées, ouverture. */
export async function updateAgency(
  id: string,
  input: {
    name?: string;
    code?: string;
    city?: string;
    country?: string;
    address?: string | null;
    phone?: string | null;
    isActive?: boolean;
  },
  session: ApiSession = NO_SESSION,
): Promise<Agency> {
  const response = await apiFetch(`${API_URL}/agencies/${encodeURIComponent(id)}`, {
    method: "PATCH",
    ...json(input, session),
  });
  return parse<Agency>(response);
}

/**
 * Suppression d'une agence.
 *
 * L'API efface la fiche quand l'agence n'a jamais traité de colis et répond
 * 409 quand elle en a : dans ce cas, l'appelant affiche le message et propose
 * la fermeture. L'historique n'est jamais rendu illisible.
 */
/**
 * Nomme (ou retire) le responsable d'une agence existante.
 *
 * `userId` rattache un agent déjà enregistré ; `fullName` + `email` créent une
 * nouvelle fiche ; `revoke` retire la fonction sans supprimer le compte.
 */
/** Un tarif de la grille par corridor. */
export type ShippingRate = {
  id: string;
  fromCountry: string;
  toCountry: string;
  perKgCents: number;
  perM3Cents: number;
  minimumCents: number;
  minimumKg: number;
  currency: string;
  leadTime: string;
  mode: string;
  active: boolean;
  note: string;
};

export async function listShippingRates(
  session: ApiSession = NO_SESSION,
): Promise<ShippingRate[]> {
  const response = await apiFetch(`${API_URL}/catalog/rates`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return parse<ShippingRate[]>(response);
}

export async function saveShippingRate(
  input: Partial<ShippingRate> & {
    /** Montants exprimés en **centimes**, jamais en unités décimales. */
    perKgCents?: number;
    perM3Cents?: number;
    minimumCents?: number;
  },
  session: ApiSession = NO_SESSION,
): Promise<ShippingRate> {
  const response = await apiFetch(`${API_URL}/catalog/rates`, {
    method: "POST",
    ...json(input, session),
  });
  return parse<ShippingRate>(response);
}

/** Supplément de prix appliqué à une catégorie de marchandise. */
export type CategoryFee = {
  /** Majoration en pourcentage du fret (16 = +16 %). */
  percent: number;
  /** Supplément fixe au kilo facturable, en centimes. */
  perKgCents: number;
  /** Devise du supplément fixe (`USD` par défaut). */
  currency?: string;
  /** `false` : la catégorie suit le tarif standard. */
  active: boolean;
  note: string;
};

export async function listCategoryFees(
  session: ApiSession = NO_SESSION,
): Promise<Record<CargoCategory, CategoryFee>> {
  const response = await apiFetch(`${API_URL}/catalog/rates/categories`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return parse<Record<CargoCategory, CategoryFee>>(response);
}

export async function saveCategoryFees(
  input: Partial<Record<CargoCategory, Partial<CategoryFee>>>,
  session: ApiSession = NO_SESSION,
): Promise<Record<CargoCategory, CategoryFee>> {
  const response = await apiFetch(`${API_URL}/catalog/rates/categories`, {
    method: "POST",
    ...json(input, session),
  });
  return parse<Record<CargoCategory, CategoryFee>>(response);
}

/**
 * Suppléments de catégorie publiés sur la vitrine.
 *
 * Le site les affiche à côté de l'estimation : le visiteur comprend pourquoi un
 * carton de médicaments coûte plus cher qu'un carton de vêtements.
 */
export type PublicCategoryFee = {
  code: CargoCategory;
  percent: number;
  perKgCents: number;
  /** Devise du supplément fixe au kilo. */
  currency: string;
  note: string;
};

/** Devise publiée d'un corridor (page Tarifs). */
export type PublicRateCurrency = {
  fromCountry: string;
  toCountry: string;
  currency: string;
};

export async function getPublicRateCurrencies(): Promise<PublicRateCurrency[]> {
  const response = await apiFetch(`${API_URL}/public/shipping-currencies`, {
    ...publicRead,
  });
  return parse<PublicRateCurrency[]>(response);
}

/** Devises d'affichage par corridor, réservées au personnel. */
export async function listRateCurrencies(
  session: ApiSession = NO_SESSION,
): Promise<PublicRateCurrency[]> {
  const response = await apiFetch(`${API_URL}/catalog/rates/currencies`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return parse<PublicRateCurrency[]>(response);
}

export async function saveRateCurrency(
  input: PublicRateCurrency,
  session: ApiSession = NO_SESSION,
): Promise<PublicRateCurrency[]> {
  const response = await apiFetch(`${API_URL}/catalog/rates/currencies`, {
    method: "POST",
    ...json(input, session),
  });
  return parse<PublicRateCurrency[]>(response);
}

export async function clearRateCurrency(
  input: { fromCountry: string; toCountry: string },
  session: ApiSession = NO_SESSION,
): Promise<PublicRateCurrency[]> {
  const query = new URLSearchParams({
    from: input.fromCountry,
    to: input.toCountry,
  });
  const response = await apiFetch(`${API_URL}/catalog/rates/currencies?${query}`, {
    method: "DELETE",
    headers: authHeaders(session),
  });
  return parse<PublicRateCurrency[]>(response);
}

export async function getPublicCategoryFees(): Promise<PublicCategoryFee[]> {
  const response = await apiFetch(`${API_URL}/public/shipping-categories`, {
    ...publicRead,
  });
  return parse<PublicCategoryFee[]>(response);
}

/** Tarif publié d'une liaison (page publique /tarifs). */
export type PublicShippingRate = {
  fromCountry: string;
  toCountry: string;
  perKgCents: number;
  /** Prix au mètre cube ; `0` = volume non facturé. */
  perM3Cents: number;
  minimumCents: number;
  /** Poids facturé plancher, en kilos. */
  minimumKg: number;
  currency: string;
  leadTime: string;
  mode: string;
};

export async function getPublicShippingRates(): Promise<PublicShippingRate[]> {
  const response = await apiFetch(`${API_URL}/public/shipping-rates`, {
    ...publicRead,
  });
  return parse<PublicShippingRate[]>(response);
}

export async function deleteShippingRate(
  id: string,
  session: ApiSession = NO_SESSION,
): Promise<void> {
  const response = await apiFetch(
    `${API_URL}/catalog/rates/${encodeURIComponent(id)}`,
    { method: "DELETE", headers: authHeaders(session) },
  );
  if (!response.ok) await parse(response);
}

export async function nominateAgencyManager(
  id: string,
  input: {
    userId?: string;
    fullName?: string;
    email?: string;
    phone?: string;
    password?: string;
    revoke?: boolean;
  },
  session: ApiSession = NO_SESSION,
): Promise<{
  message: string;
  agency: Agency;
  manager?: {
    id: string;
    email: string;
    fullName: string;
    initialPassword?: string;
    accountCreated?: boolean;
  };
}> {
  const response = await apiFetch(
    `${API_URL}/agencies/${encodeURIComponent(id)}/manager`,
    { method: "POST", ...json(input, session) },
  );
  return parse(response);
}

export async function deleteAgency(
  id: string,
  session: ApiSession = NO_SESSION,
): Promise<void> {
  const response = await apiFetch(`${API_URL}/agencies/${encodeURIComponent(id)}`, {
    method: "DELETE",
    headers: authHeaders(session),
  });
  await parse<void>(response);
}

/* ---------------------------------------------------------------------------
 * Messagerie interne du personnel
 * ------------------------------------------------------------------------- */

export type InternalParticipant = {
  id: string;
  fullName: string;
  role: string;
  agency: string | null;
};

export type InternalMessage = {
  id: string;
  authorId: string | null;
  authorName: string;
  body: string;
  createdAt: string;
};

export type InternalThread = {
  id: string;
  subject: string;
  /** Conversation à deux (sinon groupe). */
  direct: boolean;
  participantIds: string[];
  agencyId: string | null;
  shipmentId: string | null;
  trackingNumber: string | null;
  kind: "MESSAGE" | "SHIPMENT" | "URGENT";
  messages: InternalMessage[];
  createdAt: string;
  updatedAt: string;
  lastAuthorName: string | null;
  participants: InternalParticipant[];
  /** Messages non lus **pour** l'utilisateur courant. */
  unread: number;
};

export type Colleague = {
  id: string;
  fullName: string;
  role: string;
  agencyId: string | null;
  agencyName: string | null;
};

/** Annuaire des collègues joignables (nom, rôle, agence). */
export async function listColleagues(
  session: ApiSession,
  params: { search?: string; agencyId?: string } = {},
): Promise<Colleague[]> {
  const query = new URLSearchParams();
  if (params.search) query.set("search", params.search);
  if (params.agencyId) query.set("agencyId", params.agencyId);
  const response = await apiFetch(`${API_URL}/team/messages/colleagues?${query}`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  const body = await parse<{ data: Colleague[] }>(response);
  return body.data;
}

/** Conversations du membre connecté. */
export async function listInternalThreads(
  session: ApiSession,
): Promise<{ data: InternalThread[]; unread: number; me: string | null }> {
  const response = await apiFetch(`${API_URL}/team/messages/threads`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return parse<{ data: InternalThread[]; unread: number; me: string | null }>(
    response,
  );
}

/** Pastille du menu : nombre de conversations avec du neuf. */
export async function internalUnreadCount(session: ApiSession): Promise<number> {
  const response = await apiFetch(`${API_URL}/team/messages/unread`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  const body = await parse<{ unread: number }>(response).catch(() => ({
    unread: 0,
  }));
  return body.unread;
}

export async function openInternalThread(
  input: {
    recipientId?: string;
    participantIds?: string[];
    subject?: string;
    kind?: "MESSAGE" | "SHIPMENT" | "URGENT";
    shipmentId?: string;
    message: string;
  },
  session: ApiSession,
): Promise<InternalThread> {
  const response = await apiFetch(`${API_URL}/team/messages/threads`, {
    method: "POST",
    ...json(input, session),
  });
  return parse<InternalThread>(response);
}

export async function replyInternalThread(
  id: string,
  message: string,
  session: ApiSession,
): Promise<InternalThread> {
  const response = await apiFetch(
    `${API_URL}/team/messages/threads/${encodeURIComponent(id)}/messages`,
    { method: "POST", ...json({ message }, session) },
  );
  return parse<InternalThread>(response);
}

export async function markInternalThreadRead(
  id: string,
  session: ApiSession,
): Promise<void> {
  const response = await apiFetch(
    `${API_URL}/team/messages/threads/${encodeURIComponent(id)}/read`,
    { method: "PATCH", headers: authHeaders(session) },
  );
  await parse<void>(response);
}

export async function leaveInternalThread(
  id: string,
  session: ApiSession,
): Promise<void> {
  const response = await apiFetch(
    `${API_URL}/team/messages/threads/${encodeURIComponent(id)}`,
    { method: "DELETE", headers: authHeaders(session) },
  );
  await parse<void>(response);
}

/**
 * Suppression d'un membre de l'équipe.
 *
 * Efface la fiche quand la personne n'a traité aucun colis ; sinon l'API répond
 * 409 et l'interface propose la suspension (accès coupé, historique conservé).
 */
export async function deleteTeamMember(
  id: string,
  session: ApiSession = NO_SESSION,
): Promise<void> {
  const response = await apiFetch(`${API_URL}/users/${encodeURIComponent(id)}`, {
    method: "DELETE",
    headers: authHeaders(session),
  });
  await parse<void>(response);
}

// ---------------------------------------------------------------------------
// Réseau international (pays, villes, sites, zones)
// ---------------------------------------------------------------------------

export type NetworkCountry = {
  id: string;
  code: string;
  name: string;
  dialCode: string | null;
  currency: string | null;
  isActive: boolean;
  notes: string | null;
};

export type SiteType =
  | "HEADQUARTERS"
  | "OFFICE"
  | "AGENCY"
  | "WAREHOUSE"
  | "COLLECTION_POINT"
  | "TRANSIT_HUB";

export const SITE_TYPE_LABELS: Record<SiteType, string> = {
  HEADQUARTERS: "Siège",
  OFFICE: "Bureau international",
  AGENCY: "Agence",
  WAREHOUSE: "Entrepôt",
  COLLECTION_POINT: "Point de collecte",
  TRANSIT_HUB: "Centre de transit",
};

export type NetworkCity = {
  id: string;
  country: string;
  name: string;
  region: string | null;
  isActive: boolean;
};

export type NetworkSite = Agency & {
  type: SiteType;
  region?: string | null;
  email?: string | null;
  managerId?: string | null;
  parentId?: string | null;
  managers?: { id: string; fullName: string; email: string }[];
};

export type NetworkZone = {
  id: string;
  name: string;
  country: string;
  city: string | null;
  agencyId: string | null;
  surcharge: number;
  isActive: boolean;
};

export type NetworkOverview = {
  countries: { total: number; active: number };
  cities: number;
  sites: { total: number; byType: Partial<Record<SiteType, number>> };
  zones: number;
  agenciesWithoutManager: number;
};

export async function getNetworkOverview(
  session: ApiSession = NO_SESSION,
): Promise<NetworkOverview> {
  const response = await apiFetch(`${API_URL}/network/overview`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return parse<NetworkOverview>(response);
}

export async function listNetworkCountries(
  session: ApiSession = NO_SESSION,
): Promise<NetworkCountry[]> {
  const response = await apiFetch(`${API_URL}/network/countries`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return (await parse<{ data: NetworkCountry[] }>(response)).data;
}

export async function listNetworkCities(
  params: { country?: string } = {},
  session: ApiSession = NO_SESSION,
): Promise<NetworkCity[]> {
  const query = new URLSearchParams();
  if (params.country) query.set("country", params.country);
  const response = await apiFetch(`${API_URL}/network/cities?${query}`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return (await parse<{ data: NetworkCity[] }>(response)).data;
}

export async function listNetworkSites(
  params: { country?: string; city?: string; type?: string; search?: string } = {},
  session: ApiSession = NO_SESSION,
): Promise<NetworkSite[]> {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value) query.set(key, value);
  }
  const response = await apiFetch(`${API_URL}/network/sites?${query}`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return (await parse<{ data: NetworkSite[] }>(response)).data;
}

export async function listNetworkZones(
  params: { country?: string; city?: string } = {},
  session: ApiSession = NO_SESSION,
): Promise<NetworkZone[]> {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value) query.set(key, value);
  }
  const response = await apiFetch(`${API_URL}/network/zones?${query}`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return (await parse<{ data: NetworkZone[] }>(response)).data;
}

/** Crée un pays, une ville, un site ou une zone depuis le tableau de bord. */
export async function createNetworkItem(
  kind: "countries" | "cities" | "sites" | "zones",
  input: Record<string, unknown>,
  session: ApiSession = NO_SESSION,
) {
  const response = await apiFetch(`${API_URL}/network/${kind}`, {
    method: "POST",
    ...json(input, session),
  });
  return parse<Record<string, unknown>>(response);
}

// ---------------------------------------------------------------------------
// Équipe
// ---------------------------------------------------------------------------

export async function listTeam(
  params: {
    search?: string;
    role?: string;
    country?: string;
    agencyId?: string;
    /** `true` : seulement les membres qui peuvent encore se connecter. */
    active?: boolean;
    /** Page de résultats (100 fiches par page) : l'effectif des dépôts. */
    page?: number;
  } = {},
  session: ApiSession = NO_SESSION,
): Promise<Paginated<TeamMember>> {
  const query = new URLSearchParams();
  if (params.search) query.set("search", params.search);
  if (params.role) query.set("role", params.role);
  if (params.country) query.set("country", params.country);
  if (params.agencyId) query.set("agencyId", params.agencyId);
  if (params.active) query.set("active", "true");
  query.set("pageSize", "100");
  if (params.page && params.page > 1) query.set("page", String(params.page));

  const response = await apiFetch(`${API_URL}/users?${query}`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return parse<Paginated<TeamMember>>(response);
}

export async function getTeamMember(
  id: string,
  session: ApiSession = NO_SESSION,
): Promise<TeamMember | null> {
  const response = await apiFetch(`${API_URL}/users/${id}`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  if (response.status === 404) return null;
  return parse<TeamMember>(response);
}

export async function getTeamOverview(
  session: ApiSession = NO_SESSION,
): Promise<TeamOverview> {
  const response = await apiFetch(`${API_URL}/users/overview`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return parse<TeamOverview>(response);
}

/** Ligne d'historique (collection `audit` de l'API). */
export type AuditEntry = {
  id: string;
  action: string;
  target: string | null;
  fields: string[];
  /** Précision libre (ex. « 4 colis conservent le nom … »). */
  detail?: string | null;
  actorId?: string | null;
  actorName?: string | null;
  actorRole?: string | null;
  createdAt: string | null;
};

/** Libellés lisibles des actions d'historique. */
export const AUDIT_LABELS: Record<string, string> = {
  "shipment.update": "Correction d’expédition",
  "shipment.status": "Changement de statut",
  "shipment.deliver": "Colis remis",
  "customer.update": "Modification de fiche client",
  "user.create": "Création de membre",
  "user.update": "Modification de membre",
  "user.2fa.enable": "Double authentification activée",
  "user.2fa.disable": "Double authentification désactivée",
  "user.2fa.reset": "Double authentification réinitialisée",
  "customer.delete": "Compte client supprimé par son titulaire",
  "site.update": "Mise à jour des informations du site",
  "agency.delete": "Suppression d’une agence",
  "site.logo": "Logo de la plateforme changé",
  "site.features": "Partie du site ouverte ou fermée",
  "gateway.update": "Passerelle réglée",
  "newsletter.send": "Newsletter envoyée",
  "vendor.update": "Boutique modifiée",
  "vendor.delete": "Boutique supprimée",
  "customer.remove": "Fiche client supprimée",
  "user.delete": "Membre supprimé",
  "moto.settings": "Réglages moto modifiés",
  "moto.rates": "Grille de tarifs moto modifiée",
  "moto.rider": "Motard modifié",
  "moto.merchant": "E-commerçant modifié",
  "moto.ride": "Course à moto modifiée",
  "moto.cash": "Caisse moto : règlement ou virement",
  "payout.send": "Décaissement envoyé",
  "payout.settle": "Virement enregistré",
  "payout.refuse": "Décaissement refusé",
  "fx.update": "Taux et frais modifiés",
};

/** Historique des modifications (admin et responsables). */
export async function getAuditLog(
  params: { search?: string; limit?: number } = {},
  session: ApiSession = NO_SESSION,
): Promise<{ entries: AuditEntry[]; total: number; demo: boolean }> {
  const query = new URLSearchParams();
  if (params.search) query.set("search", params.search);
  if (params.limit) query.set("limit", String(params.limit));

  const response = await apiFetch(`${API_URL}/audit?${query}`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return parse<{ entries: AuditEntry[]; total: number; demo: boolean }>(response);
}

/** Résultat d'un envoi de newsletter (simulation ou réel). */
export type NewsletterResult = {
  campaignId: string;
  audience?: number;
  sent: number;
  failed: number;
  simulated: boolean;
  /** `true` : l'envoi tourne en tâche de fond, le compte rendu arrive ensuite. */
  queued?: boolean;
  failures?: { email: string; error: string }[];
};

/** Dernière campagne publiée : l'annonce affichée sur le site. */
export type NewsletterAnnouncement = {
  id: string;
  subject: string;
  body: string;
  createdAt: string | null;
};

/** Listes de diffusion. */
export type NewsletterList = "customers" | "shops" | "subscribers";

export type NewsletterInput = {
  subject: string;
  body: string;
  audiences: NewsletterList[];
  buttonLabel?: string;
  buttonUrl?: string;
  announce: boolean;
};

export type NewsletterCampaign = {
  id: string;
  subject: string;
  body: string;
  audience: number;
  sent: number;
  failed: number;
  status: "sending" | "done";
  announce: boolean;
  createdAt: string | null;
};

const newsletterPost = async <T>(path: string, body: unknown, session: ApiSession) =>
  parse<T>(
    await apiFetch(`${API_URL}/newsletter/${path}`, { method: "POST", ...json(body, session) }),
  );

/** Nombre de personnes joignables dans chaque liste. */
export async function getNewsletterGroups(
  session: ApiSession,
): Promise<Record<NewsletterList, number>> {
  const response = await apiFetch(`${API_URL}/newsletter/audience`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return (await parse<{ groups: Record<NewsletterList, number> }>(response)).groups;
}

/** Le message tel qu'il partira, sans rien envoyer. */
export const previewNewsletter = (input: NewsletterInput, session: ApiSession) =>
  newsletterPost<{ audience: number; subject: string; html: string }>("preview", input, session);

/** Le message réel, à une seule adresse. */
export const testNewsletter = (
  input: NewsletterInput & { to: string },
  session: ApiSession,
) =>
  newsletterPost<{ sent: boolean; reason: MailFailureReason | null }>("test", input, session);

/** Envoi réel (`send: false` = simulation chiffrée). */
export const sendNewsletter = (
  input: NewsletterInput & { send: boolean },
  session: ApiSession,
) => newsletterPost<NewsletterResult>("send", input, session);

/** Inscription d'un visiteur ; elle ne compte qu'une fois confirmée par e-mail. */
export const subscribeNewsletter = (email: string) =>
  newsletterPost<{ ok: true }>("subscribe", { email }, NO_SESSION);

export const confirmNewsletter = (id: string, code: string) =>
  newsletterPost<{ ok: true }>("confirm", { id, code }, NO_SESSION);

export async function listCampaigns(session: ApiSession): Promise<NewsletterCampaign[]> {
  const response = await apiFetch(`${API_URL}/newsletter/campaigns`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return parse<NewsletterCampaign[]>(response);
}

export async function announceCampaign(id: string, announce: boolean, session: ApiSession) {
  const response = await apiFetch(`${API_URL}/newsletter/campaigns/${encodeURIComponent(id)}`, {
    method: "PATCH",
    ...json({ announce }, session),
  });
  return parse<{ announce: boolean }>(response);
}

export async function deleteCampaign(id: string, session: ApiSession) {
  const response = await apiFetch(`${API_URL}/newsletter/campaigns/${encodeURIComponent(id)}`, {
    method: "DELETE",
    headers: authHeaders(session),
  });
  return parse<{ deleted: true }>(response);
}

/** Annonce du site (publique) : dernière campagne réellement publiée. */
export async function getNewsletterAnnouncement(): Promise<NewsletterAnnouncement | null> {
  return parse<NewsletterAnnouncement | null>(
    await apiFetch(`${API_URL}/newsletter/announcement`, { cache: "no-store" }),
  );
}

export async function createTeamMember(
  input: Record<string, unknown>,
  session: ApiSession = NO_SESSION,
): Promise<
  TeamMember & { initialPassword?: string; accountCreated?: boolean }
> {
  const response = await apiFetch(`${API_URL}/users`, {
    method: "POST",
    ...json(input, session),
  });
  return parse<TeamMember & { initialPassword?: string; accountCreated?: boolean }>(
    response,
  );
}

/** Nouveau mot de passe initial d'un membre (super administrateur). */
export async function renewTeamAccess(
  id: string,
  session: ApiSession = NO_SESSION,
): Promise<{ email: string; initialPassword: string }> {
  const response = await apiFetch(`${API_URL}/users/${encodeURIComponent(id)}/access`, {
    method: "POST",
    ...json({}, session),
  });
  return parse(response);
}

export async function updateTeamMember(
  id: string,
  input: Record<string, unknown>,
  session: ApiSession = NO_SESSION,
) {
  const response = await apiFetch(`${API_URL}/users/${id}`, {
    method: "PATCH",
    ...json(input, session),
  });
  return parse<TeamMember>(response);
}

// ---------------------------------------------------------------------------
// Espace public (aucune session) et profil du compte connecté
// ---------------------------------------------------------------------------

export type PublicStats = {
  total: number;
  active: number;
  delivered: number;
  customers: number;
  agencies: number;
};

export type PublicAgency = Pick<
  Agency,
  "id" | "code" | "name" | "city" | "country" | "address" | "phone" | "isActive"
>;

/**
 * Résultat du suivi vérifié.
 *
 * Remplace l'ancien annuaire `?phone=` : il faut le numéro de suivi **et** les
 * 4 derniers chiffres du téléphone. La réponse ne contient aucune donnée
 * personnelle au-delà de la ville.
 */
export type VerifiedTracking = { shipment: PublicTracking };

export type Profile = {
  uid: string;
  email: string | null;
  fullName: string | null;
  /** Photo de profil : URL ou image `data:` (voir `/admin/settings`). */
  avatarUrl?: string | null;
  phone?: string | null;
  role: UserRole;
  countries: string[];
  /** Agence de rattachement (le « service ») — `null` si aucun. */
  agencyId?: string | null;
  permissions: string[];
  effectivePermissions: string[];
  isActive: boolean;
  memberId: string | null;
  availablePermissions: string[];
  /** Vrai pour qui peut ajouter du personnel et distribuer les droits. */
  canManageStaff?: boolean;
};

/** Libellés de devise, du plus courant au plus rare au guichet. */
export const CURRENCY_OPTIONS: { code: Currency; label: string }[] = [
  { code: "USD", label: "Dollar américain (USD)" },
  { code: "EUR", label: "Euro (EUR)" },
  { code: "XAF", label: "Franc CFA — Afrique centrale (XAF)" },
  { code: "XOF", label: "Franc CFA — Afrique de l'Ouest (XOF)" },
  { code: "CDF", label: "Franc congolais (CDF)" },
  { code: "CNY", label: "Yuan chinois (CNY)" },
  { code: "AED", label: "Dirham des Émirats (AED)" },
  { code: "TRY", label: "Livre turque (TRY)" },
  { code: "NGN", label: "Naira nigérian (NGN)" },
  { code: "GBP", label: "Livre sterling (GBP)" },
  { code: "ZAR", label: "Rand sud-africain (ZAR)" },
  { code: "AOA", label: "Kwanza angolais (AOA)" },
  { code: "RWF", label: "Franc rwandais (RWF)" },
  { code: "KES", label: "Shilling kényan (KES)" },
  { code: "MAD", label: "Dirham marocain (MAD)" },
];

/** Chiffres publics de la page d'accueil. */
export async function getPublicStats(): Promise<PublicStats> {
  const response = await apiFetch(`${API_URL}/public/stats`, {
    cache: "no-store",
  });
  return parse<PublicStats>(response);
}

/** Réseau d'agences affiché sur le site vitrine. */
export async function getPublicAgencies(
  pageSize = 8,
): Promise<{ data: PublicAgency[]; meta: Paginated<Agency>["meta"] }> {
  const response = await apiFetch(
    `${API_URL}/public/agencies?pageSize=${pageSize}`,
    { cache: "no-store" },
  );
  return parse<{ data: PublicAgency[]; meta: Paginated<Agency>["meta"] }>(
    response,
  );
}

/** Dernière expédition à suivre, pour l'aperçu de la page d'accueil. */
export async function getPublicLatest(): Promise<PublicTracking | null> {
  const response = await apiFetch(`${API_URL}/public/latest`, {
    ...publicRead,
  });
  const body = await parse<{ shipment: PublicTracking | null }>(response);
  return body.shipment;
}

/**
 * Suivi vérifié d'un colis (numéro de suivi + 4 derniers chiffres).
 *
 * Renvoie `null` quand la combinaison ne correspond pas : le message affiché
 * reste le même que le colis n'existe pas, pour ne rien révéler.
 */
export async function getVerifiedTracking(
  tracking: string,
  phone: string,
): Promise<PublicTracking | null> {
  const query = new URLSearchParams({ tracking, phone });
  const response = await apiFetch(`${API_URL}/public/client?${query}`, {
    cache: "no-store",
  });
  if (response.status === 404) return null;
  const body = await parse<VerifiedTracking>(response);
  return body.shipment;
}

/** Reçu d'une expédition, contrôlé par le téléphone du client. */
export async function getPublicReceipt(
  id: string,
  phone: string,
): Promise<Shipment | null> {
  const response = await apiFetch(
    `${API_URL}/public/receipt/${encodeURIComponent(id)}?phone=${encodeURIComponent(phone)}`,
    { cache: "no-store" },
  );
  if (response.status === 404) return null;
  return parse<Shipment>(response);
}

// ---------------------------------------------------------------------------
// Vitrine : destinations, questions fréquentes et demandes de devis
// ---------------------------------------------------------------------------

/** Mode de transport proposé dans le formulaire de devis. */
export type QuoteMode =
  | "AIR"
  | "SEA"
  | "ROAD"
  | "RAIL"
  | "GROUPAGE"
  | "CONTAINER"
  | "LOCAL"
  | "A_CONFIRMER";

/** Libellés des modes de transport (formulaire et fiche de suivi commercial). */
export const QUOTE_MODE_LABELS: Record<QuoteMode, string> = {
  AIR: "Aérien",
  SEA: "Maritime",
  ROAD: "Routier",
  RAIL: "Ferroviaire",
  GROUPAGE: "Groupage",
  CONTAINER: "Conteneur complet",
  LOCAL: "Livraison locale",
  A_CONFIRMER: "À confirmer",
};

/** Libellés affichés dans le tableau de bord commercial. */
export const QUOTE_STATUS_LABELS: Record<QuoteStatus, string> = {
  NEW: "Nouvelle demande",
  IN_PROGRESS: "En cours de traitement",
  QUOTED: "Devis envoyé",
  WON: "Affaire gagnée",
  LOST: "Affaire perdue",
  CANCELLED: "Annulée",
};

export type QuoteStatus =
  | "NEW"
  | "IN_PROGRESS"
  | "QUOTED"
  | "WON"
  | "LOST"
  | "CANCELLED";

/**
 * Destination publiée sur le site.
 *
 * Elle vient du réseau administrable : une ville n'apparaît comme desservie
 * que si une agence, un entrepôt ou un hub y est réellement ouvert.
 */
export type PublicDestination = {
  code: string;
  name: string;
  dialCode: string | null;
  flag: string;
  served: boolean;
  cities: {
    name: string;
    region: string | null;
    served: boolean;
    warehouse: boolean;
    sites: { code: string; name: string; type: string }[];
  }[];
};

export type PublicOffice = {
  id: string;
  code: string;
  name: string;
  type: string;
  country: string;
  countryName: string;
  flag: string;
  city: string;
  address: string | null;
  phone: string | null;
  email: string | null;
  hours: string | null;
};

export type PublicFaqEntry = {
  id: string;
  question: string;
  answer: string;
  category: string;
  order: number;
  isActive: boolean;
  seeded?: boolean;
};

/**
 * Demande de devis envoyée depuis le site.
 *
 * `company` est un **champ piège** : il reste invisible pour un humain, et
 * une demande qui le remplit n'est pas enregistrée côté serveur.
 */
export type QuoteInput = {
  fullName: string;
  phone: string;
  email: string;
  originCountry: string;
  originCity: string;
  destinationCountry: string;
  destinationCity: string;
  goodsType: string;
  packages?: number;
  weightKg?: number;
  volumeM3?: number;
  mode: QuoteMode;
  desiredDate?: string;
  description?: string;
  attachments?: string[];
  company?: string;
};

export type QuoteResult = {
  id: string | null;
  reference: string;
  accepted: boolean;
  email: "sent" | "skipped" | "failed";
};

export type QuoteRecord = QuoteInput & {
  id: string;
  reference: string;
  status: QuoteStatus;
  assignedTo: string | null;
  quotedAmount: number | null;
  currency: string | null;
  internalNote: string | null;
  createdAt: string;
  updatedAt: string;
};

/** Destinations desservies, lues dans le réseau administrable. */
export async function getPublicDestinations(): Promise<{
  source: "network" | "vide";
  countries: PublicDestination[];
}> {
  const response = await apiFetch(`${API_URL}/public/destinations`, {
    ...publicRead,
  });
  return parse<{ source: "network" | "vide"; countries: PublicDestination[] }>(
    response,
  );
}

/** Coordonnées publiques des bureaux et agences. */
export async function getPublicOffices(): Promise<PublicOffice[]> {
  const response = await apiFetch(`${API_URL}/public/offices`, {
    ...publicRead,
  });
  const body = await parse<{ data: PublicOffice[] }>(response);
  return body.data;
}

/**
 * Estimation publique d'un envoi, calculée par l'API depuis la grille tarifaire.
 *
 * `from` ou `to` vides laissent la grille choisir le tarif générique
 * (`*`). Aucun montant n'est calculé ici : le navigateur n'envoie que des
 * mesures, jamais un prix.
 */
export type PublicEstimate =
  | {
      available: true;
      totalCents: number;
      currency: string;
      leadTime: string;
      mode: string;
      /** Catégorie appliquée (cosmétiques, médicaments…) et son supplément. */
      category?: CargoCategory;
      baseCents?: number;
      categoryFeeCents?: number;
    }
  | { available: false };

export async function getPublicEstimate(input: {
  from?: string;
  to?: string;
  weightKg?: number;
  volumeM3?: number;
  lengthCm?: number;
  widthCm?: number;
  heightCm?: number;
  /** Catégorie de marchandise : elle change le prix (médicaments, vivres…). */
  category?: CargoCategory | "";
}): Promise<PublicEstimate> {
  const query = new URLSearchParams();
  if (input.from) query.set("from", input.from);
  if (input.to) query.set("to", input.to);
  if (input.weightKg) query.set("weight", String(input.weightKg));
  if (input.volumeM3) query.set("volume", String(input.volumeM3));
  if (input.lengthCm) query.set("length", String(input.lengthCm));
  if (input.widthCm) query.set("width", String(input.widthCm));
  if (input.heightCm) query.set("height", String(input.heightCm));
  if (input.category) query.set("category", input.category);

  const response = await apiFetch(`${API_URL}/public/estimate?${query}`, {
    cache: "no-store",
  });
  return parse<PublicEstimate>(response);
}

/** Questions fréquentes publiées (administrables). */
/**
 * Questions fréquentes publiées.
 *
 * `lang` est transmis à l'API, qui sert la traduction demandée quand elle
 * existe et retombe sinon sur le texte français saisi par l'administration.
 */
export async function getPublicFaq(lang?: string): Promise<PublicFaqEntry[]> {
  const query = lang && lang !== "fr" ? `?lang=${encodeURIComponent(lang)}` : "";
  const response = await apiFetch(`${API_URL}/public/faq${query}`, {
    ...publicRead,
  });
  return parse<PublicFaqEntry[]>(response);
}

/**
 * Dépose une demande de devis.
 *
 * Lève une erreur si le serveur refuse : l'écran ne doit jamais afficher
 * « demande envoyée » sans référence renvoyée par l'API.
 */
export async function createQuote(input: QuoteInput): Promise<QuoteResult> {
  const response = await apiFetch(`${API_URL}/quotes`, {
    method: "POST",
    ...json(input, NO_SESSION),
  });
  return parse<QuoteResult>(response);
}

/** Demandes reçues, pour le tableau de bord commercial. */
export async function listQuotes(
  session: ApiSession = NO_SESSION,
): Promise<{
  data: QuoteRecord[];
  total: number;
  counts: Record<QuoteStatus, number>;
}> {
  const response = await apiFetch(`${API_URL}/quotes?pageSize=200`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return parse<{
    data: QuoteRecord[];
    total: number;
    counts: Record<QuoteStatus, number>;
  }>(response);
}

/** Suit une demande : statut, affectation, montant proposé, note interne. */
export async function updateQuote(
  id: string,
  input: Partial<
    Pick<QuoteRecord, "status" | "assignedTo" | "quotedAmount" | "currency" | "internalNote">
  >,
  session: ApiSession = NO_SESSION,
): Promise<QuoteRecord> {
  const response = await apiFetch(`${API_URL}/quotes/${id}`, {
    method: "PATCH",
    ...json(input, session),
  });
  return parse<QuoteRecord>(response);
}

// ---------------------------------------------------------------------------
// Espace client authentifié (session Firebase du client)
// ---------------------------------------------------------------------------

/**
 * Fiche du client connecté.
 *
 * Elle ne contient aucune donnée interne (rôle, agence, chiffre d'affaires) :
 * c'est exactement ce que l'API renvoie à un client pour lui-même.
 */
export type ClientAccount = {
  id: string;
  fullName: string;
  /** Vide tant que le client n'a pas renseigné son numéro (fiche auto-créée). */
  phone: string;
  email: string | null;
  city: string | null;
  country: string | null;
  type: "INDIVIDUAL" | "COMPANY";
};

export type DeliveryRequestStatus =
  | "PENDING"
  | "REVIEWING"
  | "QUOTED"
  | "ACCEPTED"
  | "REJECTED"
  | "COMPLETED";

export const REQUEST_STATUS_LABELS: Record<DeliveryRequestStatus, string> = {
  PENDING: "Déposée",
  REVIEWING: "À l'étude",
  QUOTED: "Devis envoyé",
  ACCEPTED: "Acceptée",
  REJECTED: "Refusée",
  COMPLETED: "Traitée",
};

/**
 * Demande de livraison.
 *
 * Ce n'est **pas** un colis : aucune expédition n'existe, aucun tarif n'est
 * fixé avant que l'agence ne réponde par un devis (`quotedPrice` +
 * `quotedCurrency`). Le client décrit, l'agence chiffre.
 */
export type DeliveryRequest = {
  id: string;
  customerId: string;
  uid: string;
  status: DeliveryRequestStatus;
  recipientName: string;
  recipientPhone: string;
  recipientCity: string | null;
  recipientAddress: string | null;
  description: string;
  quantity: number;
  weightKg: number | null;
  /** Nature de la marchandise (supplément de prix). */
  cargoCategory?: CargoCategory | null;
  pickupCity: string | null;
  pickupAddress: string | null;
  pickupRequested: boolean;
  preferredDate: string | null;
  notes: string | null;
  quotedPrice: number | null;
  quotedCurrency: Currency | null;
  reply: string | null;
  shipmentId: string | null;
  createdAt: string;
  updatedAt: string;
  /** Propriétaire de la demande (file d'agence uniquement). */
  customer?: {
    id: string;
    fullName: string;
    phone: string;
    email: string | null;
    city: string | null;
    country: string | null;
  } | null;
};

export type DeliveryRequestInput = {
  recipientName: string;
  recipientPhone: string;
  recipientCity?: string;
  recipientAddress?: string;
  description: string;
  quantity?: number;
  weightKg?: number;
  pickupCity?: string;
  pickupAddress?: string;
  pickupRequested?: boolean;
  preferredDate?: string;
  notes?: string;
};

export type ClientAccountInput = {
  fullName?: string;
  phone?: string;
  city?: string;
  country?: string;
  address?: string;
  type?: "INDIVIDUAL" | "COMPANY";
};

/** Inscription d'un client (après création du compte Firebase). */
export type RegisterInput = ClientAccountInput & {
  fullName: string;
  phone: string;
  email: string;
  password: string;
};

/**
 * Crée la fiche client côté API.
 *
 * Le compte Firebase est créé **avant** (dans le navigateur) : l'API retrouve
 * alors le compte par son e-mail et lui rattache la fiche. Une erreur ici
 * (409 : e-mail déjà utilisé) est affichée telle quelle au client.
 */
export async function registerCustomer(input: RegisterInput): Promise<ClientAccount> {
  const response = await apiFetch(`${API_URL}/public/register`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
  const body = await parse<{ account: ClientAccount }>(response);
  return body.account;
}

/** Confirmation de l'adresse e-mail avec le code reçu. */
export async function verifyCustomerEmail(input: {
  email: string;
  code: string;
}): Promise<{ verified: boolean }> {
  const response = await apiFetch(`${API_URL}/public/verify-email`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
  return parse<{ verified: boolean }>(response);
}

/** Renvoi du code de vérification d'une adresse. */
export async function resendCustomerVerification(input: {
  email: string;
}): Promise<{ sent: boolean }> {
  const response = await apiFetch(`${API_URL}/public/resend-verification`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
  return parse<{ sent: boolean }>(response);
}

/** Fiche du client connecté. */
export async function getClientMe(session: ApiSession): Promise<ClientAccount> {
  const response = await apiFetch(`${API_URL}/client/me`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  const body = await parse<{ account: ClientAccount }>(response);
  return body.account;
}

/** Correction de sa fiche (nom, téléphone, ville, pays). */
export async function saveClientMe(
  input: ClientAccountInput,
  session: ApiSession,
): Promise<ClientAccount> {
  const response = await apiFetch(`${API_URL}/client/me`, {
    method: "PATCH",
    ...json(input, session),
  });
  const body = await parse<{ account: ClientAccount }>(response);
  return body.account;
}

/** Colis du client connecté (100 derniers au plus). */
export async function listClientShipments(
  session: ApiSession,
): Promise<Paginated<Shipment>> {
  const response = await apiFetch(`${API_URL}/client/shipments`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return parse<Paginated<Shipment>>(response);
}

/** Demandes de livraison du client connecté. */
export async function listClientRequests(
  session: ApiSession,
): Promise<DeliveryRequest[]> {
  const response = await apiFetch(`${API_URL}/client/requests`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  const body = await parse<{ data: DeliveryRequest[] }>(response);
  return body.data;
}

/** Dépose une demande de livraison. */
export async function createClientRequest(
  input: DeliveryRequestInput,
  session: ApiSession,
): Promise<DeliveryRequest> {
  const response = await apiFetch(`${API_URL}/client/requests`, {
    method: "POST",
    ...json(input, session),
  });
  return parse<DeliveryRequest>(response);
}

/** Annule une demande encore en attente. */
export async function cancelClientRequest(
  id: string,
  session: ApiSession,
): Promise<DeliveryRequest> {
  const response = await apiFetch(
    `${API_URL}/client/requests/${encodeURIComponent(id)}/cancel`,
    { method: "PATCH", headers: authHeaders(session) },
  );
  return parse<DeliveryRequest>(response);
}

/* ---------------------------------------------------------------------------
 * Support client : conversations, réclamations et assistant
 * ------------------------------------------------------------------------- */

/**
 * Auteurs possibles d'un message.
 *
 * `SUPPORT` = réponse envoyée au client ; `INTERNAL` = note d'équipe, qui ne
 * quitte jamais le back-office (l'API la filtre avant l'envoi au client).
 */
export type SupportMessageAuthor = "CLIENT" | "SUPPORT" | "ASSISTANT" | "INTERNAL";

export type SupportMessage = {
  id: string;
  author: SupportMessageAuthor;
  authorName: string | null;
  body: string;
  createdAt: string;
};

export type SupportClaim = {
  severity: "LOW" | "NORMAL" | "HIGH";
  claimedAmount: string | null;
  currency: string | null;
};

export type SupportThread = {
  id: string;
  reference: string;
  subject: string;
  topic: string;
  status: "OPEN" | "PENDING" | "RESOLVED";
  shipmentId: string | null;
  trackingNumber: string | null;
  claim: SupportClaim | null;
  messages: SupportMessage[];
  createdAt: string;
  updatedAt: string;
  lastSupportReplyAt: string | null;
};

export type SupportThreadInput = {
  subject: string;
  message: string;
  topic?: string;
  shipmentId?: string;
  claim?: boolean;
  severity?: "LOW" | "NORMAL" | "HIGH";
  claimedAmount?: string;
  currency?: string;
};

/** Libellés affichés : une seule source pour les écrans client et équipe. */
export const SUPPORT_TOPIC_LABELS: Record<string, string> = {
  COLIS: "Question sur un colis",
  RECLAMATION: "Réclamation",
  DEVIS: "Devis et tarifs",
  PAIEMENT: "Paiement",
  LIVRAISON: "Livraison et collecte",
  AUTRE: "Autre demande",
};

export const SUPPORT_STATUS_LABELS: Record<string, string> = {
  OPEN: "Ouverte",
  PENDING: "En attente du client",
  RESOLVED: "Résolue",
};

export const CLAIM_SEVERITY_LABELS: Record<string, string> = {
  LOW: "Faible",
  NORMAL: "Normale",
  HIGH: "Élevée",
};

export type AssistantAnswer = {
  answer: string;
  suggestions: string[];
  sources: { label: string; href: string }[];
  handoff: boolean;
  intent: string;
};

/** Conversations du client connecté. */
export async function listSupportThreads(
  session: ApiSession,
): Promise<SupportThread[]> {
  const response = await apiFetch(`${API_URL}/client/support/threads`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  const body = await parse<{ data: SupportThread[] }>(response);
  return body.data;
}

/** Ouvre une conversation ou une réclamation. */
export async function openSupportThread(
  input: SupportThreadInput,
  session: ApiSession,
): Promise<SupportThread> {
  const response = await apiFetch(`${API_URL}/client/support/threads`, {
    method: "POST",
    ...json(input, session),
  });
  return parse<SupportThread>(response);
}

/** Répond dans une conversation qui appartient au client. */
export async function replySupportThread(
  id: string,
  message: string,
  session: ApiSession,
): Promise<SupportThread> {
  const response = await apiFetch(
    `${API_URL}/client/support/threads/${encodeURIComponent(id)}/messages`,
    { method: "POST", ...json({ message }, session) },
  );
  return parse<SupportThread>(response);
}

/** Question à l'assistant ; `threadId` fait enregistrer la réponse dans le fil. */
export async function askAssistant(
  question: string,
  session: ApiSession,
  threadId?: string,
): Promise<AssistantAnswer> {
  const query = threadId ? `?threadId=${encodeURIComponent(threadId)}` : "";
  const response = await apiFetch(`${API_URL}/client/support/assistant${query}`, {
    method: "POST",
    ...json({ question }, session),
  });
  return parse<AssistantAnswer>(response);
}

/* -------------------------------------------------------------------------- */
/* Support public : assistant et tickets (sans compte)                        */
/* -------------------------------------------------------------------------- */

/**
 * Réponse de l'assistant **public**.
 *
 * Distinct de `AssistantAnswer` par la route, pas par la forme : le panneau
 * d'aide affiche la même chose dans les deux cas (texte, sources, suggestions).
 * Ce qui change, c'est ce que l'assistant a le droit de lire — ici, aucune
 * donnée de client, seulement le contenu publié du site.
 */
export type PublicTicketReceipt = {
  id: string;
  reference: string;
  subject: string;
  status: string;
  createdAt: string;
};

export type PublicTicketInput = {
  fullName: string;
  email: string;
  phone?: string;
  subject: string;
  message: string;
  topic?: string;
  question?: string;
};

/** Question à l'assistant public — aucun jeton requis. */
export async function askPublicAssistant(
  question: string,
): Promise<AssistantAnswer> {
  const response = await apiFetch(`${API_URL}/public/support/assistant`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ question }),
  });
  return parse<AssistantAnswer>(response);
}

/** Ouvre un ticket depuis le site, sans compte. */
export async function createPublicTicket(
  input: PublicTicketInput,
): Promise<PublicTicketReceipt> {
  const response = await apiFetch(`${API_URL}/public/support/tickets`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
  const body = await parse<{ thread: PublicTicketReceipt }>(response);
  return body.thread;
}

/** File des tickets publics côté équipe (permission `support.manage`). */
export type PublicTicket = {
  id: string;
  reference: string;
  fullName: string;
  email: string;
  phone: string | null;
  subject: string;
  topic: string;
  status: "OPEN" | "PENDING" | "RESOLVED";
  question: string | null;
  messages: {
    id: string;
    author: "CLIENT" | "SUPPORT" | "INTERNAL";
    authorName: string | null;
    body: string;
    createdAt: string;
    internal?: boolean;
  }[];
  createdAt: string;
  updatedAt: string;
};

export async function listPublicTickets(
  params: { status?: string; search?: string } = {},
  session: ApiSession = NO_SESSION,
): Promise<PublicTicket[]> {
  const search = new URLSearchParams();
  if (params.status) search.set("status", params.status);
  if (params.search) search.set("search", params.search);
  const response = await apiFetch(
    `${API_URL}/support/public-tickets?${search}`,
    { cache: "no-store", headers: authHeaders(session) },
  );
  return parse<PublicTicket[]>(response);
}

/** Réponse de l'équipe à un ticket public. */
export async function replyPublicTicket(
  id: string,
  input: { message: string; status?: string; internalNote?: string },
  session: ApiSession = NO_SESSION,
): Promise<PublicTicket> {
  const response = await apiFetch(
    `${API_URL}/support/public-tickets/${encodeURIComponent(id)}/messages`,
    { method: "POST", ...json(input, session) },
  );
  return parse<PublicTicket>(response);
}

/** File de support de l'équipe (permission `support.manage`). */
export async function listStaffThreads(
  params: { status?: string; search?: string; claim?: boolean },
  session: ApiSession,
): Promise<(SupportThread & { customerName: string })[]> {
  const search = new URLSearchParams();
  if (params.status) search.set("status", params.status);
  if (params.search) search.set("search", params.search);
  if (params.claim) search.set("claim", "true");
  const response = await apiFetch(`${API_URL}/support/threads?${search}`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return parse<(SupportThread & { customerName: string })[]>(response);
}

/** Réponse de l'équipe à une conversation. */
export async function replyStaffThread(
  id: string,
  input: { message: string; status?: string; internalNote?: string },
  session: ApiSession,
): Promise<SupportThread> {
  const response = await apiFetch(
    `${API_URL}/support/threads/${encodeURIComponent(id)}/messages`,
    { method: "POST", ...json(input, session) },
  );
  return parse<SupportThread>(response);
}

/** File des demandes côté agence (permission `customers.manage`). */
export async function listDeliveryRequests(
  params: { status?: string; search?: string; country?: string } = {},
  session: ApiSession = NO_SESSION,
): Promise<DeliveryRequest[]> {
  const query = new URLSearchParams();
  if (params.status) query.set("status", params.status);
  if (params.search) query.set("search", params.search);
  if (params.country) query.set("country", params.country);

  const response = await apiFetch(`${API_URL}/delivery-requests?${query}`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return parse<DeliveryRequest[]>(response);
}

/** Traitement d'une demande : statut, devis (prix + devise), réponse. */
export async function updateDeliveryRequest(
  id: string,
  input: {
    status?: DeliveryRequestStatus;
    quotedPrice?: number;
    quotedCurrency?: Currency;
    reply?: string;
    shipmentId?: string;
  },
  session: ApiSession = NO_SESSION,
): Promise<DeliveryRequest> {
  const response = await apiFetch(
    `${API_URL}/delivery-requests/${encodeURIComponent(id)}`,
    { method: "PATCH", ...json(input, session) },
  );
  return parse<DeliveryRequest>(response);
}

// ---------------------------------------------------------------------------
// Notifications client
// ---------------------------------------------------------------------------

export type NotificationEntry = {
  id: string;
  shipmentId: string;
  trackingNumber: string;
  channel: "email" | "sms";
  recipient: string;
  recipientName: string | null;
  template: string;
  subject: string | null;
  body: string | null;
  status: "sent" | "skipped" | "failed";
  provider: string;
  error: string | null;
  createdAt: string;
};

export type NotificationOutcome = {
  channel?: "email" | "sms";
  status: "sent" | "skipped" | "failed";
  provider: string;
  error?: string;
  /** Cause normalisée par l'API (bac à sable, domaine non vérifié…). */
  reason?: MailFailureReason;
  /** Adresse réellement servie quand elle diffère de celle demandée. */
  to?: string;
};

export type NotificationReport = {
  email?: NotificationOutcome;
  sms?: NotificationOutcome;
};

export type NotificationStatus = {
  email: {
    configured: boolean;
    provider: string | null;
    from: string;
    enabledByDefault: boolean;
  };
  sms: {
    configured: boolean;
    provider: string | null;
    enabledByDefault: boolean;
  };
};

/** Transport configuré ou non (affichage dans l'administration). */
export async function getNotificationStatus(
  session: ApiSession = NO_SESSION,
): Promise<NotificationStatus> {
  const response = await apiFetch(`${API_URL}/notifications/status`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return parse<NotificationStatus>(response);
}

/** Journal des messages envoyés pour une expédition. */
export async function getShipmentNotifications(
  id: string,
  session: ApiSession = NO_SESSION,
): Promise<NotificationEntry[]> {
  const response = await apiFetch(`${API_URL}/notifications/shipments/${id}`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return parse<NotificationEntry[]>(response);
}

/** Renvoi manuel au client (e-mail, SMS ou les deux). */
export async function resendNotification(
  id: string,
  channel: "email" | "sms" | "both",
  session: ApiSession = NO_SESSION,
): Promise<NotificationReport> {
  const response = await apiFetch(`${API_URL}/notifications/shipments/${id}`, {
    method: "POST",
    ...json({ channel }, session),
  });
  return parse<NotificationReport>(response);
}

/** Profil du compte connecté (rôle, permissions) — session obligatoire. */
export async function getProfile(
  session: ApiSession = NO_SESSION,
): Promise<Profile> {
  const response = await apiFetch(`${API_URL}/auth/me`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return parse<Profile>(response);
}

/* ------------------------------------------------- double authentification */

export type TwoFactorStatus = { enabled: boolean; recoveryLeft: number };
/** Secret à recopier, et le même en QR code (tracé SVG d'une unité par module). */
export type TwoFactorSetup = { secret: string; qr: { size: number; path: string } };

/** Vrai quand l'API attend le code de sécurité de cette connexion. */
export function isTwoFactorRequired(cause: unknown): boolean {
  return cause instanceof ApiError && cause.code === "TWO_FACTOR_REQUIRED";
}

/** Vrai quand la direction a coupé l'accès de ce compte. */
export function isAccountDisabled(cause: unknown): boolean {
  return cause instanceof ApiError && cause.code === "ACCOUNT_DISABLED";
}

export async function getTwoFactor(
  session: ApiSession = NO_SESSION,
): Promise<TwoFactorStatus> {
  const response = await apiFetch(`${API_URL}/auth/2fa`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return parse<TwoFactorStatus>(response);
}

async function postTwoFactor<T>(
  step: "setup" | "enable" | "verify" | "disable",
  body: Record<string, unknown>,
  session: ApiSession,
): Promise<T> {
  const response = await apiFetch(`${API_URL}/auth/2fa/${step}`, {
    method: "POST",
    ...json(body, session),
  });
  return parse<T>(response);
}

export const setupTwoFactor = (session: ApiSession) =>
  postTwoFactor<TwoFactorSetup>("setup", {}, session);
export const enableTwoFactor = (code: string, session: ApiSession) =>
  postTwoFactor<{ recoveryCodes: string[] }>("enable", { code }, session);
export const verifyTwoFactor = (code: string, session: ApiSession) =>
  postTwoFactor<{ recoveryLeft: number }>("verify", { code }, session);
export const disableTwoFactor = (code: string, session: ApiSession) =>
  postTwoFactor<{ enabled: boolean }>("disable", { code }, session);

/** Téléphone perdu : retire la protection d'un membre (super administrateur). */
export async function resetMemberTwoFactor(
  id: string,
  session: ApiSession,
): Promise<void> {
  const response = await apiFetch(
    `${API_URL}/auth/2fa/members/${encodeURIComponent(id)}`,
    { method: "DELETE", headers: authHeaders(session) },
  );
  await parse<unknown>(response);
}

/** Le client supprime son propre compte. */
export async function deleteClientMe(session: ApiSession): Promise<void> {
  const response = await apiFetch(
    `${API_URL}/client/me`,
    { method: "DELETE", headers: authHeaders(session) },
    25_000,
  );
  await parse<unknown>(response);
}

/** Met à jour le nom, le téléphone ou la photo du compte connecté. */
export async function updateProfile(
  input: { fullName?: string; phone?: string; avatarUrl?: string },
  session: ApiSession = NO_SESSION,
): Promise<Profile> {
  const response = await apiFetch(`${API_URL}/auth/me`, {
    method: "PATCH",
    ...json(input, session),
  });
  return parse<Profile>(response);
}

/** Change le mot de passe (l'ancien est vérifié côté API). */
export async function changePassword(
  input: { currentPassword: string; newPassword: string },
  session: ApiSession = NO_SESSION,
): Promise<{ ok: boolean; message: string }> {
  const response = await apiFetch(`${API_URL}/auth/me/password`, {
    method: "PATCH",
    ...json(input, session),
  });
  return parse<{ ok: boolean; message: string }>(response);
}

export type IntegrationSettings = {
  database: "firestore" | "demo";
  email: {
    configured: boolean;
    provider: "brevo" | "resend" | "smtp" | null;
    from: string;
    /** Expéditeur du bac à sable Resend : seul le compte peut recevoir. */
    sandbox?: boolean;
    defaultEnabled: boolean;
  };
  sms: { enabled: boolean; provider: "twilio" | null };
  site: string | null;
  account: { email: string | null; provider: string };
};

/**
 * Un bureau joignable, tel que publié par les Réglages.
 *
 * Il n'y a pas de plafond de nombre : un transporteur ouvre des bureaux au fil
 * des ans, et chaque agence a son numéro.
 */
export type SiteContact = {
  /** Nom affiché : « Brazzaville », « Guangzhou »… */
  label: string;
  phone: string;
  whatsapp: string;
  /** Ville ou pays, pour situer le bureau. */
  location: string;
  /** Horaires propres au bureau ; vide = ceux du siège. */
  hours: string;
};

/** Informations publiques du site, modifiables depuis Réglages. */
/** Modules du site que l'administration peut fermer et rouvrir. */
export type SiteFeatures = {
  shop: boolean;
  vendorSignup: boolean;
  clientSignup: boolean;
  quotes: boolean;
  support: boolean;
  assistant: boolean;
  /** Courses à moto commandées depuis le site. */
  moto: boolean;
};

export const ALL_FEATURES: SiteFeatures = {
  shop: true,
  vendorSignup: true,
  clientSignup: true,
  quotes: true,
  support: true,
  assistant: true,
  moto: true,
};

export type SiteSettings = {
  brandName: string;
  /** Nom court ; vide = premier mot du nom. */
  shortName: string;
  /** Empreinte du logo enregistré ; vide = logo d'origine. */
  logoVersion: string;
  features: SiteFeatures;
  tagline: string;
  email: string;
  supportEmail: string;
  /** Numéro principal (premier bureau). */
  phone: string;
  /** WhatsApp principal (premier bureau). */
  whatsapp: string;
  /** Tous les bureaux joignables, dans l'ordre d'affichage. */
  contacts: SiteContact[];
  address: string;
  city: string;
  country: string;
  hours: string;
  facebook: string;
  instagram: string;
  linkedin: string;
  /** Langue par défaut de la vitrine (`fr`, `en`, `pt`). */
  defaultLocale: "fr" | "en" | "pt";
};

export const FALLBACK_SITE: SiteSettings = {
  brandName: DEFAULT_BRAND.name,
  shortName: DEFAULT_BRAND.short,
  logoVersion: "",
  features: ALL_FEATURES,
  tagline:
    "Fret aérien et routier vers le Congo et toute l’Afrique centrale.",
  email: "contact@muanabitinda.site",
  supportEmail: "contact@muanabitinda.site",
  phone: "+242 06 000 00 01",
  whatsapp: "+242 06 000 00 01",
  contacts: [
    {
      label: "Brazzaville",
      phone: "+242 06 000 00 01",
      whatsapp: "+242 06 000 00 01",
      location: "Congo",
      hours: "",
    },
    {
      label: "Pointe-Noire",
      phone: "+242 06 000 00 02",
      whatsapp: "+242 06 000 00 02",
      location: "Congo",
      hours: "",
    },
  ],
  address: "Agence centrale, Brazzaville",
  city: "Brazzaville",
  country: "Congo",
  hours: "Lundi – samedi, 8h – 18h",
  facebook: "",
  instagram: "",
  linkedin: "",
  defaultLocale: "fr",
};

/**
 * Coordonnées publiques : jamais d'erreur, valeurs de repli sinon.
 *
 * `no-store` et non un cache de 60 s : la réponse porte aussi la langue par
 * défaut du site. Avec un cache serveur, un administrateur qui passait la
 * vitrine en anglais attendait jusqu'à une minute — ou, pire, gardait le
 * français servi depuis le cache à la compilation — avant de voir le moindre
 * changement. Une requête JSON de plus par page est un prix juste pour un
 * réglage qui doit être immédiat.
 */
export async function getSiteSettings(): Promise<SiteSettings> {
  try {
    const response = await apiFetch(`${API_URL}/site`, {
      // Une page en cours de lecture pendant un changement peut remettre l’ancienne
      // valeur en cache : elle y reste 30 secondes au plus.
      next: { revalidate: 30 },
    });
    if (!response.ok) return FALLBACK_SITE;
    const data = (await response.json()) as Partial<SiteSettings>;
    const contacts = (Array.isArray(data.contacts) ? data.contacts : []).filter(
      (contact): contact is SiteContact =>
        Boolean(contact && typeof contact.phone === "string" && contact.phone),
    );
    // Une réponse sans liste (API plus ancienne) ne doit pas vider le site de
    // ses numéros : on garde les contacts de repli.
    return {
      ...FALLBACK_SITE,
      ...data,
      features: { ...ALL_FEATURES, ...data.features },
      contacts: contacts.length > 0 ? contacts : FALLBACK_SITE.contacts,
      phone:
        (contacts.length > 0 ? contacts[0].phone : data.phone) ||
        FALLBACK_SITE.phone,
      whatsapp:
        (contacts.length > 0 ? contacts[0].whatsapp : data.whatsapp) ||
        FALLBACK_SITE.whatsapp,
    };
  } catch {
    return FALLBACK_SITE;
  }
}

/** Enregistre les coordonnées publiques (administrateur). */
export async function saveSiteSettings(
  input: Partial<SiteSettings>,
  session: ApiSession = NO_SESSION,
): Promise<SiteSettings> {
  const response = await apiFetch(`${API_URL}/site`, {
    method: "PATCH",
    ...json(input, session),
  });
  return parse<SiteSettings>(response);
}

/** Remplace le logo de la plateforme (PNG, JPEG ou WebP, 400 Ko au plus). */
export async function saveLogo(file: File, session: ApiSession): Promise<SiteSettings> {
  const form = new FormData();
  form.append("file", file);
  const response = await apiFetch(`${API_URL}/site/logo`, {
    method: "PUT",
    headers: authHeaders(session),
    body: form,
  });
  return parse<SiteSettings>(response);
}

export async function removeLogo(session: ApiSession): Promise<SiteSettings> {
  const response = await apiFetch(`${API_URL}/site/logo`, {
    method: "DELETE",
    headers: authHeaders(session),
  });
  return parse<SiteSettings>(response);
}

export async function saveFeatures(
  input: Partial<SiteFeatures>,
  session: ApiSession,
): Promise<SiteSettings> {
  const response = await apiFetch(`${API_URL}/site/features`, {
    method: "PATCH",
    ...json(input, session),
  });
  return parse<SiteSettings>(response);
}

/* ————————————————————— Passerelle de paiement ————————————————————— */

/** État de la passerelle ; les clés ne sortent jamais de l'API. */
export type GatewayStatus = {
  provider: "monerails";
  configured: boolean;
  enabled: boolean;
  live: boolean;
  source: "settings" | "env" | null;
  webhookSecretSet: boolean;
};

/** Réservé au super administrateur : 403 pour tous les autres. */
export async function getGateway(session: ApiSession): Promise<GatewayStatus> {
  const response = await apiFetch(`${API_URL}/payments/gateway`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return parse<GatewayStatus>(response);
}

export async function saveGateway(
  input: { enabled?: boolean; apiKey?: string; webhookSecret?: string; disconnect?: boolean },
  session: ApiSession,
): Promise<GatewayStatus> {
  const response = await apiFetch(`${API_URL}/payments/gateway`, {
    method: "PATCH",
    ...json(input, session),
  });
  return parse<GatewayStatus>(response);
}

export async function testGateway(session: ApiSession): Promise<{
  result: "ok" | "refused" | "unreachable";
  /** En francs CFA. */
  balance: number | null;
}> {
  const response = await apiFetch(`${API_URL}/payments/gateway/test`, {
    method: "POST",
    ...json({}, session),
  });
  return parse(response);
}

/* ————————————————————— Intégrations (clés API) ————————————————————— */

/**
 * État des clés d'API gérées depuis Réglages — **sans secret** : l'API
 * renvoie des booléens (`accountSidSet`, `keySet`) à la place des valeurs.
 * Réservé à `settings.manage` (super administrateur).
 */
export type IntegrationsStatus = {
  email: {
    configured: boolean;
    provider: "brevo" | "resend" | "smtp" | null;
    source: "settings" | "env" | null;
    from: string | null;
    sandbox: boolean;
    saved: {
      provider: "brevo" | "resend" | "smtp" | null;
      apiKeySet: boolean;
      host: string;
      port: number | null;
      user: string;
      fromName: string;
      fromEmail: string;
      replyTo: string;
      teamEmail: string;
    };
  };
  sms: {
    enabled: boolean;
    provider: string | null;
    /** Un transport existe (clés saisies ou variables d'environnement). */
    configured: boolean;
    from: string | null;
    accountSidSet: boolean;
    authTokenSet: boolean;
  };
  custom: { id: string; name: string; url: string; keySet: boolean }[];
};

export async function getIntegrations(
  session: ApiSession,
): Promise<IntegrationsStatus> {
  const response = await apiFetch(`${API_URL}/site/integrations`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return parse<IntegrationsStatus>(response);
}

/**
 * Enregistre les clés (SMS + services personnalisés).
 *
 * Un champ secret vide conserve la valeur déjà enregistrée côté API : la
 * forme peut donc afficher « déjà enregistré » sans ressaisir le jeton.
 */
export async function saveIntegrationsApi(
  input: {
    sms: {
      enabled: boolean;
      provider?: string;
      accountSid?: string;
      authToken?: string;
      from?: string;
    };
  },
  session: ApiSession,
): Promise<IntegrationsStatus> {
  const response = await apiFetch(`${API_URL}/site/integrations`, {
    method: "PATCH",
    ...json(input, session),
  });
  return parse<IntegrationsStatus>(response);
}

/** Fournisseur d'e-mails ; une clé vide garde celle déjà enregistrée. */
export async function saveMailSettings(
  email: Record<string, string | number | boolean>,
  session: ApiSession,
): Promise<IntegrationsStatus> {
  const response = await apiFetch(`${API_URL}/site/integrations`, {
    method: "PATCH",
    ...json({ email }, session),
  });
  return parse<IntegrationsStatus>(response);
}

/** Un e-mail du journal, sans son contenu. */
export type MailEntry = {
  id: string;
  to: string;
  subject: string;
  category:
    | "account"
    | "order"
    | "shop"
    | "payout"
    | "shipment"
    | "support"
    | "quote"
    | "newsletter"
    | "team"
    | "test";
  status: "SENDING" | "WAITING" | "SENT" | "DELIVERED" | "REDIRECTED" | "FAILED";
  error: string | null;
  reason: MailFailureReason | null;
  createdAt: string;
  canResend: boolean;
};

export async function listMails(session: ApiSession): Promise<MailEntry[]> {
  const response = await apiFetch(`${API_URL}/notifications/mails`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return parse<MailEntry[]>(response);
}

export async function flushMails(
  session: ApiSession,
): Promise<{ sent: number; waiting: number }> {
  const response = await apiFetch(`${API_URL}/notifications/mails/flush`, {
    method: "POST",
    ...json({}, session),
  });
  return parse(response);
}

export async function resendMail(
  id: string,
  session: ApiSession,
): Promise<{ status: MailEntry["status"]; error: string | null }> {
  const response = await apiFetch(
    `${API_URL}/notifications/mails/${encodeURIComponent(id)}/resend`,
    { method: "POST", ...json({}, session) },
  );
  return parse(response);
}

/* ————————————————————— Contenus publics ————————————————————— */

/**
 * Surcharges de contenus de l'accueil, par langue (`hero.titleTop`…).
 *
 * Lecture ouverte : l'accueil en a besoin pour un visiteur anonyme. Une clé
 * absente — ou une valeur vide en écriture — signifie « texte par défaut du
 * dictionary ».
 */
export type PublicContent = Partial<
  Record<"fr" | "en" | "pt", Record<string, string>>
>;

export async function getContentOverrides(): Promise<PublicContent> {
  try {
    const response = await apiFetch(`${API_URL}/site/content`, {
      ...publicRead,
    });
    if (!response.ok) return {};
    const data: unknown = await response.json();
    return data && typeof data === "object" ? (data as PublicContent) : {};
  } catch {
    return {};
  }
}

/** Enregistre les contenus édités (administrateur). */
export async function saveContentApi(
  input: PublicContent,
  session: ApiSession,
): Promise<PublicContent> {
  const response = await apiFetch(`${API_URL}/site/content`, {
    method: "PATCH",
    ...json(input, session),
  });
  return parse<PublicContent>(response);
}

/** Écriture de caisse manuelle (recette ou dépense) de la page Finance. */
export type FinanceEntry = {
  id: string;
  type: "RECETTE" | "DEPENSE";
  amount: number;
  currency: string;
  date: string;
  note: string | null;
  agencyId: string | null;
  agency: string | null;
};

/* ————————————————————— Gestion financière ————————————————————— */

/**
 * Synthèse financière d'un périmètre (période + agence d'origine + devise).
 *
 * Les montants d'une seule devise sont additionnés : les autres devises
 * reviennent dans `totals.otherCurrencies` avec leur nombre de colis.
 * `rows` est l'historique détaillé (200 derniers colis du périmètre).
 */
export type FinanceSummary = {
  range: { from: string | null; to: string | null };
  currency: string;
  totals: {
    parcels: number;
    paid: number;
    unpaid: number;
    partiallyPaid: number;
    revenue: number;
    outstanding: number;
    otherCurrencies: { currency: string; parcels: number }[];
    /** Somme des écritures RECETTE de la période. */
    manualRevenue: number;
    /** Somme des écritures DEPENSE de la période. */
    expenses: number;
    /** Nombre d'écritures manuelles dans le périmètre. */
    entryCount: number;
  };
  daily: { key: string; parcels: number; paid: number; revenue: number }[];
  monthly: { key: string; parcels: number; paid: number; revenue: number }[];
  agencies: {
    agencyId: string;
    name: string;
    parcels: number;
    paid: number;
    revenue: number;
  }[];
  rows: {
    id: string;
    trackingNumber: string;
    createdAt: string;
    agency: string;
    price: number | null;
    currency: string;
    paymentStatus: string;
    status: string;
  }[];
  /** Écritures de caisse saisies manuellement (max100, triées du plus récent). */
  entries: FinanceEntry[];
};

export async function getFinance(
  params: { from?: string; to?: string; agencyId?: string; currency?: string },
  session: ApiSession,
): Promise<FinanceSummary> {
  const query = new URLSearchParams();
  if (params.from) query.set("from", params.from);
  if (params.to) query.set("to", params.to);
  if (params.agencyId) query.set("agencyId", params.agencyId);
  if (params.currency) query.set("currency", params.currency);
  const response = await apiFetch(
    `${API_URL}/shipments/finance?${query}`,
    {
      cache: "no-store",
      headers: authHeaders(session),
    },
    // Lecture complète de la collection : plusieurs secondes sur Render
    // gratuit, le défaut de 8 s coupait la page avant la réponse.
    30_000,
  );
  return parse<FinanceSummary>(response);
}

/** Crée une écriture de caisse manuelle (recette ou dépense). */
export async function createFinanceEntryApi(
  input: {
    type: "RECETTE" | "DEPENSE";
    amount: number;
    currency: string;
    date: string;
    note?: string;
    agencyId?: string;
  },
  session: ApiSession,
): Promise<FinanceEntry> {
  const response = await apiFetch(`${API_URL}/finance/entries`, {
    method: "POST",
    ...json(input, session),
  });
  return parse<FinanceEntry>(response);
}

/** Supprime une écriture de caisse (saisie erronée). */
export async function deleteFinanceEntryApi(
  id: string,
  session: ApiSession,
): Promise<{ id: string }> {
  const response = await apiFetch(
    `${API_URL}/finance/entries/${encodeURIComponent(id)}`,
    { method: "DELETE", ...json({}, session) },
  );
  return parse<{ id: string }>(response);
}

/**
 * Encaissement manuel d'un colis (numéro de suivi + montant reçu).
 * Renvoie le nouveau statut de paiement (`PAID` / `PARTIALLY_PAID`).
 */
export async function recordPaymentApi(
  input: { trackingNumber: string; amount?: number },
  session: ApiSession,
): Promise<{
  trackingNumber: string;
  price: number;
  currency: string;
  paidAmount: number;
  paymentStatus: string;
}> {
  const response = await apiFetch(`${API_URL}/finance/payment`, {
    method: "POST",
    ...json(input, session),
  });
  return parse<{
    trackingNumber: string;
    price: number;
    currency: string;
    paidAmount: number;
    paymentStatus: string;
  }>(response);
}

/** État des intégrations (e-mail, SMS, base) — sans secret. */
export async function getSettings(
  session: ApiSession = NO_SESSION,
): Promise<IntegrationSettings> {
  const response = await apiFetch(`${API_URL}/auth/settings`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return parse<IntegrationSettings>(response);
}

export async function sendTestSms(
  to: string,
  session: ApiSession,
): Promise<{ to: string; status: "sent" | "skipped" | "failed"; error?: string }> {
  const response = await apiFetch(`${API_URL}/notifications/test-sms`, {
    method: "POST",
    ...json({ to }, session),
  });
  return parse(response);
}

export type TestEmailResult = {
  to: string;
  sent: boolean;
  provider: "brevo" | "resend" | "smtp" | "aucun";
  from: string;
  sandbox: boolean;
  /** Adresse réellement servie (le compte Resend en bac à sable). */
  deliveredTo?: string;
  /** Cause normalisée : l'interface la traduit en action concrète. */
  reason?: MailFailureReason;
  error?: string;
  id?: string;
};

/** Envoie un e-mail de vérification au compte connecté (Réglages). */
export async function sendTestEmail(
  to: string,
  session: ApiSession = NO_SESSION,
): Promise<TestEmailResult> {
  const response = await apiFetch(`${API_URL}/notifications/test`, {
    method: "POST",
    cache: "no-store",
    ...json({ to }, session),
  });
  return parse<TestEmailResult>(response);
}

export function formatRelative(value: string | null): string {
  if (!value) return "Jamais connecté";
  const diff = Date.now() - new Date(value).getTime();
  const minutes = Math.round(diff / 60_000);
  if (minutes < 1) return "À l'instant";
  if (minutes < 60) return `Il y a ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `Il y a ${hours} h`;
  const days = Math.round(hours / 24);
  if (days < 30) return `Il y a ${days} j`;
  return formatDate(value);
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

/**
 * Adresse postale en une ligne, sans répétition.
 *
 * Les champs saisis depuis Réglages sont libres : « Agence centrale,
 * Brazzaville » alors que la ville est déjà Brazzaville donnait
 * « Agence centrale, Brazzaville, Brazzaville, Congo ».
 */
export function postalAddress(site: Pick<SiteSettings, "address" | "city" | "country">): string {
  const parts = [site.address, site.city, site.country]
    .map((part) => (part ?? "").trim())
    .filter(Boolean)
    .filter(
      (part, index, all) =>
        all.findIndex((other) => other.toLowerCase() === part.toLowerCase()) === index,
    );

  // Ville ou pays déjà présents dans la ligne d'adresse : on ne les répète pas.
  return parts.reduce<string[]>((kept, part) => {
    const alreadyThere = kept.some((entry) =>
      entry.toLowerCase().split(/[,\s]+/).includes(part.toLowerCase()),
    );
    return alreadyThere ? kept : [...kept, part];
  }, []).join(", ");
}

// ---------------------------------------------------------------------------
// WhatsApp (vague 5)
// ---------------------------------------------------------------------------

/** Statuts d'un message WhatsApp — miroir de `whatsapp.ts` côté API. */
export type WhatsappStatus =
  | "PENDING"
  | "SENDING"
  | "ACCEPTED"
  | "DELIVERED"
  | "READ"
  | "FAILED"
  | "RETRY"
  | "SKIPPED";

export const WHATSAPP_STATUS_LABELS: Record<WhatsappStatus, string> = {
  PENDING: "En attente",
  SENDING: "En cours d’envoi",
  ACCEPTED: "Envoyé au fournisseur",
  DELIVERED: "Distribué",
  READ: "Lu",
  FAILED: "Échec",
  RETRY: "Nouvelle tentative programmée",
  SKIPPED: "Non envoyé",
};

/** Une ligne du centre de notifications WhatsApp. */
export type WhatsappMessage = {
  id: string;
  shipmentId: string;
  trackingNumber: string;
  event: string;
  mode: "AUTOMATIC" | "MANUAL";
  status: WhatsappStatus;
  recipient: string | null;
  recipientName: string | null;
  customerId: string | null;
  body: string;
  templateName: string | null;
  messageType: "template" | "text";
  attempts: number;
  maxAttempts: number;
  nextAttemptAt: string | null;
  lastError: string | null;
  provider: string | null;
  providerMessageId: string | null;
  providerStatus: string | null;
  acceptedAt: string | null;
  deliveredAt: string | null;
  readAt: string | null;
  agencyId: string | null;
  agencyName: string | null;
  createdById: string | null;
  createdByName: string | null;
  createdAt: string;
  updatedAt: string;
};

/** État d'un canal pour un dossier (point 9 : les trois canaux visibles). */
export type WhatsappChannelState = {
  status: string | null;
  ok: boolean;
  rank: number;
  recipient: string | null;
  lastAt: string | null;
  messageId: string | null;
};

export type WhatsappShipmentChannels = {
  whatsapp: WhatsappChannelState;
  sms: WhatsappChannelState;
  email: WhatsappChannelState;
};

export type WhatsappShipmentView = {
  messages: WhatsappMessage[];
  channels: WhatsappShipmentChannels;
};

/** Aperçu : ce que l'agent relit avant de confirmer. Rien n'est envoyé. */
export type WhatsappPreview = {
  recipient: string | null;
  recipientName: string;
  valid: boolean;
  body: string;
  requiresTemplate: boolean;
  templateName: string | null;
  language: string;
  manualEnabled: boolean;
  whatsappEnabled: boolean;
  consent: boolean;
  maxLength: number;
};

export type WhatsappSettings = {
  enabled: boolean;
  automaticEnabled: boolean;
  manualEnabled: boolean;
  phoneNumberId: string | null;
  businessAccountId: string | null;
  displayName: string | null;
  language: string;
  templateName: string | null;
  allowedEvents: string[];
  allowedAgencyIds: string[];
  agencyOverrides: Record<
    string,
    { enabled?: boolean; automaticEnabled?: boolean }
  >;
  updatedAt: string | null;
  updatedBy: string | null;
  transport: {
    configured: boolean;
    provider: "meta" | null;
    fromEnvironment: boolean;
    webhookSecretConfigured: boolean;
    verifyTokenConfigured: boolean;
  };
  secrets?: {
    tokenConfigured: boolean;
    appSecretConfigured: boolean;
    verifyTokenConfigured: boolean;
  };
  eventsCatalogue?: { value: string; label: string; description?: string }[];
  canManage?: boolean;
};

export type WhatsappStats = {
  total: number;
  automatic: number;
  manual: number;
  accepted: number;
  delivered: number;
  read: number;
  failed: number;
  retrying: number;
  skipped: number;
  pending: number;
  deliveryRate: number;
  byEvent: Record<string, number>;
  byAgency: Record<string, number>;
  recentFailures: WhatsappMessage[];
};

/** Messages WhatsApp d'un dossier + état des trois canaux. */
export async function getShipmentWhatsapp(
  shipmentId: string,
  session: ApiSession = NO_SESSION,
): Promise<WhatsappShipmentView> {
  const response = await apiFetch(`${API_URL}/whatsapp/shipments/${shipmentId}`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return parse<WhatsappShipmentView>(response);
}

/**
 * Prépare le message à partir du dossier : numéro, nom, suivi, statut,
 * trajet et bureau viennent du colis. **Aucun envoi.**
 */
export async function previewWhatsapp(
  input: { shipmentId: string; event?: string; body?: string },
  session: ApiSession = NO_SESSION,
): Promise<WhatsappPreview> {
  const response = await apiFetch(`${API_URL}/whatsapp/preview`, {
    method: "POST",
    ...json(input, session),
  });
  return parse<WhatsappPreview>(response);
}

/** Confirmation : l'agent a relu, le message part (ou la raison est expliquée). */
export async function sendWhatsapp(
  input: { shipmentId: string; body?: string; event?: string; confirmed: true },
  session: ApiSession = NO_SESSION,
): Promise<{ message: WhatsappMessage; duplicate: boolean }> {
  const response = await apiFetch(`${API_URL}/whatsapp/send`, {
    method: "POST",
    ...json(input, session),
  });
  return parse<{ message: WhatsappMessage; duplicate: boolean }>(response);
}

/** Nouvelle tentative d'un message en échec. */
export async function retryWhatsapp(
  messageId: string,
  session: ApiSession = NO_SESSION,
): Promise<WhatsappMessage> {
  const response = await apiFetch(`${API_URL}/whatsapp/messages/${messageId}/retry`, {
    method: "POST",
    headers: authHeaders(session),
  });
  return parse<WhatsappMessage>(response);
}

/** Centre de notifications WhatsApp (tous dossiers, filtré par périmètre). */
export async function listWhatsappMessages(
  query: {
    status?: string;
    search?: string;
    mode?: string;
    page?: number;
    pageSize?: number;
  } = {},
  session: ApiSession = NO_SESSION,
): Promise<{
  data: WhatsappMessage[];
  meta: { total: number; page: number; pageSize: number; pageCount: number };
}> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== "") {
      params.set(key, String(value));
    }
  }
  const response = await apiFetch(`${API_URL}/whatsapp/messages?${params}`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return parse<{
    data: WhatsappMessage[];
    meta: { total: number; page: number; pageSize: number; pageCount: number };
  }>(response);
}

export async function getWhatsappSettings(
  session: ApiSession = NO_SESSION,
): Promise<WhatsappSettings> {
  const response = await apiFetch(`${API_URL}/whatsapp/settings`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return parse<WhatsappSettings>(response);
}

export async function updateWhatsappSettings(
  input: Partial<
    Pick<
      WhatsappSettings,
      | "enabled"
      | "automaticEnabled"
      | "manualEnabled"
      | "phoneNumberId"
      | "businessAccountId"
      | "displayName"
      | "language"
      | "templateName"
      | "allowedEvents"
      | "allowedAgencyIds"
    >
  >,
  session: ApiSession = NO_SESSION,
): Promise<WhatsappSettings> {
  const response = await apiFetch(`${API_URL}/whatsapp/settings`, {
    method: "PUT",
    ...json(input, session),
  });
  return parse<WhatsappSettings>(response);
}

export async function getWhatsappStats(
  query: { days?: number; agencyId?: string } = {},
  session: ApiSession = NO_SESSION,
): Promise<WhatsappStats> {
  const params = new URLSearchParams();
  if (query.days) params.set("days", String(query.days));
  if (query.agencyId) params.set("agencyId", query.agencyId);
  const response = await apiFetch(`${API_URL}/whatsapp/stats?${params}`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return parse<WhatsappStats>(response);
}

/** Consigne le consentement WhatsApp d'un client (`false` = STOP). */
export async function setWhatsappConsent(
  input: { customerId: string; allowed: boolean },
  session: ApiSession = NO_SESSION,
): Promise<{ customerId: string; whatsapp: boolean }> {
  const response = await apiFetch(`${API_URL}/whatsapp/consent`, {
    method: "POST",
    ...json(input, session),
  });
  return parse<{ customerId: string; whatsapp: boolean }>(response);
}

/** Photo envoyée au stockage (Firebase Storage). */
export type UploadedPhoto = {
  url: string;
  path: string;
  bucket: string;
  contentType: string;
  size: number;
  /** `null` : l'URL de la photo ne périme pas. */
  expiresIn: number | null;
  caption?: string | null;
};

/** État du stockage de fichiers (voir `POST /api/files/status`). */
export type StorageStatus = {
  configured: boolean;
  bucket: string | null;
  maxBytes: number;
};

export async function getStorageStatus(
  session: ApiSession = NO_SESSION,
): Promise<StorageStatus> {
  const response = await apiFetch(`${API_URL}/files/status`, {
    method: "POST",
    ...json({}, session),
  });
  return parse<StorageStatus>(response);
}

/**
 * Règle le bucket de stockage, avec vérification préalable côté API.
 *
 * `bucket: null` revient au réglage du serveur. L'appel s'applique
 * immédiatement, sans redéploiement.
 */
export async function configureStorage(
  input: { bucket: string | null; verify?: boolean },
  session: ApiSession = NO_SESSION,
): Promise<{ configured: boolean; bucket: string | null; message: string }> {
  const response = await apiFetch(`${API_URL}/files/storage`, {
    method: "POST",
    ...json(input, session),
  });
  return parse<{ configured: boolean; bucket: string | null; message: string }>(
    response,
  );
}

/** Un envoi de fichier tracé côté API (voir `GET /api/files/recent`). */
export type RecentUpload = {
  id: string;
  url: string;
  folder: string;
  entityId: string;
  caption: string | null;
  size: number;
  createdAt: string;
  uploadedByEmail: string | null;
};

/**
 * Derniers fichiers envoyés par l'agent connecté.
 *
 * Sert de filet : si la photo a bien été transmise mais que le formulaire a
 * été quitté avant validation, elle reste accessible et rattachable.
 */
export async function getRecentUploads(
  input: { folder?: string; mine?: boolean } = {},
  session: ApiSession = NO_SESSION,
): Promise<RecentUpload[]> {
  const params = new URLSearchParams();
  if (input.folder) params.set("folder", input.folder);
  if (input.mine === false) params.set("mine", "0");
  const query = params.toString();
  const response = await apiFetch(
    `${API_URL}/files/recent${query ? `?${query}` : ""}`,
    { cache: "no-store", headers: authHeaders(session) },
  );
  if (!response.ok) return [];
  const body = await parse<{ items: RecentUpload[] }>(response);
  return body.items ?? [];
}

/** Envoie une photo choisie dans l'appareil ou la galerie.
 *
 * Multi-part vers `/api/files/photo` : l'API vérifie le type réel et la taille,
 * stocke le fichier puis renvoie une URL signée à enregistrer dans le dossier.
 */
export async function uploadPhoto(
  file: File,
  input: {
    folder:
      | "partners"
      | "shipments"
      | "incidents"
      | "deliveries"
      | "containers"
      | "customers"
      | "shop";
    /** Absent à la création : la photo est rangée sous le brouillon. */
    entityId?: string;
    caption?: string;
  },
  session: ApiSession = NO_SESSION,
): Promise<UploadedPhoto> {
  const form = new FormData();
  form.append("file", file);
  form.append("folder", input.folder);
  if (input.entityId) form.append("entityId", input.entityId);
  if (input.caption) form.append("caption", input.caption);

  const response = await apiFetch(`${API_URL}/files/photo`, {
    method: "POST",
    // Pas de `content-type` manuel : le navigateur ajoute la frontière multipart.
    headers: authHeaders(session),
    body: form,
  });
  return parse<UploadedPhoto>(response);
}

/**
 * Pièce jointe d'une demande de devis — route **publique**.
 *
 * Le visiteur n'a pas de compte : l'API n'accepte que des images (type
 * vérifié sur les octets), les range sous `quotes/draft/…` et applique un
 * quota serré par adresse IP. L'URL n'est transmise qu'ensuite dans
 * `POST /api/quotes`.
 */
export async function uploadQuoteAttachment(file: File): Promise<UploadedPhoto> {
  const form = new FormData();
  form.append("file", file);
  const response = await apiFetch(`${API_URL}/files/quote-attachment`, {
    method: "POST",
    // Pas de `content-type` manuel : le navigateur ajoute la frontière multipart.
    body: form,
  });
  return parse<UploadedPhoto>(response);
}

/** Le stockage des photos est-il configuré côté serveur ? */
export async function getPhotoStorageStatus(
  session: ApiSession = NO_SESSION,
): Promise<{ configured: boolean; bucket: string | null; maxBytes: number; accepted: string[] }> {
  const response = await apiFetch(`${API_URL}/files/status`, {
    method: "POST",
    headers: authHeaders(session),
  });
  return parse<{
    configured: boolean;
    bucket: string | null;
    maxBytes: number;
    accepted: string[];
  }>(response);
}

// ------------------------------------------------------------------ boutique

export type ShopProduct = {
  id: string;
  name: string;
  description: string | null;
  priceCents: number;
  currency: string;
  imageUrl: string | null;
  /** Photos suivantes (la principale reste `imageUrl`). */
  images?: string[];
  /** Rayon du catalogue. */
  category?: string | null;
  /** Catégorie de marchandise (supplément d'expédition), si précisée. */
  cargoCategory?: CargoCategory | null;
  /** Prix barré, pour afficher une promotion. */
  compareAtCents?: number | null;
  /** `null` = stock non suivi. */
  stock: number | null;
  available: boolean;
  /** Boutique vendeuse (place de marché) ; `null` = plateforme. */
  vendorId?: string | null;
  vendorSlug?: string | null;
  vendorName?: string | null;
  /** Mots-clés de recherche (absent d'une API plus ancienne). */
  tags?: string | null;
  /** Date de mise au catalogue, pour le tri « nouveautés ». */
  createdAt?: string | null;
};

/** État du paiement d'une commande de la boutique. */
export type ShopPaymentStatus = "PENDING" | "PAID" | "COD" | "FAILED" | "EXPIRED";

export type ShopOrderLine = {
  productId: string;
  name: string;
  unitPriceCents: number;
  quantity: number;
  lineTotalCents: number;
};

export type ShopOrderInput = {
  /** Langue du site : celle des e-mails au client. */
  locale?: string;
  fullName: string;
  phone: string;
  email?: string;
  pickupAgencyId?: string;
  address?: string;
  city?: string;
  country?: string;
  note?: string;
  lines: { productId: string; quantity: number }[];
  /** Clé d'idempotence : la même commande rejouée ne crée pas de doublon. */
  clientKey?: string;
  company?: string;
  /** Mobile Money tout de suite, ou paiement au retrait (défaut). */
  paymentMethod?: 'ONLINE' | 'RETRAIT';
  /** Numéro qui reçoit le push Mobile Money (requis pour ONLINE). */
  paymentPhone?: string;
  /** Pays du payeur, et montant qu'il a vu dans sa devise. */
  paymentCountry?: string;
  paymentAmount?: number;
};

/** Ce que paie le client dans sa devise, en unités entières. */
export type OrderPayment = {
  country: string;
  currency: string;
  amount: number;
  fee: number;
  /** Page de paiement hébergée ; `null` = demande envoyée sur le téléphone. */
  url: string | null;
};

export type ShopOrderResult = {
  id: string | null;
  reference: string;
  accepted: boolean;
  replayed: boolean;
  totalCents: number;
  /** Frais de livraison compris dans le total. */
  deliveryCents?: number;
  currency: string;
  lines: ShopOrderLine[];
  /** État du paiement : `PENDING` = push Mobile Money en attente. */
  paymentStatus?: ShopPaymentStatus;
  paymentHint?: { message: string | null; ussdCode: string | null } | null;
  payment?: OrderPayment | null;
};

/** Statuts d'une commande, du dépôt à la remise. */
export type ShopOrderStatus =
  | "NEW"
  | "CONFIRMED"
  | "PREPARING"
  | "READY"
  | "DELIVERED"
  | "CANCELLED";

export type ShopOrderRecord = {
  id: string;
  reference: string;
  status: ShopOrderStatus;
  fullName: string;
  phone: string;
  email: string | null;
  pickupAgencyId: string | null;
  address: string | null;
  city: string | null;
  country: string | null;
  note: string | null;
  lines: ShopOrderLine[];
  currency: string;
  totalCents: number;
  internalNote: string | null;
  paymentStatus?: ShopPaymentStatus;
  createdAt: string;
  updatedAt: string;
};

/**
 * Articles en vente.
 *
 * Le dernier catalogue reçu est mémorisé dans le navigateur : sans réseau, la
 * boutique s'affiche encore au lieu de rester blanche. Un échec de lecture
 * renvoie donc le catalogue mémorisé (`fromCache: true`) et l'écran le dit.
 */
export async function getShopProducts(): Promise<{
  products: ShopProduct[];
  fromCache: boolean;
}> {
  try {
    const response = await apiFetch(`${API_URL}/shop/products`, { ...publicRead });
    const products = await parse<ShopProduct[]>(response);
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(SHOP_CACHE_KEY, JSON.stringify(products));
      } catch {
        // Stockage plein ou refusé (navigation privée) : on continue sans cache.
      }
    }
    return { products, fromCache: false };
  } catch (cause) {
    const cached = readShopCache();
    if (cached) return { products: cached, fromCache: true };
    throw cause;
  }
}

/** Dépôt d'une commande : l'opérateur Mobile Money répond parfois en 15-20 s. */
const SHOP_ORDER_TIMEOUT_MS = 28_000;

const SHOP_CACHE_KEY = "mb_shop_products_v1";
/** Commandes déposées hors ligne, en attente d'envoi. */
const SHOP_QUEUE_KEY = "mb_shop_queue_v1";

function readShopCache(): ShopProduct[] | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(SHOP_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ShopProduct[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Dépose une commande.
 *
 * Quand le réseau manque, la commande n'est **pas** perdue : elle est mise en
 * file dans le navigateur et `queued: true` est renvoyé, pour que l'écran dise
 * « commande enregistrée sur cet appareil, elle partira au retour du réseau »
 * au lieu d'un faux « envoyée ».
 */
export async function createShopOrder(input: ShopOrderInput): Promise<
  ShopOrderResult & { queued?: boolean }
> {
  const clientKey = input.clientKey ?? newClientKey();
  const payload: ShopOrderInput = { ...input, clientKey };

  try {
    // Délai long : avec Mobile Money, le serveur attend la réponse de
    // l'opérateur avant de répondre. À 8 s, l'écran annonçait une panne alors
    // que la demande était déjà arrivée sur le téléphone du client.
    const response = await apiFetch(
      `${API_URL}/shop/orders`,
      { method: "POST", ...json(payload, NO_SESSION) },
      SHOP_ORDER_TIMEOUT_MS,
    );
    return await parse<ShopOrderResult>(response);
  } catch (cause) {
    // Un refus métier (400 : article épuisé…) n'est pas une panne réseau :
    // il doit remonter tel quel, pas finir dans la file d'attente.
    if (cause instanceof ApiError && cause.status >= 400 && cause.status < 500) {
      throw cause;
    }
    // Un paiement Mobile Money ne se met pas en file : le client doit être
    // devant son téléphone. L'écran le lui dit et garde la même clé, si bien
    // qu'un nouvel essai retrouve la commande au lieu d'en créer une seconde.
    if (payload.paymentMethod === "ONLINE") throw cause;
    const { paymentMethod: _paymentMethod, paymentPhone: _paymentPhone, ...queued } = payload;
    // Pays et montant n'accompagnent qu'un paiement en ligne : déjà absents.
    void _paymentMethod;
    void _paymentPhone;
    enqueueOrder(queued);
    return {
      id: null,
      reference: "",
      accepted: true,
      replayed: false,
      totalCents: 0,
      currency: "USD",
      lines: [],
      queued: true,
    };
  }
}

export function newClientKey(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `k-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Commandes en attente d'envoi sur cet appareil. */
export function pendingOrders(): ShopOrderInput[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(SHOP_QUEUE_KEY);
    return raw ? (JSON.parse(raw) as ShopOrderInput[]) : [];
  } catch {
    return [];
  }
}

function writeQueue(queue: ShopOrderInput[]): void {
  try {
    window.localStorage.setItem(SHOP_QUEUE_KEY, JSON.stringify(queue));
    window.dispatchEvent(new CustomEvent("mb:shop-queue"));
  } catch {
    // Sans stockage, la file ne peut pas exister : on ne prétend pas le contraire.
  }
}

function enqueueOrder(order: ShopOrderInput): void {
  if (typeof window === "undefined") return;
  const queue = pendingOrders().filter((item) => item.clientKey !== order.clientKey);
  writeQueue([...queue, order]);
}

/** Méthodes de paiement ouvertes par le serveur (passerelle configurée ?). */
export type PayCountry = { code: string; currency: string };
export type PaymentOffer = { countries: PayCountry[]; convertible: string[] };
export type PaymentMethods = {
  monerails: { configured: boolean; currency: string; country: string } & Partial<PaymentOffer>;
};

/** Prix converti (`base`), frais et total, en unités entières de `currency`. */
export type PaymentQuote = {
  country: string;
  currency: string;
  rate: number;
  base: number;
  fee: number;
  amount: number;
};

export async function getPaymentQuote(
  cents: number,
  currency: string,
  country: string,
): Promise<PaymentQuote> {
  const query = new URLSearchParams({ cents: String(cents), currency, country });
  return parse<PaymentQuote>(
    await apiFetch(`${API_URL}/payments/quote?${query}`, { cache: "no-store" }),
  );
}

/** Règle d'un pays payeur ; les taux sont en points de base (150 = 1,5 %). */
export type CountryFee = {
  code: string;
  currency: string;
  active: boolean;
  feeBps: number;
  feeFixed: number;
  conversionBps: number;
};

export type FxSettings = {
  countries: CountryFee[];
  /** Unités de chaque devise pour 1 dollar US. */
  rates: Record<string, number>;
  ratesAt: string | null;
  autoRates: boolean;
};

export async function getFxSettings(session: ApiSession = NO_SESSION): Promise<FxSettings> {
  const response = await apiFetch(`${API_URL}/payments/fx`, {
    method: "GET",
    ...json(undefined, session),
  });
  return parse<FxSettings>(response);
}

export type FxPatch = {
  countries?: Omit<CountryFee, "currency">[];
  rates?: Record<string, number>;
  autoRates?: boolean;
};

export async function saveFxSettings(
  patch: FxPatch,
  session: ApiSession = NO_SESSION,
): Promise<FxSettings> {
  const response = await apiFetch(`${API_URL}/payments/fx`, {
    method: "PATCH",
    ...json(patch, session),
  });
  return parse<FxSettings>(response);
}

export async function refreshFxRates(session: ApiSession = NO_SESSION): Promise<FxSettings> {
  const response = await apiFetch(`${API_URL}/payments/fx/refresh`, {
    method: "POST",
    ...json({}, session),
  });
  return parse<FxSettings>(response);
}

export async function getPaymentMethods(): Promise<PaymentMethods> {
  return parse<PaymentMethods>(await apiFetch(`${API_URL}/payments/methods`, { cache: "no-store" }));
}

/** État du paiement d'une commande en ligne (référence + téléphone). */
export async function getOrderPaymentStatus(
  reference: string,
  phone: string,
): Promise<{ paymentStatus: ShopPaymentStatus }> {
  const query = new URLSearchParams({ reference, phone });
  return parse<{ paymentStatus: ShopPaymentStatus }>(
    await apiFetch(`${API_URL}/payments/order-status?${query}`, { cache: "no-store" }),
  );
}

/**
 * Vide la file d'attente dès que le réseau revient.
 *
 * Appelée au montage et à chaque retour de connexion. Chaque commande garde sa
 * `clientKey` : un envoi interrompu puis rejoué ne crée pas de doublon, c'est
 * le serveur qui le garantit.
 */
export async function flushPendingOrders(): Promise<{
  sent: number;
  failed: number;
  /** Commandes refusées par le serveur (article épuisé…), sorties de la file. */
  refused: { order: ShopOrderInput; message: string }[];
}> {
  const queue = pendingOrders();
  if (queue.length === 0) return { sent: 0, failed: 0, refused: [] };

  let sent = 0;
  const refused: { order: ShopOrderInput; message: string }[] = [];
  const remaining: ShopOrderInput[] = [];

  for (const order of queue) {
    try {
      const response = await apiFetch(
        `${API_URL}/shop/orders`,
        { method: "POST", ...json(order, NO_SESSION) },
        SHOP_ORDER_TIMEOUT_MS,
      );
      await parse<ShopOrderResult>(response);
      sent += 1;
    } catch (cause) {
      // Un refus définitif ne passera pas mieux demain : le garder en file
      // laissait croire au client que sa commande allait partir. Un quota
      // (429) ou un délai (408), lui, se retente.
      if (
        cause instanceof ApiError &&
        cause.status >= 400 &&
        cause.status < 500 &&
        cause.status !== 408 &&
        cause.status !== 429
      ) {
        refused.push({ order, message: cause.message });
      } else {
        remaining.push(order);
      }
    }
  }

  // Une commande déposée pendant l'envoi ne doit pas être écrasée.
  const handled = new Set(queue.map((order) => order.clientKey));
  const added = pendingOrders().filter((order) => !handled.has(order.clientKey));
  writeQueue([...remaining, ...added]);
  return { sent, failed: remaining.length, refused };
}

/** Relit une commande avec sa référence et les 4 derniers chiffres du téléphone. */
export async function getShopOrder(
  reference: string,
  phone: string,
): Promise<{
  reference: string;
  status: ShopOrderStatus;
  lines: ShopOrderLine[];
  totalCents: number;
  deliveryCents?: number;
  paymentStatus?: ShopPaymentStatus;
  currency: string;
  pickupAgencyId: string | null;
  createdAt: string;
} | null> {
  const response = await apiFetch(
    `${API_URL}/shop/orders/${encodeURIComponent(reference)}?phone=${encodeURIComponent(phone)}`,
    { cache: "no-store" },
  );
  if (response.status === 404) return null;
  return parse(response);
}

/** Articles et commandes, pour l'écran d'administration. */
/** Article complet, **vu de l'équipe** : brouillon, SKU, ordre d'affichage. */
export type AdminShopProduct = ShopProduct & {
  sku: string | null;
  images: string[];
  category: string | null;
  /** Catégorie de marchandise qui décide du supplément d'expédition. */
  cargoCategory?: CargoCategory | null;
  compareAtCents: number | null;
  weightGrams: number | null;
  tags: string | null;
  published: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
};

export async function listShopProducts(
  session: ApiSession = NO_SESSION,
): Promise<AdminShopProduct[]> {
  const response = await apiFetch(`${API_URL}/shop/admin/products`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return parse<AdminShopProduct[]>(response);
}

export async function saveShopProduct(
  input: {
    id?: string;
    name: string;
    description?: string;
    priceCents: number;
    currency: string;
    imageUrl?: string;
    sku?: string;
    stock?: number | null;
    published: boolean;
    sortOrder?: number;
  },
  session: ApiSession = NO_SESSION,
): Promise<ShopProduct> {
  const { id, ...body } = input;
  const response = await apiFetch(
    id ? `${API_URL}/shop/admin/products/${id}` : `${API_URL}/shop/admin/products`,
    { method: id ? "PATCH" : "POST", ...json(body, session) },
  );
  return parse<ShopProduct>(response);
}

export async function deleteShopProduct(
  id: string,
  session: ApiSession = NO_SESSION,
): Promise<void> {
  const response = await apiFetch(`${API_URL}/shop/admin/products/${id}`, {
    method: "DELETE",
    headers: authHeaders(session),
  });
  if (!response.ok) await parse(response);
}

export async function listShopOrders(
  params: { status?: string; search?: string } = {},
  session: ApiSession = NO_SESSION,
): Promise<{ data: ShopOrderRecord[]; meta: { total: number; newCount: number } }> {
  const query = new URLSearchParams();
  if (params.status) query.set("status", params.status);
  if (params.search) query.set("search", params.search);
  const response = await apiFetch(`${API_URL}/shop/admin/orders?${query}`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return parse(response);
}

export async function updateShopOrder(
  id: string,
  input: { status?: ShopOrderStatus; internalNote?: string },
  session: ApiSession = NO_SESSION,
): Promise<ShopOrderRecord> {
  const response = await apiFetch(`${API_URL}/shop/admin/orders/${id}`, {
    method: "PATCH",
    ...json(input, session),
  });
  return parse<ShopOrderRecord>(response);
}

/** Réglages de la boutique, tels que l'écran d'administration les édite. */
export type ShopSettings = {
  enabled: boolean;
  tagline: string;
  intro: string;
  defaultCurrency: string;
  deliveryFeeCents: number;
  freeDeliveryFromCents: number;
  pickupInfo: string;
  preparationDelay: string;
  pickupHours: string;
  confirmationMessage: string;
  whatsapp: string;
  email: string;
  terms: string;
  onlinePaymentEnabled: boolean;
  paymentNote: string;
};

export type ShopStaffRole = "MANAGER" | "PREPARER" | "SUPPORT";

export type ShopStaff = {
  id: string;
  memberId: string;
  role: ShopStaffRole;
  canManageProducts: boolean;
  canManageOrders: boolean;
  canManageSettings: boolean;
  note: string;
  active: boolean;
};

export type ShopChannelName =
  | "facebook"
  | "instagram"
  | "whatsapp"
  | "shopify"
  | "chariow"
  | "youcan"
  | "google";

export type ShopChannel = {
  id: string;
  channel: ShopChannelName;
  status: "DISCONNECTED" | "READY" | "ERROR";
  shopId: string;
  feedUrl: string;
  accountName: string;
  note: string;
  enabled: boolean;
  hasToken: boolean;
  lastCheckAt: string | null;
  lastCheckMessage: string | null;
};

export async function getShopSettings(): Promise<ShopSettings | null> {
  // Une vitrine doit s'afficher même si l'API est muette : les réglages
  // agrémentent la page, ils ne la conditionnent pas.
  try {
    const response = await apiFetch(`${API_URL}/shop/settings`, { ...publicRead });
    return await parse<ShopSettings>(response);
  } catch {
    return null;
  }
}

export async function listShopSettings(
  session: ApiSession = NO_SESSION,
): Promise<ShopSettings> {
  const response = await apiFetch(`${API_URL}/shop/admin/settings`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return parse<ShopSettings>(response);
}

export async function updateShopSettings(
  body: Partial<ShopSettings>,
  session: ApiSession = NO_SESSION,
): Promise<ShopSettings> {
  const response = await apiFetch(`${API_URL}/shop/admin/settings`, {
    method: "PATCH",
    headers: { "content-type": "application/json", ...authHeaders(session) },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  return parse<ShopSettings>(response);
}

export async function listShopStaff(
  session: ApiSession = NO_SESSION,
): Promise<ShopStaff[]> {
  const response = await apiFetch(`${API_URL}/shop/admin/staff`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return parse<ShopStaff[]>(response);
}

export async function listShopChannels(
  session: ApiSession = NO_SESSION,
): Promise<ShopChannel[]> {
  const response = await apiFetch(`${API_URL}/shop/admin/channels`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return parse<ShopChannel[]>(response);
}

/** Membres du personnel disponibles pour la boutique (comptes existants). */
export type TeamMemberOption = {
  id: string;
  fullName: string;
  email: string | null;
  role: string;
  isActive?: boolean;
};

export async function listTeamMembers(
  session: ApiSession = NO_SESSION,
): Promise<TeamMemberOption[]> {
  // `pageSize=100` : l'écran d'équipe boutique liste des personnes, pas une
  // page de journal ; au-delà, la recherche nommée reste disponible.
  const response = await apiFetch(`${API_URL}/users?pageSize=100`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  const payload = await parse<TeamMemberOption[] | { data: TeamMemberOption[] }>(response);
  return Array.isArray(payload) ? payload : (payload?.data ?? []);
}

// ------------------------------------------------------- place de marché

/** Une boutique de fournisseur, vue de la vitrine. */
export type PublicVendor = {
  id: string;
  name: string;
  slug: string;
  description: string;
  logoUrl: string | null;
  /** Bannière (photo de couverture) de la vitrine, si la boutique en a une. */
  bannerUrl?: string | null;
  /** Accent visuel `#RRGGBB` choisi par la boutique. */
  accentColor?: string | null;
  city: string;
  country: string | null;
  pickupInfo: string;
  currency: string;
};

export type VendorStatus = "PENDING" | "ACTIVE" | "SUSPENDED";

/** Boutique complète, telle que la direction la voit. */
export type VendorRecord = PublicVendor & {
  ownerUid: string;
  ownerEmail: string | null;
  status: VendorStatus;
  contactName: string;
  phone: string;
  email: string | null;
  open: boolean;
  commissionBps: number;
  reviewNote: string;
  reviewedAt: string | null;
  reviewedBy: string | null;
  createdAt: string;
  updatedAt: string;
};

export type MarketplaceSettings = {
  autoApprove: boolean;
  defaultCommissionBps: number;
};

/** Article vu par un fournisseur (son propre catalogue). */
export type VendorProduct = AdminShopProduct & { vendorId: string | null };

/**
 * Commande telle que la voit un fournisseur.
 *
 * Elle porte le nom et le téléphone du client : sans eux, un vendeur ne peut
 * pas préparer sereinement un retrait, et le client rappelle l'opérateur à sa
 * place. Les autres données personnelles restent hors de cet écran.
 */
export type VendorOrder = {
  id: string;
  reference: string;
  createdAt: string;
  status: ShopOrderStatus;
  orderStatus: ShopOrderStatus;
  lines: {
    productId?: string;
    name: string;
    quantity: number;
    unitPriceCents: number;
    lineTotalCents: number;
    /** Photo de l'article, pour préparer de vue. */
    imageUrl?: string | null;
  }[];
  subtotalCents: number;
  currency: string;
  city: string | null;
  pickupAgencyId: string | null;
  note: string | null;
  customerName: string;
  customerPhone: string;
  /** `PAID` = Mobile Money reçu, `COD` = à encaisser à la remise. */
  paymentStatus?: ShopPaymentStatus;
};

/** Fiche d'une commande boutique, ouverte par le vendeur. */
export type VendorOrderDetail = Omit<VendorOrder, "subtotalCents"> & {
  subtotalCents: number;
  deliveryCents: number;
  totalCents: number;
  customer: {
    fullName: string;
    phone: string;
    email: string | null;
    city: string | null;
    address: string | null;
    country: string | null;
  };
};

/** Client d'une boutique : quelqu'un qui a commandé chez elle. */
export type VendorClient = {
  key: string;
  fullName: string;
  phone: string;
  email: string | null;
  city: string | null;
  orders: number;
  spentCents: number;
  lastOrderAt: string;
  lastReference: string;
  currency: string;
};

/** Membre de l'équipe d'une boutique, composée par son propriétaire. */
export type VendorTeamMember = {
  id: string;
  vendorId: string;
  memberId: string;
  /** Compte du membre, une fois le code d'accès utilisé. */
  memberUid?: string | null;
  memberEmail?: string | null;
  /** Code d'accès encore valable, à dicter au membre (jamais affiché au membre). */
  inviteCode?: string | null;
  /** Vrai tant que le membre n'a pas encore utilisé son code. */
  pendingActivation?: boolean;
  invitedAt?: string | null;
  role: "MANAGER" | "PREPARER" | "SUPPORT";
  canManageProducts: boolean;
  canManageOrders: boolean;
  canManageSettings: boolean;
  note: string;
  active: boolean;
  fullName: string | null;
  email: string | null;
};

/** Invitation en attente : un code à donner au futur membre. */
export type VendorInvite = {
  id: string;
  vendorId: string;
  code: string;
  email: string;
  fullName: string;
  role: "MANAGER" | "PREPARER" | "SUPPORT";
  canManageProducts: boolean;
  canManageOrders: boolean;
  canManageSettings: boolean;
  expiresAt: string;
  createdAt: string;
};

/** Aperçu d'une invitation, avant création du compte. */
export type VendorInvitePreview = {
  email: string;
  fullName: string;
  role: "MANAGER" | "PREPARER" | "SUPPORT";
  shopName: string | null;
  slug: string | null;
  expiresAt: string;
};

export type VendorSession = {
  uid: string;
  email: string | null;
  vendor: {
    id: string;
    name: string;
    slug: string;
    status: VendorStatus;
    open: boolean;
    commissionBps: number;
    reviewNote: string;
    currency: string;
    city: string;
    country: string | null;
    phone: string;
    contactName: string;
    description: string;
    email: string | null;
    pickupInfo: string;
    logoUrl: string | null;
    bannerUrl?: string | null;
    accentColor?: string | null;
  } | null;
  isStaff: boolean;
  canSelfApprove: boolean;
  /** Propriétaire de la boutique, ou membre de son équipe. */
  role?: "OWNER" | "MEMBER" | null;
  member?: {
    id: string;
    role: "MANAGER" | "PREPARER" | "SUPPORT";
    canManageProducts: boolean;
    canManageOrders: boolean;
    canManageSettings: boolean;
  } | null;
};

/** Annuaire public des boutiques + ouverture des candidatures. */
export async function getShopMarketplace(): Promise<{
  vendors: PublicVendor[];
  openToVendors: boolean;
  autoApprove: boolean;
}> {
  try {
    const response = await apiFetch(`${API_URL}/shop/marketplace`, { ...publicRead });
    return await parse(response);
  } catch {
    // La vitrine s'affiche sans annuaire : ce n'est pas une raison de la vider.
    return { vendors: [], openToVendors: true, autoApprove: false };
  }
}

export async function getShopVendor(slug: string): Promise<PublicVendor | null> {
  const response = await apiFetch(`${API_URL}/shop/marketplace/${encodeURIComponent(slug)}`, {
    cache: "no-store",
  });
  if (response.status === 404) return null;
  return parse<PublicVendor>(response);
}

/** Session fournisseur : sait s'il faut créer la boutique ou l'afficher. */
export async function getVendorSession(
  session: ApiSession = NO_SESSION,
): Promise<VendorSession> {
  const response = await apiFetch(`${API_URL}/shop/vendor/session`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return parse<VendorSession>(response);
}

/* ------------------------------------------------- invitations d'équipe */

export async function listVendorInvites(
  session: ApiSession = NO_SESSION,
): Promise<VendorInvite[]> {
  const response = await apiFetch(`${API_URL}/shop/vendor/team/invites`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return parse<VendorInvite[]>(response);
}

export async function createVendorInvite(
  input: {
    email: string;
    fullName?: string;
    role?: "MANAGER" | "PREPARER" | "SUPPORT";
    canManageProducts?: boolean;
    canManageOrders?: boolean;
    canManageSettings?: boolean;
  },
  session: ApiSession = NO_SESSION,
): Promise<VendorInvite> {
  const response = await apiFetch(`${API_URL}/shop/vendor/team/invites`, {
    method: "POST",
    cache: "no-store",
    headers: authHeaders(session),
    body: JSON.stringify(input),
  });
  return parse<VendorInvite>(response);
}

export async function cancelVendorInvite(
  id: string,
  session: ApiSession = NO_SESSION,
): Promise<{ deleted: true }> {
  const response = await apiFetch(`${API_URL}/shop/vendor/team/invites/${encodeURIComponent(id)}`, {
    method: "DELETE",
    cache: "no-store",
    headers: authHeaders(session),
  });
  return parse<{ deleted: true }>(response);
}

/** Vérifie un code d'invitation (page publique d'activation). */
export async function lookupVendorInvite(code: string): Promise<VendorInvitePreview | null> {
  const response = await apiFetch(
    `${API_URL}/shop/vendor-invites/lookup?code=${encodeURIComponent(code)}`,
    { cache: "no-store" },
  );
  if (response.status === 404) return null;
  return parse<VendorInvitePreview>(response);
}

/** Crée le compte du membre et consomme le code. */
export async function activateVendorInvite(input: {
  code: string;
  email: string;
  password: string;
  fullName?: string;
}): Promise<{ ok: true; shopName: string; slug: string; role: string }> {
  const response = await apiFetch(`${API_URL}/shop/vendor-invites/activate`, {
    method: "POST",
    cache: "no-store",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
  return parse<{ ok: true; shopName: string; slug: string; role: string }>(response);
}

/**
 * Rejoint une équipe avec un code, depuis un compte **déjà connecté**.
 *
 * Le repli utile quand l'adresse a déjà un compte NATAPHIL : on ne recrée pas
 * de compte, on rattache celui de la session.
 */
export async function joinVendorTeamWithCode(
  code: string,
  session: ApiSession = NO_SESSION,
): Promise<{ ok: true; shopName: string; slug: string; role: string }> {
  const response = await apiFetch(`${API_URL}/shop/vendor-invites/join`, {
    method: "POST",
    cache: "no-store",
    headers: authHeaders(session),
    body: JSON.stringify({ code }),
  });
  return parse<{ ok: true; shopName: string; slug: string; role: string }>(response);
}

export async function createVendorShop(
  input: {
    name: string;
    slug: string;
    city?: string;
    country?: string;
    phone?: string;
    contactName?: string;
    description?: string;
    currency?: string;
  },
  session: ApiSession = NO_SESSION,
): Promise<VendorRecord> {
  const response = await apiFetch(`${API_URL}/shop/vendor`, {
    method: "POST",
    ...json(input, session),
  });
  return parse<VendorRecord>(response);
}

export async function updateVendorShop(
  input: Partial<{
    name: string;
    description: string;
    city: string;
    country: string;
    phone: string;
    contactName: string;
    email: string;
    pickupInfo: string;
    currency: string;
    open: boolean;
    logoUrl: string;
    bannerUrl: string;
    accentColor: string;
  }>,
  session: ApiSession = NO_SESSION,
): Promise<VendorRecord> {
  const response = await apiFetch(`${API_URL}/shop/vendor`, {
    method: "PATCH",
    ...json(input, session),
  });
  return parse<VendorRecord>(response);
}

export async function getVendorStats(
  session: ApiSession = NO_SESSION,
): Promise<{
  products: number;
  published: number;
  outOfStock: number;
  orders: number;
  pending: number;
  salesCents: number;
  currency: string;
}> {
  const response = await apiFetch(`${API_URL}/shop/vendor/stats`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return parse(response);
}

export async function listVendorProducts(
  session: ApiSession = NO_SESSION,
): Promise<VendorProduct[]> {
  const response = await apiFetch(`${API_URL}/shop/vendor/products`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return parse<VendorProduct[]>(response);
}

export async function listVendorOrders(
  session: ApiSession = NO_SESSION,
): Promise<VendorOrder[]> {
  const response = await apiFetch(`${API_URL}/shop/vendor/orders`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return parse<VendorOrder[]>(response);
}

export async function getVendorOrder(
  id: string,
  session: ApiSession = NO_SESSION,
): Promise<VendorOrderDetail> {
  const response = await apiFetch(`${API_URL}/shop/vendor/orders/${encodeURIComponent(id)}`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return parse<VendorOrderDetail>(response);
}

export async function listVendorClients(
  session: ApiSession = NO_SESSION,
): Promise<VendorClient[]> {
  const response = await apiFetch(`${API_URL}/shop/vendor/clients`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return parse<VendorClient[]>(response);
}

export async function listVendorTeam(
  session: ApiSession = NO_SESSION,
): Promise<VendorTeamMember[]> {
  const response = await apiFetch(`${API_URL}/shop/vendor/team`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return parse<VendorTeamMember[]>(response);
}

/**
 * Adresse de la facture PDF : c'est un lien, pas un appel JSON.
 *
 * Elle passe par une route du site (`/fournisseur/facture/<id>`) qui ajoute le
 * jeton de session côté serveur : dans le navigateur, un lien n'a pas d'en-tête
 * `Authorization`, et l'API refuse alors la requête.
 */
export function vendorInvoiceUrl(id: string, download = false): string {
  return `/fournisseur/facture/${encodeURIComponent(id)}${download ? "?telecharger=1" : ""}`;
}

export async function setVendorOrderStatus(
  id: string,
  status: ShopOrderStatus,
  session: ApiSession = NO_SESSION,
): Promise<{ updated: true; status: ShopOrderStatus }> {
  const response = await apiFetch(`${API_URL}/shop/vendor/orders/${encodeURIComponent(id)}`, {
    method: "PATCH",
    ...json({ status }, session),
  });
  return parse(response);
}

/** Boutiques, pour la direction. */
export async function listVendors(
  params: { status?: string; search?: string } = {},
  session: ApiSession = NO_SESSION,
): Promise<VendorRecord[]> {
  const query = new URLSearchParams();
  if (params.status) query.set("status", params.status);
  if (params.search) query.set("search", params.search);
  const response = await apiFetch(`${API_URL}/shop/vendors?${query}`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return parse<VendorRecord[]>(response);
}

export async function reviewVendor(
  id: string,
  input: { status: VendorStatus; commissionBps?: number; note?: string },
  session: ApiSession = NO_SESSION,
): Promise<VendorRecord> {
  const response = await apiFetch(`${API_URL}/shop/vendors/${encodeURIComponent(id)}`, {
    method: "PATCH",
    ...json(input, session),
  });
  return parse<VendorRecord>(response);
}

export async function getMarketplaceSettings(
  session: ApiSession = NO_SESSION,
): Promise<MarketplaceSettings> {
  const response = await apiFetch(`${API_URL}/shop/vendors/settings`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return parse<MarketplaceSettings>(response);
}

export async function updateMarketplaceSettings(
  input: Partial<MarketplaceSettings>,
  session: ApiSession = NO_SESSION,
): Promise<MarketplaceSettings> {
  const response = await apiFetch(`${API_URL}/shop/vendors/settings`, {
    method: "PATCH",
    ...json(input, session),
  });
  return parse<MarketplaceSettings>(response);
}

/** Compteurs du tableau de bord boutique, place de marché comprise. */
export type ShopStats = {
  products: number;
  published: number;
  outOfStock: number;
  categories: string[];
  vendors: number;
  pendingVendors: number;
  commissionCents: number;
  /** Par devise. Absent d'une API plus ancienne. */
  commissions?: Record<string, number>;
  vendorSalesCents: number;
};

export async function getShopStats(session: ApiSession = NO_SESSION): Promise<ShopStats> {
  const response = await apiFetch(`${API_URL}/shop/admin/stats`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return parse<ShopStats>(response);
}

// ------------------------------------------ messagerie client ↔ boutique

/** Auteur d'un message : le client, ou la boutique. */
export type ShopMessageAuthor = "CLIENT" | "SHOP";

export type ShopMessage = {
  id: string;
  author: ShopMessageAuthor;
  authorName: string;
  body: string;
  createdAt: string;
};

/** Conversation entre un client et une boutique, vue **client**. */
export type ClientConversation = {
  id: string;
  vendorId: string;
  vendorName: string;
  vendorSlug: string;
  clientName: string;
  clientEmail: string | null;
  productId: string | null;
  productName: string | null;
  subject: string;
  messages: ShopMessage[];
  createdAt: string;
  updatedAt: string;
  lastAuthor: ShopMessageAuthor | null;
  lastMessage: string | null;
  lastMessageAt: string | null;
  /** Dernier message lu par le client. */
  clientReadId: string | null;
  /** Messages de la boutique non lus par le client. */
  unread: number;
};

/** Conversation vue **boutique** : nom et e-mail du client, rien de plus. */
export type VendorConversation = Omit<ClientConversation, "clientReadId"> & {
  vendorReadId: string | null;
};

/** Commande telle qu'un client retrouve son historique. */
export type ClientShopOrderLine = {
  productId: string;
  name: string;
  quantity: number;
  unitPriceCents: number;
  lineTotalCents: number;
  vendorName: string | null;
  /** Vignette de l'article, pour reconnaître la commande d'un coup d'œil. */
  imageUrl: string | null;
};

export type ClientShopOrder = {
  id: string;
  reference: string;
  status: ShopOrderStatus;
  createdAt: string;
  currency: string;
  totalCents: number;
  city: string | null;
  pickupAgencyId: string | null;
  note: string | null;
  lines: ClientShopOrderLine[];
};

export type ClientShopOrderHistory = {
  data: ClientShopOrder[];
  meta: { total: number; spentCents: number; currency: string | null };
};

export async function listClientConversations(
  session: ApiSession,
): Promise<{ data: ClientConversation[]; unread: number }> {
  const response = await apiFetch(`${API_URL}/client/shop/conversations`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return parse<{ data: ClientConversation[]; unread: number }>(response);
}

/**
 * Ouvre ou reprend une conversation avec une boutique.
 *
 * `vendorSlug` est l'adresse publique de la boutique : c'est la seule identité
 * qu'envoie le navigateur, et l'API retrouve la boutique par elle.
 */
export async function startShopConversation(
  input: {
    vendorSlug: string;
    productId?: string;
    /** Nom de l'article, pour composer le sujet quand l'API n'en donne pas. */
    productName?: string;
    subject?: string;
    message: string;
    clientName?: string;
  },
  session: ApiSession,
): Promise<ClientConversation> {
  const { productName, ...payload } = input;
  const body = {
    ...payload,
    subject: payload.subject ?? (productName ? `Question sur « ${productName} »` : undefined),
  };
  const response = await apiFetch(`${API_URL}/client/shop/conversations`, {
    method: "POST",
    ...json(body, session),
  });
  return parse<ClientConversation>(response);
}

export async function replyShopConversation(
  id: string,
  message: string,
  session: ApiSession,
): Promise<ClientConversation> {
  const response = await apiFetch(
    `${API_URL}/client/shop/conversations/${encodeURIComponent(id)}/messages`,
    { method: "POST", ...json({ message }, session) },
  );
  return parse<ClientConversation>(response);
}

export async function markShopConversationRead(
  id: string,
  session: ApiSession,
): Promise<{ unread: number }> {
  const response = await apiFetch(
    `${API_URL}/client/shop/conversations/${encodeURIComponent(id)}/read`,
    { method: "POST", ...json({}, session) },
  );
  return parse<{ unread: number }>(response);
}

/** Historique des commandes du client connecté, vignettes comprises. */
export async function listClientShopOrders(
  session: ApiSession,
): Promise<ClientShopOrderHistory> {
  const response = await apiFetch(`${API_URL}/client/shop/orders`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return parse<ClientShopOrderHistory>(response);
}

/**
 * Rattache une commande passée avant la création du compte.
 *
 * Référence + 4 derniers chiffres du téléphone, comme sur le reçu : c'est le
 * seul chemin pour retrouver une commande faite avec une autre adresse.
 */
export async function claimShopOrder(
  input: { reference: string; phone: string },
  session: ApiSession,
): Promise<{ reference: string; status: ShopOrderStatus; totalCents: number; currency: string }> {
  const response = await apiFetch(`${API_URL}/client/shop/orders/claim`, {
    method: "POST",
    ...json(input, session),
  });
  return parse(response);
}

/** Conversations d'une boutique (côté fournisseur). */
export async function listVendorConversations(
  session: ApiSession = NO_SESSION,
): Promise<VendorConversation[]> {
  const response = await apiFetch(`${API_URL}/shop/vendor/messages`, {
    cache: "no-store",
    headers: authHeaders(session),
  });
  return parse<VendorConversation[]>(response);
}

export async function replyVendorConversation(
  id: string,
  message: string,
  session: ApiSession = NO_SESSION,
): Promise<VendorConversation> {
  const response = await apiFetch(
    `${API_URL}/shop/vendor/messages/${encodeURIComponent(id)}`,
    { method: "POST", ...json({ message }, session) },
  );
  return parse<VendorConversation>(response);
}

export async function markVendorConversationRead(
  id: string,
  session: ApiSession = NO_SESSION,
): Promise<{ unread: number }> {
  const response = await apiFetch(
    `${API_URL}/shop/vendor/messages/${encodeURIComponent(id)}/read`,
    { method: "POST", ...json({}, session) },
  );
  return parse<{ unread: number }>(response);
}


/* ------------------------------------------------------------------ *
 * Partenaires de la page publique (bandeau de l'accueil)              *
 * ------------------------------------------------------------------ */

export type Partner = {
  id: string;
  name: string;
  country: string;
  logoUrl: string;
  active: boolean;
};

/** Partenaires actifs — ouvert, l'accueil en a besoin pour un anonyme. */
export async function listPublicPartners(): Promise<Partner[]> {
  const response = await apiFetch(`${API_URL}/site/partners`, {
    ...publicRead,
  });
  return parse<Partner[]>(response);
}

/** Liste complète (admin, jeton requis). */
export async function listAdminPartners(
  session: ApiSession = NO_SESSION,
): Promise<Partner[]> {
  const response = await apiFetch(`${API_URL}/site/partners/all`, {
    headers: authHeaders(session),
  });
  return parse<Partner[]>(response);
}

/** Remplace la liste entière. */
export async function savePartnersApi(
  partners: Partner[],
  session: ApiSession = NO_SESSION,
): Promise<Partner[]> {
  const response = await apiFetch(`${API_URL}/site/partners`, {
    method: "PUT",
    headers: {
      ...authHeaders(session),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ partners }),
  });
  return parse<Partner[]>(response);
}

// ------------------------------------------------------- abonnement manuel

/** Configuration globale de l'abonnement, posée par la direction. */
export type SubscriptionConfig = {
  amountCents: number;
  currency: string;
  instructions: string;
  active: boolean;
  /** Ferme la vitrine des boutiques en retard. */
  enforce: boolean;
  trialDays: number;
  graceDays: number;
};

/** État d'abonnement d'une boutique (vue propriétaire). */
export type VendorSubscriptionView = {
  config: SubscriptionConfig;
  status: "none" | "current" | "due" | "pending";
  terms: { trial: boolean; dueOn: string; closesOn: string; blocked: boolean };
  paidUntil?: string;
  pending?: { reference: string; at: string; url?: string | null; collectionId?: string | null };
  history?: { at: string; reference: string; paidUntil: string }[];
};

/** État de tous les abonnements (vue administration). */
export type AdminSubscriptionView = {
  config: SubscriptionConfig;
  shops: Array<{
    id: string;
    name: string;
    slug: string;
    status: VendorStatus;
    ownerEmail: string | null;
    dueOn: string;
    blocked: boolean;
    paidUntil?: string;
    pending?: { reference: string; at: string };
  }>;
};

/** État d'abonnement du vendeur connecté. */
export async function getVendorSubscription(
  session: ApiSession = NO_SESSION,
): Promise<VendorSubscriptionView> {
  const response = await apiFetch(`${API_URL}/shop/vendor/subscription`, {
    method: "GET",
    ...json(undefined, session),
  });
  return parse<VendorSubscriptionView>(response);
}

/** Dépose la référence du paiement (virement ou Mobile Money). */
export async function payVendorSubscription(
  reference: string,
  session: ApiSession = NO_SESSION,
): Promise<{ status: "pending"; pending: { reference: string; at: string } }> {
  const response = await apiFetch(`${API_URL}/shop/vendor/subscription/pay`, {
    method: "POST",
    ...json({ reference }, session),
  });
  return parse<{ status: "pending"; pending: { reference: string; at: string } }>(response);
}

/** Configuration + boutiques (administration). */
export async function getAdminSubscription(
  session: ApiSession = NO_SESSION,
): Promise<AdminSubscriptionView> {
  const response = await apiFetch(`${API_URL}/shop/admin/subscription`, {
    method: "GET",
    ...json(undefined, session),
  });
  return parse<AdminSubscriptionView>(response);
}

/** Enregistre la configuration globale de l'abonnement. */
export async function saveAdminSubscriptionConfig(
  patch: Partial<SubscriptionConfig>,
  session: ApiSession = NO_SESSION,
): Promise<SubscriptionConfig> {
  const response = await apiFetch(`${API_URL}/shop/admin/subscription`, {
    method: "PATCH",
    ...json(patch, session),
  });
  return parse<SubscriptionConfig>(response);
}

/** Valide ou refuse un paiement en attente. */
export async function validateAdminSubscription(
  vendorId: string,
  action: "validate" | "reject",
  session: ApiSession = NO_SESSION,
): Promise<{ paidUntil?: string }> {
  const response = await apiFetch(`${API_URL}/shop/admin/subscription/validate`, {
    method: "POST",
    ...json({ vendorId, action }, session),
  });
  return parse<{ paidUntil?: string }>(response);
}

// ------------------------------------------------- portefeuille et décaissements

export type PayoutStatus = "REQUESTED" | "SENDING" | "PROCESSING" | "PAID" | "FAILED" | "REFUSED";
export type MobileOperator = "MTN" | "AIRTEL";

/** Montants en unités **entières** de leur devise (jamais en centimes). */
export type WalletBalance = {
  currency: string;
  available: number;
  pending: number;
  inProgress: number;
  paid: number;
};

export type VendorWallet = {
  configured: boolean;
  /** Plus petit retrait Mobile Money, en francs CFA. */
  minimum: number;
  balances: WalletBalance[];
  items: {
    id: string;
    amount: number;
    currency?: string;
    method?: "MOBILE" | "BANK";
    bankName?: string | null;
    accountNumber?: string | null;
    bankReference?: string | null;
    phone: string;
    operator: MobileOperator;
    status: PayoutStatus;
    note: string | null;
    createdAt: string;
  }[];
};

export type Payout = VendorWallet["items"][number] & {
  vendorName: string | null;
  recipientName: string;
  fee: number | null;
  reason: string;
  requestedBy: string;
  reviewedBy: string | null;
};

export type PayoutsView = {
  configured: boolean;
  live: boolean;
  balance: number | null;
  minimum: number;
  items: Payout[];
};

export async function getVendorWallet(session: ApiSession = NO_SESSION): Promise<VendorWallet> {
  const response = await apiFetch(`${API_URL}/shop/vendor/wallet`, {
    method: "GET",
    ...json(undefined, session),
  });
  return parse<VendorWallet>(response);
}

export async function listPayouts(session: ApiSession = NO_SESSION): Promise<PayoutsView> {
  const response = await apiFetch(`${API_URL}/shop/payouts`, {
    method: "GET",
    ...json(undefined, session),
  });
  return parse<PayoutsView>(response);
}

export async function requestWithdrawal(
  body: Record<string, unknown>,
  session: ApiSession = NO_SESSION,
): Promise<{ id: string }> {
  const response = await apiFetch(`${API_URL}/shop/vendor/wallet/payouts`, {
    method: "POST",
    ...json(body, session),
  });
  return parse<{ id: string }>(response);
}

/** `path` : "" pour préparer, puis `<id>/send`, `/settle`, `/check` ou `/refuse`. */
export async function postPayout(
  path: string,
  body: Record<string, unknown>,
  session: ApiSession = NO_SESSION,
): Promise<unknown> {
  const response = await apiFetch(`${API_URL}/shop/payouts${path ? `/${path}` : ""}`, {
    method: "POST",
    ...json(body, session),
  });
  return parse<unknown>(response);
}
