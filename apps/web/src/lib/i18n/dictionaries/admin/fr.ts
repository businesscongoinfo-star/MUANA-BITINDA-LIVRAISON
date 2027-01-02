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
      moto: "Livraison à moto",
      clients: "Clients et demandes",
      communication: "Communication",
      network: "Réseau et équipe",
      site: "Site public",
      administration: "Administration",
    },
    links: {
      motoBoard: "Centre moto",
      motoLive: "Carte en direct",
      motoRides: "Courses",
      motoClosing: "Closing",
      motoRiders: "Motards",
      motoMerchants: "E-commerçants",
      motoAreas: "Pays et responsables",
      motoCash: "Caisse",
      motoRates: "Tarifs et commissions",
      platform: "Identité et modules",
      gateways: "Passerelles",
      dashboard: "Tableau de bord",
      shipments: "Expéditions",
      scan: "Scanner un colis",
      incoming: "Entrantes",
      containers: "Conteneurs",
      incidents: "Incidents",
      messages: "Messages",
      notifications: "Envois",
      whatsapp: "WhatsApp",
      emails: "E-mails",
      deliveryRequests: "Demandes",
      support: "Support",
      quotes: "Devis",
      shop: "Boutique",
      vendors: "Boutiques fournisseurs",
      faq: "FAQ du site",
      customers: "Clients",
      subscription: "Abonnement",
      partners: "Partenaires",
      newsletter: "Newsletter",
      history: "Historique",
      team: "Équipe",
      agencies: "Agences",
      network: "Réseau",
      rates: "Tarifs d’expédition",
      settings: "Réglages",
      contents: "Contenus du site",
      finance: "Gestion financière",
      payouts: "Décaissements",
      countryPayments: "Paiements par pays",
    },
    newShipment: "+ Nouvelle expédition",
    shortcuts: "Raccourcis",
    clientSpace: "Espace client ↗",
    publicTracking: "Suivi public ↗",
    signedIn: "Connecté",
    accountSettings: "Réglages du compte",
    courierHome: "Mes livraisons",
    deniedScreens: {
      other: "Cet écran",
      moto: "Livraison à moto",
      whatsapp: "WhatsApp",
      settings: "Réglages",
      contents: "Contenus du site",
      finance: "Gestion financière",
      agencies: "Agences",
      team: "Équipe",
      subscription: "Abonnement",
      partners: "Partenaires",
      newsletter: "Newsletter",
      history: "Historique",
      emails: "E-mails",
      deliveryRequests: "Demandes de livraison",
      customers: "Clients",
    },
    access: {
      checkingTitle: "Vérification de vos droits…",
      checkingText:
        "Le serveur n’a pas pu confirmer votre rôle. Nouvelle tentative automatique en cours ; si le message persiste, reconnectez-vous.",
      retry: "Réessayer",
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
    MOTO_MANAGER: "Resp. livraison moto",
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
  /** Tableau de bord : quatre lectures (un angle par métier). */
  dashboard: {
    views: {
      ADMIN: {
        title: "Tableau de bord",
        subtitle: "Vue d’ensemble des opérations et accès rapides.",
        hints: ["au total", "à traiter", "terminées", "hors annulées"],
      },
      MANAGER: {
        title: "Tableau de bord",
        subtitle: "Pilotage des expéditions et de l’équipe sur vos pays assignés.",
        hints: ["sur vos pays", "à traiter", "terminées", "sur vos pays"],
      },
      AGENT: {
        title: "Mon agence",
        subtitle: "Les colis de votre agence et ceux que vous avez enregistrés.",
        hints: ["dans votre périmètre", "à faire avancer", "livrés", "recettes suivies"],
      },
      COURIER: {
        title: "Mes livraisons",
        subtitle: "Les colis qui vous sont affectés, à livrer et à clôturer.",
        hints: ["affectés", "en cours", "livrés", "valeur suivie"],
      },
    },
    cards: {
      shipments: "Expéditions",
      active: "En cours",
      delivered: "Livrées",
      revenue: "Recettes",
    },
    byStatus: "Répartition par statut",
    customers: "Clients",
    manageCustomers: "Gérer les clients →",
    team: "Équipe",
    rolesAndCountries: "Rôles et pays →",
    agencies: "Agences",
    viewNetwork: "Voir le réseau →",
    byCountry: "Destinations par pays",
    filterShipments: "Filtrer les expéditions →",
    latestShipments: "Dernières expéditions",
    seeAll: "Tout voir →",
    columns: {
      number: "Numéro",
      recipient: "Destinataire",
      status: "Statut",
      price: "Prix",
      created: "Créée",
    },
    apiError: "L’API a répondu {status} : {message}",
    apiUnreachable: "Impossible de joindre l’API.",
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
    MOTO_MANAGER:
      "Dirige la livraison à moto de ses pays ou de ses villes : courses, motards, e-commerçants et caisse.",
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
      retry: string;
      reconnect: string;
      backToSite: string;
      deniedTitle: string;
      deniedText: string;
      backToDashboard: string;
      myShipments: string;
    };
  };
  dashboard: {
    views: Record<
      "ADMIN" | "MANAGER" | "AGENT" | "COURIER",
      { title: string; subtitle: string; hints: [string, string, string, string] }
    >;
    cards: {
      shipments: string;
      active: string;
      delivered: string;
      revenue: string;
    };
    byStatus: string;
    customers: string;
    manageCustomers: string;
    team: string;
    rolesAndCountries: string;
    agencies: string;
    viewNetwork: string;
    byCountry: string;
    filterShipments: string;
    latestShipments: string;
    seeAll: string;
    columns: {
      number: string;
      recipient: string;
      status: string;
      price: string;
      created: string;
    };
    apiError: string;
    apiUnreachable: string;
  };
  roles: Record<keyof typeof adminFr.roles, string>;
  roleDescriptions: Record<keyof typeof adminFr.roles, string>;

};
