/**
 * Qui peut quoi, et sur quelles données.
 *
 * Source unique pour l'interface (masquer une action) **et** pour la
 * vérification : c'est la même règle qui est documentée ici, appliquée par la
 * route Next.js et contrôlée côté API. Le filtrage des données, lui, reste
 * toujours fait par l'API (`scopeShipments`).
 */

export type Role = "ADMIN" | "MANAGER" | "AGENT" | "COURIER";

export type Capability =
  /** Voir le tableau de bord et les expéditions. */
  | "shipments.read"
  /** Enregistrer un colis au guichet. */
  | "shipments.create"
  /** Modifier une expédition déjà enregistrée. */
  | "shipments.update"
  /** Faire avancer le statut (y compris le livreur). */
  | "shipments.status"
  /** Créer / modifier / supprimer une fiche client. */
  | "customers.manage"
  /** Créer / modifier une agence. */
  | "agencies.manage"
  /** Gérer l'équipe, les rôles et les permissions. */
  | "team.manage"
  /** Consulter l'historique des modifications. */
  | "audit.read"
  /** Envoyer la newsletter. */
  | "newsletter.send"
  /** Modifier les réglages publics du site. */
  | "settings.manage";

export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: "Administrateur",
  MANAGER: "Responsable",
  AGENT: "Agent d’agence",
  COURIER: "Livreur",
};

/**
 * Capacités par rôle.
 *
 * Deux règles ont été tranchées ici, volontairement :
 *
 * - **Les agences se lisent avec une session, pas seulement en gestion.** Le
 *   formulaire d'enregistrement d'un colis et le tableau de bord affichent
 *   l'agence de départ et d'arrivée : un agent qui ne peut pas lister les
 *   agences ne peut pas travailler. La *création/modification* d'agence reste
 *   réservée à la gestion.
 * - **La fiche d'un membre de l'équipe est lisible par tous** (annuaire interne
 *   pour affecter un livreur), mais seule la gestion modifie un rôle, un pays
 *   ou un statut.
 */
export const ROLE_CAPABILITIES: Record<Role, Capability[]> = {
  ADMIN: [
    "shipments.read",
    "shipments.create",
    "shipments.update",
    "shipments.status",
    "customers.manage",
    "agencies.manage",
    "team.manage",
    "audit.read",
    "newsletter.send",
    "settings.manage",
  ],
  MANAGER: [
    "shipments.read",
    "shipments.create",
    "shipments.update",
    "shipments.status",
    "customers.manage",
    "agencies.manage",
    "team.manage",
    "audit.read",
    "newsletter.send",
  ],
  AGENT: [
    "shipments.read",
    "shipments.create",
    "shipments.status",
    "customers.manage",
  ],
  COURIER: ["shipments.read", "shipments.status"],
};

export function capabilitiesOf(role: Role): Capability[] {
  return ROLE_CAPABILITIES[role] ?? [];
}

export function can(role: Role | null | undefined, capability: Capability): boolean {
  if (!role) return false;
  return capabilitiesOf(role).includes(capability);
}

/** Intitulé de l'écran d'administration correspondant. */
export const ADMIN_SCREENS: { href: string; label: string; capability?: Capability }[] = [
  { href: "/admin", label: "Tableau de bord" },
  { href: "/admin/shipments", label: "Expéditions", capability: "shipments.read" },
  { href: "/admin/shipments/new", label: "Nouveau colis", capability: "shipments.create" },
  { href: "/admin/customers", label: "Clients", capability: "customers.manage" },
  { href: "/admin/agencies", label: "Agences", capability: "agencies.manage" },
  { href: "/admin/team", label: "Équipe", capability: "team.manage" },
  { href: "/admin/newsletter", label: "Newsletter", capability: "newsletter.send" },
  { href: "/admin/history", label: "Historique", capability: "audit.read" },
  { href: "/admin/settings", label: "Réglages", capability: "settings.manage" },
];
