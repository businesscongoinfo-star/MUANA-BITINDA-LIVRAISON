/**
 * Textes de l'espace d'administration — français.
 *
 * L'administration est un espace de travail, pas une vitrine : ses libellés
 * étaient tous écrits en français dans le JSX. Ils vivent ici, organisés par
 * écran, et `en.ts` / `pt.ts` doivent les suivre exactement (le type
 * `Dictionary` est déduit du français : une clé manquante casse la compilation).
 */
export const adminFr = {
  nav: {
    sections: {
      dashboard: "Pilotage",
      operations: "Opérations",
      clients: "Clients et demandes",
      communication: "Communication",
      network: "Réseau et équipe",
      site: "Site public",
      administration: "Administration",
    },
    links: {
      dashboard: "Tableau de bord",
      shipments: "Expéditions",
      incoming: "Entrantes",
      containers: "Conteneurs",
      incidents: "Incidents",
      messages: "Messages",
      notifications: "Envois",
      whatsapp: "WhatsApp",
      deliveryRequests: "Demandes",
      support: "Support",
      quotes: "Devis",
      faq: "FAQ du site",
      customers: "Clients",
      newsletter: "Newsletter",
      history: "Historique",
      team: "Équipe",
      agencies: "Agences",
      network: "Réseau",
      settings: "Réglages",
    },
    newShipment: "+ Nouvelle expédition",
    shortcuts: "Raccourcis",
    clientSpace: "Espace client ↗",
    publicTracking: "Suivi public ↗",
    signedIn: "Connecté",
    accountSettings: "Réglages du compte",
    courierHome: "Mes livraisons",
    deniedScreens: {
      whatsapp: "WhatsApp",
      settings: "Réglages",
      agencies: "Agences",
      team: "Équipe",
      newsletter: "Newsletter",
      history: "Historique",
      deliveryRequests: "Demandes de livraison",
      customers: "Clients",
    },
    access: {
      checkingTitle: "Vérification de vos droits…",
      checkingText:
        "Le serveur n’a pas pu confirmer votre rôle. Rechargez la page ; si le message persiste, reconnectez-vous.",
      reconnect: "Se reconnecter",
      backToSite: "Retour au site",
      deniedTitle: "Écran réservé",
      deniedText:
        "Votre compte n’a pas accès à « {screen} ». Demandez à un administrateur de vous accorder la permission correspondante si votre poste l’exige.",
      myShipments: "Mes expéditions",
      backToDashboard: "Retour au tableau de bord",
    },
  },

  /** Libellés lisibles des 19 rôles métier. */
  roles: {
    SUPER_ADMIN: "Super Administrateur",
    ADMIN: "Administrateur",
    COUNTRY_ADMIN: "Administrateur pays",
    MANAGER: "Responsable",
    LOGISTICS_MANAGER: "Resp. logistique",
    IMPORT_EXPORT_MANAGER: "Resp. import-export",
    WAREHOUSE_MANAGER: "Resp. entrepôt",
    DELIVERY_MANAGER: "Resp. livraisons",
    FINANCE_MANAGER: "Resp. financier",
    SALES_MANAGER: "Resp. commercial",
    AGENT: "Agent",
    TRACKING_AGENT: "Agent de suivi",
    CUSTOMER_SERVICE: "Service client",
    STOCK_KEEPER: "Gestion de stock",
    DRIVER: "Chauffeur",
    COURIER: "Livreur",
    PARTNER: "Partenaire",
    CUSTOMER_COMPANY: "Client entreprise",
    CUSTOMER_INDIVIDUAL: "Client particulier",
  },
  /** Description de chaque rôle, pour le sélecteur d'équipe. */
  roleDescriptions: {
    SUPER_ADMIN:
      "Contrôle total sur tous les pays, toutes les agences et tous les modules.",
    ADMIN:
      "Contrôle total de l'entreprise : équipe, rôles, pays, agences et réglages.",
    COUNTRY_ADMIN:
      "Administre un ou plusieurs pays : agences, équipe et opérations de ces pays.",
    MANAGER:
      "Pilote les expéditions et son équipe sur son périmètre.",
    LOGISTICS_MANAGER:
      "Supervise les opérations : départs, transits, livraisons et incidents.",
    IMPORT_EXPORT_MANAGER:
      "Gère les dossiers d'importation et d'exportation, fournisseurs et douane.",
    WAREHOUSE_MANAGER:
      "Gère les entrepôts, les entrées/sorties et les inventaires.",
    DELIVERY_MANAGER:
      "Affecte les livreurs et suit les livraisons du jour.",
    FINANCE_MANAGER:
      "Factures, encaissements, dépenses, devises et rapports.",
    SALES_MANAGER:
      "Clients, partenaires, tarifs négociés et devis.",
    AGENT:
      "Enregistre et fait avancer les colis de son agence.",
    TRACKING_AGENT:
      "Fait avancer le suivi des colis : scans, statuts, localisations.",
    CUSTOMER_SERVICE:
      "Répond aux clients et traite les réclamations.",
    STOCK_KEEPER:
      "Réceptionne, range et sort les marchandises du stock.",
    DRIVER:
      "Conduit les tournées et fait avancer les colis affectés.",
    COURIER:
      "Livre les colis qui lui sont affectés.",
    PARTNER:
      "Espace professionnel : commandes, collectes et livraisons de l'entreprise.",
    CUSTOMER_COMPANY:
      "Espace client entreprise : expéditions, factures et suivi.",
    CUSTOMER_INDIVIDUAL:
      "Espace client particulier : suivre ses colis et ses demandes.",
  }
};

/**
 * Forme du dictionnaire d'administration, déduite du français.
 *
 * L'anglais et le portugais sont typés par ce contrat : aucune clé ne peut
 * manquer, aucune ne peut être inventée.
 */
export type AdminDictionary = {
  nav: {
    sections: Record<keyof typeof adminFr.nav.sections, string>;
    links: Record<keyof typeof adminFr.nav.links, string>;
    newShipment: string;
    shortcuts: string;
    clientSpace: string;
    publicTracking: string;
    signedIn: string;
    accountSettings: string;
    courierHome: string;
    deniedScreens: Record<keyof typeof adminFr.nav.deniedScreens, string>;
    access: {
      checkingTitle: string;
      checkingText: string;
      reconnect: string;
      backToSite: string;
      deniedTitle: string;
      deniedText: string;
      backToDashboard: string;
      myShipments: string;
    };
  };
  roles: Record<keyof typeof adminFr.roles, string>;
  roleDescriptions: Record<keyof typeof adminFr.roles, string>;

};
