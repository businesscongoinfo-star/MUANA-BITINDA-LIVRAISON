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
] as const;

export type Permission = (typeof ALL_PERMISSIONS)[number];

export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  ADMIN: [...ALL_PERMISSIONS],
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
export function effectivePermissions(role: Role, extras: string[] = []): string[] {
  return [...new Set([...(ROLE_PERMISSIONS[role] ?? []), ...extras])];
}
