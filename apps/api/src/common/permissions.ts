import type { Role } from './enums.js';

/**
 * Rôles et permissions — miroir de `packages/shared/src/roles.ts`.
 * (L'API ne dépend pas du package partagé : elle reste autonome au déploiement.)
 */

export const ALL_PERMISSIONS = [
  'shipments.create',
  'shipments.status',
  'shipments.update',
  'shipments.read',
  'customers.manage',
  'partners.manage',
  'agencies.manage',
  'network.manage',
  'users.manage',
  'warehouse.manage',
  'containers.manage',
  'finance.manage',
  'pricing.manage',
  'documents.manage',
  'support.manage',
  'audit.read',
  'settings.manage',
  'moto.manage',
] as const;

export type Permission = (typeof ALL_PERMISSIONS)[number];

/**
 * Rôles de direction : ils voient tout et peuvent tout, sauf ce que la loi ou
 * la séparation des tâches interdit (les réglages publics restent à
 * l'administrateur général).
 */
const GOVERNANCE: Permission[] = [...ALL_PERMISSIONS];

/** Opérations sur les colis. */
const OPS: Permission[] = [
  'shipments.read',
  'shipments.create',
  'shipments.status',
  'shipments.update',
];

export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  SUPER_ADMIN: GOVERNANCE,
  ADMIN: GOVERNANCE,
  // L'administrateur pays pilote son pays ; les réglages publics de l'entreprise
  // (nom, téléphone, adresse imprimés sur les reçus) restent à l'administrateur
  // général.
  COUNTRY_ADMIN: GOVERNANCE.filter((permission) => permission !== 'settings.manage'),
  MANAGER: [...OPS, 'customers.manage', 'users.manage', 'audit.read', 'moto.manage'],
  LOGISTICS_MANAGER: [...OPS, 'containers.manage', 'support.manage', 'audit.read', 'moto.manage'],
  IMPORT_EXPORT_MANAGER: [
    ...OPS,
    'containers.manage',
    'pricing.manage',
    'documents.manage',
  ],
  WAREHOUSE_MANAGER: [...OPS, 'warehouse.manage', 'documents.manage'],
  DELIVERY_MANAGER: [...OPS, 'support.manage', 'moto.manage'],
  // Rien que la livraison à moto, et dans ses seules villes (`moto-managers.service.ts`).
  MOTO_MANAGER: ['moto.manage'],
  FINANCE_MANAGER: ['finance.manage', 'documents.manage', 'audit.read'],
  SALES_MANAGER: [
    'customers.manage',
    'partners.manage',
    'pricing.manage',
    'documents.manage',
  ],
  AGENT: ['shipments.create', 'shipments.status', 'customers.manage'],
  TRACKING_AGENT: ['shipments.status', 'shipments.read'],
  CUSTOMER_SERVICE: ['shipments.read', 'customers.manage', 'support.manage'],
  STOCK_KEEPER: ['warehouse.manage', 'shipments.read'],
  DRIVER: ['shipments.read', 'shipments.status'],
  COURIER: ['shipments.status'],
  PARTNER: ['shipments.read', 'shipments.create'],
  CUSTOMER_COMPANY: ['shipments.read'],
  CUSTOMER_INDIVIDUAL: [],
};

/** Permissions effectives = rôle + permissions supplémentaires accordées. */
export function effectivePermissions(
  role: Role | undefined | null,
  extras: string[] = [],
): string[] {
  return [...new Set([...(role ? (ROLE_PERMISSIONS[role] ?? []) : []), ...extras])];
}
