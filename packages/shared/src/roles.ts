/**
 * Rôles et permissions — source unique partagée par l'API et l'interface.
 *
 * Le modèle d'origine comptait quatre rôles internes (ADMIN, MANAGER, AGENT,
 * COURIER). Une plateforme internationale en demande davantage : un
 * administrateur pays, un directeur d'agence, un responsable entrepôt, un
 * comptable, un livreur, un partenaire, un client… Ces rôles s'ajoutent **sans
 * remplacer** les quatre existants, qui gardent exactement le même sens et les
 * mêmes droits. Aucune fiche existante n'a donc besoin d'être migrée : un
 * `role: "MANAGER"` en base reste un responsable, comme avant.
 *
 * Deux notions distinctes, à ne pas confondre :
 *
 * - `Role` = métier (qui vous êtes dans l'entreprise ou chez le client) ;
 * - `Permission` = action autorisée (ce que le rôle permet de faire).
 *
 * Les permissions effectives = celles du rôle + celles accordées à la main sur
 * la fiche du membre (`permissions: []`), ce qui permet d'ouvrir un droit
 * ponctuel sans inventer un rôle.
 */

export type Role =
  // --- Gouvernance -------------------------------------------------------
  | "SUPER_ADMIN"
  | "ADMIN"
  | "COUNTRY_ADMIN"
  // --- Pilotage d'agence et de service -----------------------------------
  | "MANAGER"
  | "LOGISTICS_MANAGER"
  | "IMPORT_EXPORT_MANAGER"
  | "WAREHOUSE_MANAGER"
  | "DELIVERY_MANAGER"
  | "MOTO_MANAGER"
  | "FINANCE_MANAGER"
  | "SALES_MANAGER"
  // --- Opérations --------------------------------------------------------
  | "AGENT"
  | "TRACKING_AGENT"
  | "CUSTOMER_SERVICE"
  | "STOCK_KEEPER"
  | "DRIVER"
  | "COURIER"
  // --- Externes ----------------------------------------------------------
  | "PARTNER"
  | "CUSTOMER_COMPANY"
  | "CUSTOMER_INDIVIDUAL";

/** Ordre d'affichage (du plus large au plus restreint). */
export const ROLES: Role[] = [
  "SUPER_ADMIN",
  "ADMIN",
  "COUNTRY_ADMIN",
  "MANAGER",
  "LOGISTICS_MANAGER",
  "IMPORT_EXPORT_MANAGER",
  "WAREHOUSE_MANAGER",
  "DELIVERY_MANAGER",
  "MOTO_MANAGER",
  "FINANCE_MANAGER",
  "SALES_MANAGER",
  "AGENT",
  "TRACKING_AGENT",
  "CUSTOMER_SERVICE",
  "STOCK_KEEPER",
  "DRIVER",
  "COURIER",
  "PARTNER",
  "CUSTOMER_COMPANY",
  "CUSTOMER_INDIVIDUAL",
];

export const ROLE_LABELS: Record<Role, string> = {
  SUPER_ADMIN: "Super Administrateur",
  ADMIN: "Administrateur",
  COUNTRY_ADMIN: "Administrateur pays",
  MANAGER: "Responsable",
  LOGISTICS_MANAGER: "Responsable logistique",
  IMPORT_EXPORT_MANAGER: "Responsable import-export",
  WAREHOUSE_MANAGER: "Responsable entrepôt",
  DELIVERY_MANAGER: "Responsable des livraisons",
  MOTO_MANAGER: "Responsable livraison moto",
  FINANCE_MANAGER: "Responsable financier",
  SALES_MANAGER: "Responsable commercial",
  AGENT: "Agent d'agence",
  TRACKING_AGENT: "Agent de suivi des colis",
  CUSTOMER_SERVICE: "Service client",
  STOCK_KEEPER: "Gestionnaire de stock",
  DRIVER: "Chauffeur",
  COURIER: "Livreur",
  PARTNER: "Partenaire commercial",
  CUSTOMER_COMPANY: "Client entreprise",
  CUSTOMER_INDIVIDUAL: "Client particulier",
};

export const ROLE_DESCRIPTIONS: Record<Role, string> = {
  SUPER_ADMIN:
    "Contrôle total sur tous les pays, toutes les agences et tous les modules.",
  ADMIN: "Contrôle total de l'entreprise : équipe, rôles, pays, agences et réglages.",
  COUNTRY_ADMIN:
    "Administre un ou plusieurs pays : agences, équipe et opérations de ces pays.",
  MANAGER: "Pilote les expéditions et son équipe sur son périmètre.",
  LOGISTICS_MANAGER:
    "Supervise les opérations : départs, transits, livraisons et incidents.",
  IMPORT_EXPORT_MANAGER:
    "Gère les dossiers d'importation et d'exportation, fournisseurs et douane.",
  WAREHOUSE_MANAGER: "Gère les entrepôts, les entrées/sorties et les inventaires.",
  DELIVERY_MANAGER: "Affecte les livreurs et suit les livraisons du jour.",
  MOTO_MANAGER: "Dirige la livraison à moto de ses pays ou de ses villes : courses, motards, e-commerçants et caisse.",
  FINANCE_MANAGER: "Factures, encaissements, dépenses, devises et rapports.",
  SALES_MANAGER: "Clients, partenaires, tarifs négociés et devis.",
  AGENT: "Enregistre et fait avancer les colis de son agence.",
  TRACKING_AGENT: "Fait avancer le suivi des colis : scans, statuts, localisations.",
  CUSTOMER_SERVICE: "Répond aux clients et traite les réclamations.",
  STOCK_KEEPER: "Réceptionne, range et sort les marchandises du stock.",
  DRIVER: "Conduit les tournées et fait avancer les colis affectés.",
  COURIER: "Livre les colis qui lui sont affectés.",
  PARTNER: "Espace professionnel : commandes, collectes et livraisons de l'entreprise.",
  CUSTOMER_COMPANY: "Espace client entreprise : expéditions, factures et suivi.",
  CUSTOMER_INDIVIDUAL: "Espace client particulier : suivre ses colis et ses demandes.",
};

/** Catégorie du rôle, pour filtrer les écrans et les fiches. */
export const ROLE_KIND: Record<Role, "STAFF" | "PARTNER" | "CUSTOMER"> = {
  SUPER_ADMIN: "STAFF",
  ADMIN: "STAFF",
  COUNTRY_ADMIN: "STAFF",
  MANAGER: "STAFF",
  LOGISTICS_MANAGER: "STAFF",
  IMPORT_EXPORT_MANAGER: "STAFF",
  WAREHOUSE_MANAGER: "STAFF",
  DELIVERY_MANAGER: "STAFF",
  MOTO_MANAGER: "STAFF",
  FINANCE_MANAGER: "STAFF",
  SALES_MANAGER: "STAFF",
  AGENT: "STAFF",
  TRACKING_AGENT: "STAFF",
  CUSTOMER_SERVICE: "STAFF",
  STOCK_KEEPER: "STAFF",
  DRIVER: "STAFF",
  COURIER: "STAFF",
  PARTNER: "PARTNER",
  CUSTOMER_COMPANY: "CUSTOMER",
  CUSTOMER_INDIVIDUAL: "CUSTOMER",
};

export type Permission =
  // Colis et expéditions
  | "shipments.create"
  | "shipments.status"
  | "shipments.update"
  | "shipments.read"
  // Clients et partenaires
  | "customers.manage"
  | "partners.manage"
  // Réseau
  | "agencies.manage"
  | "network.manage"
  // Équipe
  | "users.manage"
  // Exploitation
  | "warehouse.manage"
  | "containers.manage"
  | "finance.manage"
  | "pricing.manage"
  | "documents.manage"
  | "support.manage"
  // Plateforme
  | "audit.read"
  | "settings.manage"
  // Livraison locale à moto
  | "moto.manage";

export const PERMISSION_LABELS: Record<Permission, string> = {
  "shipments.create": "Créer une expédition",
  "shipments.status": "Changer le statut d'un colis",
  "shipments.update": "Modifier une expédition",
  "shipments.read": "Consulter toutes les expéditions du périmètre",
  "customers.manage": "Gérer les clients",
  "partners.manage": "Gérer les partenaires commerciaux",
  "agencies.manage": "Gérer les agences",
  "network.manage": "Gérer le réseau (pays, bureaux, entrepôts)",
  "users.manage": "Gérer l'équipe et les rôles",
  "warehouse.manage": "Gérer les entrepôts et le stock",
  "containers.manage": "Gérer les conteneurs et le groupage",
  "finance.manage": "Gérer les finances et la facturation",
  "pricing.manage": "Gérer la tarification",
  "documents.manage": "Gérer les documents et les modèles",
  "support.manage": "Gérer le service client et les incidents",
  "audit.read": "Consulter l'historique des modifications",
  "settings.manage": "Modifier les réglages publics du site",
  "moto.manage": "Gérer la livraison locale à moto",
};

export const ALL_PERMISSIONS = Object.keys(PERMISSION_LABELS) as Permission[];

const OPS: Permission[] = [
  "shipments.read",
  "shipments.create",
  "shipments.status",
  "shipments.update",
];

/** Permissions héritées du rôle. */
export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  SUPER_ADMIN: [...ALL_PERMISSIONS],
  ADMIN: [...ALL_PERMISSIONS],
  COUNTRY_ADMIN: [
    ...ALL_PERMISSIONS.filter((permission) => permission !== "settings.manage"),
  ],
  MANAGER: [...OPS, "customers.manage", "users.manage", "audit.read", "moto.manage"],
  LOGISTICS_MANAGER: [...OPS, "containers.manage", "support.manage", "audit.read", "moto.manage"],
  IMPORT_EXPORT_MANAGER: [...OPS, "containers.manage", "pricing.manage", "documents.manage"],
  WAREHOUSE_MANAGER: [...OPS, "warehouse.manage", "documents.manage"],
  DELIVERY_MANAGER: [...OPS, "support.manage", "moto.manage"],
  MOTO_MANAGER: ["moto.manage"],
  FINANCE_MANAGER: ["finance.manage", "documents.manage", "audit.read"],
  SALES_MANAGER: ["customers.manage", "partners.manage", "pricing.manage", "documents.manage"],
  AGENT: ["shipments.create", "shipments.status", "customers.manage"],
  TRACKING_AGENT: ["shipments.status", "shipments.read"],
  CUSTOMER_SERVICE: ["shipments.read", "customers.manage", "support.manage"],
  STOCK_KEEPER: ["warehouse.manage", "shipments.read"],
  DRIVER: ["shipments.read", "shipments.status"],
  COURIER: ["shipments.status"],
  PARTNER: ["shipments.read", "shipments.create"],
  CUSTOMER_COMPANY: ["shipments.read"],
  CUSTOMER_INDIVIDUAL: [],
};

/** Permissions effectives = rôle + supplémentaires accordées. */
export function effectivePermissions(
  role: Role,
  extra: readonly string[] = [],
): Permission[] {
  const set = new Set<string>([...(ROLE_PERMISSIONS[role] ?? []), ...extra]);
  return ALL_PERMISSIONS.filter((permission) => set.has(permission));
}

export function hasPermission(
  role: Role,
  extra: readonly string[],
  permission: Permission,
): boolean {
  return effectivePermissions(role, extra).includes(permission);
}

/** Vrai pour les rôles qui appartiennent à l'entreprise (pas les clients). */
export function isStaffRole(role: Role | null | undefined): boolean {
  return Boolean(role) && ROLE_KIND[role as Role] === "STAFF";
}

/** Vrai pour les rôles de direction (accès transverse). */
export function isAdminRole(role: Role | null | undefined): boolean {
  return role === "SUPER_ADMIN" || role === "ADMIN";
}
