/**
 * Énumérations métier.
 *
 * Elles étaient générées par Prisma ; elles vivent désormais dans le code
 * applicatif et servent de source unique pour la base (Firestore) comme pour
 * la validation des DTO.
 */

/**
 * Rôles métier — miroir de `packages/shared/src/roles.ts`.
 *
 * Les quatre rôles d'origine (ADMIN, MANAGER, AGENT, COURIER) gardent
 * exactement leur sens : aucune fiche existante ne doit être migrée. Les
 * nouveaux rôles précisent un métier (administrateur pays, entrepôt, finances,
 * livreur…) et s'appuient sur les permissions pour délimiter les actions.
 */
export const Role = {
  SUPER_ADMIN: 'SUPER_ADMIN',
  ADMIN: 'ADMIN',
  COUNTRY_ADMIN: 'COUNTRY_ADMIN',
  MANAGER: 'MANAGER',
  LOGISTICS_MANAGER: 'LOGISTICS_MANAGER',
  IMPORT_EXPORT_MANAGER: 'IMPORT_EXPORT_MANAGER',
  WAREHOUSE_MANAGER: 'WAREHOUSE_MANAGER',
  DELIVERY_MANAGER: 'DELIVERY_MANAGER',
  MOTO_MANAGER: 'MOTO_MANAGER',
  FINANCE_MANAGER: 'FINANCE_MANAGER',
  SALES_MANAGER: 'SALES_MANAGER',
  AGENT: 'AGENT',
  TRACKING_AGENT: 'TRACKING_AGENT',
  CUSTOMER_SERVICE: 'CUSTOMER_SERVICE',
  STOCK_KEEPER: 'STOCK_KEEPER',
  DRIVER: 'DRIVER',
  COURIER: 'COURIER',
  PARTNER: 'PARTNER',
  CUSTOMER_COMPANY: 'CUSTOMER_COMPANY',
  CUSTOMER_INDIVIDUAL: 'CUSTOMER_INDIVIDUAL',
} as const;

export type Role = (typeof Role)[keyof typeof Role];

export const CustomerType = {
  INDIVIDUAL: 'INDIVIDUAL',
  COMPANY: 'COMPANY',
} as const;

export type CustomerType = (typeof CustomerType)[keyof typeof CustomerType];

export const ShipmentStatus = {
  PENDING: 'PENDING',
  CONFIRMED: 'CONFIRMED',
  PICKED_UP: 'PICKED_UP',
  IN_TRANSIT: 'IN_TRANSIT',
  OUT_FOR_DELIVERY: 'OUT_FOR_DELIVERY',
  DELIVERED: 'DELIVERED',
  RETURNED: 'RETURNED',
  CANCELLED: 'CANCELLED',
} as const;

export type ShipmentStatus = (typeof ShipmentStatus)[keyof typeof ShipmentStatus];

export const ShipmentPriority = {
  STANDARD: 'STANDARD',
  EXPRESS: 'EXPRESS',
  SAME_DAY: 'SAME_DAY',
} as const;

export type ShipmentPriority =
  (typeof ShipmentPriority)[keyof typeof ShipmentPriority];

export const PaymentStatus = {
  UNPAID: 'UNPAID',
  PARTIALLY_PAID: 'PARTIALLY_PAID',
  PAID: 'PAID',
  REFUNDED: 'REFUNDED',
} as const;

export type PaymentStatus = (typeof PaymentStatus)[keyof typeof PaymentStatus];

export const PaymentMethod = {
  CASH: 'CASH',
  MOBILE_MONEY: 'MOBILE_MONEY',
  BANK_TRANSFER: 'BANK_TRANSFER',
  CARD: 'CARD',
} as const;

export type PaymentMethod = (typeof PaymentMethod)[keyof typeof PaymentMethod];

/**
 * Devises de facturation.
 *
 * Les opérations partent de Chine, de Turquie, des Émirats, du Nigeria, du
 * Cameroun et desservent le monde : se limiter au dollar et aux deux francs
 * obligeait l'agent à convertir de tête et faussait les recettes. La liste
 * couvre les monnaies réellement rencontrées au guichet ; elle s'étend ici,
 * sans migration de données (le code ISO est stocké tel quel).
 */
export const Currency = {
  USD: 'USD',
  EUR: 'EUR',
  GBP: 'GBP',
  CNY: 'CNY',
  AED: 'AED',
  TRY: 'TRY',
  NGN: 'NGN',
  ZAR: 'ZAR',
  /** Franc CFA (Congo-Brazzaville, Cameroun, Gabon…). */
  XAF: 'XAF',
  /** Franc CFA (Afrique de l'Ouest : Sénégal, Côte d'Ivoire…). */
  XOF: 'XOF',
  CDF: 'CDF',
  AOA: 'AOA',
  RWF: 'RWF',
  KES: 'KES',
  MAD: 'MAD',
} as const;

export type Currency = (typeof Currency)[keyof typeof Currency];

/** Statuts terminaux : une expédition n'en sort plus. */
export const TERMINAL_STATUSES: ReadonlySet<ShipmentStatus> = new Set([
  ShipmentStatus.DELIVERED,
  ShipmentStatus.RETURNED,
  ShipmentStatus.CANCELLED,
]);

/** Types de site du réseau international. */
export const SiteType = {
  /** Siège / organisation centrale. */
  HEADQUARTERS: 'HEADQUARTERS',
  /** Bureau international (sourcing, représentation). */
  OFFICE: 'OFFICE',
  /** Agence commerciale avec guichet. */
  AGENCY: 'AGENCY',
  /** Entrepôt de stockage. */
  WAREHOUSE: 'WAREHOUSE',
  /** Point de collecte (dépôt partenaire). */
  COLLECTION_POINT: 'COLLECTION_POINT',
  /** Centre de transit / hub de groupage. */
  TRANSIT_HUB: 'TRANSIT_HUB',
} as const;

export type SiteType = (typeof SiteType)[keyof typeof SiteType];

/**
 * Événements de notification client.
 *
 * Le cahier des charges de la vague 4 en cite huit (réception, préparation,
 * départ, arrivée, retrait, livraison) plus les événements financiers et
 * incidents. Ils servent de clé de gabarit **et** de clé d'idempotence : un
 * même événement sur un même colis ne part qu'une fois par canal.
 */
export const DeliveryEvent = {
  RECEIVED_AT_WAREHOUSE: 'RECEIVED_AT_WAREHOUSE',
  PREPARING: 'PREPARING',
  DEPARTED: 'DEPARTED',
  ARRIVED_IN_COUNTRY: 'ARRIVED_IN_COUNTRY',
  RECEIVED_AT_OFFICE: 'RECEIVED_AT_OFFICE',
  READY_FOR_PICKUP: 'READY_FOR_PICKUP',
  OUT_FOR_DELIVERY: 'OUT_FOR_DELIVERY',
  DELIVERED: 'DELIVERED',
  PAYMENT_RECEIVED: 'PAYMENT_RECEIVED',
  PAYMENT_DUE: 'PAYMENT_DUE',
  EXTRA_FEES: 'EXTRA_FEES',
  DELAYED: 'DELAYED',
  INCIDENT: 'INCIDENT',
  MISSING_DOCUMENT: 'MISSING_DOCUMENT',
  DESTINATION_CHANGED: 'DESTINATION_CHANGED',
  DELIVERY_FAILED: 'DELIVERY_FAILED',
} as const;

export type DeliveryEvent = (typeof DeliveryEvent)[keyof typeof DeliveryEvent];

/** Événements transformés en message client (les autres restent internes). */
export const CLIENT_EVENTS: ReadonlySet<string> = new Set([
  'RECEIVED_AT_WAREHOUSE',
  'PREPARING',
  'DEPARTED',
  'ARRIVED_IN_COUNTRY',
  'RECEIVED_AT_OFFICE',
  'READY_FOR_PICKUP',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'PAYMENT_RECEIVED',
  'PAYMENT_DUE',
  'EXTRA_FEES',
  'DELAYED',
  'INCIDENT',
  'MISSING_DOCUMENT',
  'DESTINATION_CHANGED',
  'DELIVERY_FAILED',
]);

/** Statuts d'un message dans la file d'envoi. */
export const QueueStatus = {
  PENDING: 'PENDING',
  SENDING: 'SENDING',
  SENT: 'SENT',
  DELIVERED: 'DELIVERED',
  FAILED: 'FAILED',
  RETRY: 'RETRY',
  /** Le client a refusé ce canal, ou il n'a pas de coordonnée. */
  SKIPPED: 'SKIPPED',
} as const;

export type QueueStatus = (typeof QueueStatus)[keyof typeof QueueStatus];

/** Types d'incident ouvrant une réclamation. */
export const IncidentType = {
  DAMAGED: 'DAMAGED',
  LOST: 'LOST',
  DELAYED: 'DELAYED',
  WRONG_ADDRESS: 'WRONG_ADDRESS',
  CUSTOMS: 'CUSTOMS',
  PAYMENT: 'PAYMENT',
  OTHER: 'OTHER',
} as const;

export type IncidentType = (typeof IncidentType)[keyof typeof IncidentType];

export const IncidentStatus = {
  OPEN: 'OPEN',
  IN_PROGRESS: 'IN_PROGRESS',
  RESOLVED: 'RESOLVED',
  REJECTED: 'REJECTED',
} as const;

export type IncidentStatus =
  (typeof IncidentStatus)[keyof typeof IncidentStatus];

/** État des marchandises constaté à la réception physique. */
export const GoodsCondition = {
  GOOD: 'GOOD',
  DAMAGED: 'DAMAGED',
  PARTIAL: 'PARTIAL',
  MISSING: 'MISSING',
} as const;

export type GoodsCondition =
  (typeof GoodsCondition)[keyof typeof GoodsCondition];

/** Niveau de gravité d'un incident. */
export const IncidentSeverity = {
  LOW: 'LOW',
  MEDIUM: 'MEDIUM',
  HIGH: 'HIGH',
} as const;

export type IncidentSeverity =
  (typeof IncidentSeverity)[keyof typeof IncidentSeverity];

/** Cycle de vie d'un conteneur / groupage. */
export const ContainerStatus = {
  PLANNED: 'PLANNED',
  LOADING: 'LOADING',
  IN_TRANSIT: 'IN_TRANSIT',
  ARRIVED: 'ARRIVED',
  CLEARED: 'CLEARED',
  CLOSED: 'CLOSED',
} as const;

export type ContainerStatus =
  (typeof ContainerStatus)[keyof typeof ContainerStatus];
