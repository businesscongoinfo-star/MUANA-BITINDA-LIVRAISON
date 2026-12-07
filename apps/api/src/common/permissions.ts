import type { Role } from './enums.js';

/**
 * Rôles et permissions — miroir de `packages/shared/src/roles.ts`.
 * (L'API ne dépend pas du package partagé : elle reste autonome au déploiement.)
 */

export const ALL_PERMISSIONS = [
  'shipments.create',
  'shipments.status',
  'shipments.update',
  'customers.manage',
  'agencies.manage',
  'users.manage',
  'settings.manage',
] as const;

export type Permission = (typeof ALL_PERMISSIONS)[number];

export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  ADMIN: [...ALL_PERMISSIONS],
  // Le responsable pilote les colis, les clients et son équipe. La création ou
  // la modification d'une agence, comme les réglages publics du site (nom,
  // téléphone, adresse imprimés sur les reçus), restent des décisions
  // d'administrateur.
  MANAGER: [
    'shipments.create',
    'shipments.status',
    'shipments.update',
    'customers.manage',
    'users.manage',
  ],
  AGENT: ['shipments.create', 'shipments.status', 'customers.manage'],
  COURIER: ['shipments.status'],
};

/** Permissions effectives = rôle + permissions supplémentaires accordées. */
export function effectivePermissions(
  role: Role | undefined | null,
  extras: string[] = [],
): string[] {
  return [...new Set([...(role ? (ROLE_PERMISSIONS[role] ?? []) : []), ...extras])];
}
