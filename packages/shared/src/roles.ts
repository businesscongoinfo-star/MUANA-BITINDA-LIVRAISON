/**
 * Rôles internes et permissions.
 *
 * L'administrateur reste maître : il peut accorder des permissions
 * supplémentaires à un membre (en plus de celles de son rôle) et délimiter les
 * pays sur lesquels il travaille.
 */

export type Role = "ADMIN" | "MANAGER" | "AGENT" | "COURIER";

export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: "Administrateur",
  MANAGER: "Responsable",
  AGENT: "Agent d'agence",
  COURIER: "Livreur",
};

export const ROLE_DESCRIPTIONS: Record<Role, string> = {
  ADMIN: "Contrôle total : équipe, rôles, pays, agences et expéditions.",
  MANAGER: "Pilote les expéditions et son équipe sur les pays assignés.",
  AGENT: "Enregistre et fait avancer les colis de son agence.",
  COURIER: "Livre les colis qui lui sont affectés.",
};

export type Permission =
  | "shipments.create"
  | "shipments.status"
  | "shipments.update"
  | "customers.manage"
  | "agencies.manage"
  | "users.manage";

export const PERMISSION_LABELS: Record<Permission, string> = {
  "shipments.create": "Créer une expédition",
  "shipments.status": "Changer le statut d'un colis",
  "shipments.update": "Modifier une expédition",
  "customers.manage": "Gérer les clients",
  "agencies.manage": "Gérer les agences",
  "users.manage": "Gérer l'équipe et les rôles",
};

export const ALL_PERMISSIONS = Object.keys(PERMISSION_LABELS) as Permission[];

/** Permissions héritées du rôle. */
export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  ADMIN: [...ALL_PERMISSIONS],
  MANAGER: [
    "shipments.create",
    "shipments.status",
    "shipments.update",
    "customers.manage",
    "users.manage",
  ],
  AGENT: ["shipments.create", "shipments.status", "customers.manage"],
  COURIER: ["shipments.status"],
};

/** Permissions effectives = rôle + supplémentaires accordées. */
export function effectivePermissions(
  role: Role,
  extra: readonly string[] = [],
): Permission[] {
  const set = new Set<string>([...ROLE_PERMISSIONS[role], ...extra]);
  return ALL_PERMISSIONS.filter((permission) => set.has(permission));
}

export function hasPermission(
  role: Role,
  extra: readonly string[],
  permission: Permission,
): boolean {
  return effectivePermissions(role, extra).includes(permission);
}
