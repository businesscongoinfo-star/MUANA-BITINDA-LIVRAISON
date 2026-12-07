/**
 * Énumérations métier.
 *
 * Elles étaient générées par Prisma ; elles vivent désormais dans le code
 * applicatif et servent de source unique pour la base (Firestore) comme pour
 * la validation des DTO.
 */

export const Role = {
  ADMIN: 'ADMIN',
  MANAGER: 'MANAGER',
  AGENT: 'AGENT',
  COURIER: 'COURIER',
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
