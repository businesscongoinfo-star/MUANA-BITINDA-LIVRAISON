/**
 * Conventions communes aux documents Firestore.
 *
 * Les dates sont stockées en `Timestamp` natif (tri, comparaison, requêtes) et
 * converties en `Date` à la lecture, pour que les services gardent exactement
 * la même forme de données qu'avec Prisma.
 */

export const COLLECTIONS = {
  /** Livraison locale à moto : courses, motards, e-commerçants, stock, caisse. */
  motoRides: 'moto_rides',
  motoRiders: 'moto_riders',
  motoMerchants: 'moto_merchants',
  motoProducts: 'moto_products',
  motoMovements: 'moto_movements',
  motoSettlements: 'moto_settlements',
  agencies: 'agencies',
  /** Référentiel des pays ouverts (réseau international). */
  countries: 'countries',
  /** Villes desservies, par pays. */
  cities: 'cities',
  /** Zones de livraison (rattachées à une ville et/ou une agence). */
  zones: 'zones',
  /** Demandes de livraison déposées par les clients depuis leur espace. */
  deliveryRequests: 'delivery_requests',
  /**
   * Étapes d'itinéraire d'un colis (une par bureau traversé).
   *
   * Une étape `ANNOUNCED` signifie « dossier transmis » ; `RECEIVED` signifie
   * « colis physiquement dans les murs ». La distinction est la garantie qu'un
   * bureau ne clôture pas un colis qu'il n'a jamais vu.
   */
  shipmentStops: 'shipment_stops',
  /** Journal des e-mails : statut, tentatives et messages en attente. */
  mails: 'mails',
  /** File d'envoi des notifications (idempotence, tentatives, statuts). */
  notificationQueue: 'notification_queue',
  /** Messages internes adressés à un bureau (« nouvelles expéditions »). */
  officeInbox: 'office_inbox',
  /** Conteneurs et groupages. */
  containers: 'containers',
  /** Incidents et réclamations. */
  incidents: 'incidents',
  /** Demandes de devis déposées depuis la vitrine (prospection commerciale). */
  quotes: 'quotes',
  /**
   * Boutique : articles publiés depuis l'administration.
   *
   * Séparée de `faq` et des expéditions : un article se publie, se dépublie
   * et porte un stock, alors qu'une expédition suit un colis.
   */
  shopProducts: 'shop_products',
  /**
   * Commandes passées dans la boutique.
   *
   * Elles contiennent des coordonnées client : aucune route publique ne les
   * renvoie en liste, seule la commande qu'on vient de déposer est relue.
   */
  shopOrders: 'shop_orders',
  shopPayouts: 'shop_payouts',
  /** Réglages de la boutique (un seul document, `shop`). */
  shopSettings: 'shop_settings',
  /** Équipe de la boutique : un document par membre rattaché. */
  shopStaff: 'shop_staff',
  /** Connexions aux plateformes (Meta, Shopify, Chariow, YouCan…). */
  shopChannels: 'shop_channels',
  /**
   * Grille tarifaire par corridor (pays de départ → pays d'arrivée).
   *
   * Le fret ne se déduit pas d'une formule : les prix se négocient par
   * liaison et changent avec le carburant et la saison. La grille remplace la
   * saisie manuelle du prix au guichet, source d'écarts entre agents.
   */
  shippingRates: 'shipping_rates',
  /**
   * Suppléments de prix par catégorie de marchandise (cosmétiques,
   * médicaments, vivres…). Un seul document : la règle est globale, elle
   * s'ajoute au tarif du corridor.
   */
  shippingCategoryFees: 'shipping_category_fees',
  /**
   * Devise publiée de chaque corridor, quand la direction choisit une devise
   * d'affichage par pays d'arrivée (un prix en FCFA pour le Congo, en dollars
   * pour Dubaï). Le tarif, lui, reste enregistré en centimes de sa devise.
   */
  shippingRateCurrencies: 'shipping_rate_currencies',
  /**
   * Derniers fichiers envoyés par le personnel (photos de colis, pièces
   * jointes).
   *
   * Pourquoi une trace : la photo est envoyée **avant** l'enregistrement du
   * dossier, sous un identifiant de brouillon, et le colis n'est pas encore
   * créé si l'agent quitte l'écran. Sans cette trace, une photo transmise
   * mais non rattachée serait introuvable — c'est exactement le « la photo
   * n'a pas été enregistrée » constaté au guichet. Chaque envoi garde ici son
   * adresse, son dossier et son auteur ; l'écran peut la rattacher ensuite.
   */
  uploads: 'uploads',
  /** Visiteurs inscrits à la newsletter depuis le site. */
  newsletterSubscribers: 'newsletter_subscribers',
  /**
   * Boutiques des fournisseurs (place de marché).
   *
   * Une boutique porte son propriétaire (`ownerUid`), son statut de validation
   * et son taux de commission. Elle est distincte de l'équipe : un fournisseur
   * n'est pas un membre du personnel.
   */
  shopVendors: 'shop_vendors',
  /**
   * Conversations **client ↔ boutique**.
   *
   * Un document par conversation, avec ses messages : une question posée sur
   * un article n'a de valeur que rattachée à son article et à son vendeur, et
   * elle se lit d'un seul coup (pas d'index composite à maintenir).
   */
  shopConversations: 'shop_conversations',
  /** Équipe **d'une boutique**, composée par son propriétaire. */
  shopVendorMembers: 'shop_vendor_members',
  /**
   * Invitations d'équipe d'une boutique : un code d'accès à usage unique,
   * remis par le propriétaire au futur membre. C'est ce code qui permet de
   * créer son compte sans passer par l'opérateur.
   */
  shopVendorInvites: 'shop_vendor_invites',
  /**
   * Questions fréquentes publiées sur le site.
   *
   * Administrables : le contenu vit en base, pas dans le code, pour qu'une
   * nouvelle question n'impose pas un redéploiement.
   */
  faq: 'faq',
  /**
   * Messages WhatsApp : une ligne par message, automatique ou manuel.
   *
   * Distincte de `notification_queue` parce que la vie d'un message WhatsApp
   * ne s'arrête pas à l'acceptation par Meta : il faut suivre `delivered` et
   * `read` rapportés par le webhook, et conserver la trace du bouton manuel
   * (auteur, agence, texte relu par l'agent).
   */
  whatsappMessages: 'whatsapp_messages',
  /**
   * Conversations de support et réclamations.
   *
   * Un document par fil, avec ses messages : un fil se lit et s'écrit en une
   * seule opération, et une réponse ne peut pas atterrir dans un autre fil.
   */
  supportThreads: 'support_threads',
  /**
   * Tickets déposés depuis le site public, **sans compte client**.
   *
   * Collection séparée volontairement : un ticket public porte un nom, un
   * e-mail et un téléphone saisis librement, pas un `uid` vérifié. Le ranger
   * avec `support_threads` l'aurait fait apparaître dans la liste des
   * conversations d'un client authentifié au premier filtre approximatif.
   */
  supportPublicThreads: 'support_public_threads',
  /**
   * Conversations internes du personnel (messages entre collègues).
   *
   * Distincte de `support_threads` : le support est visible du client, la
   * messagerie d'équipe ne l'est jamais. Les mélanger aurait fait fuiter une
   * note de service dans l'espace client au premier filtre oublié.
   */
  internalThreads: 'internal_threads',
  users: 'users',
  /** Secrets de double authentification : hors de `users`, lisible par son titulaire. */
  twoFactor: 'two_factor',
  customers: 'customers',
  shipments: 'shipments',
  /** Nom et signature de qui a reçu le colis : hors de la fiche, relue en public. */
  deliveryProofs: 'delivery_proofs',
  /**
   * Écritures de caisse saisies manuellement par la finance (encaissements
   * hors ligne, frais payés) — indépendantes d'un colis.
   */
  financeEntries: 'finance_entries',
  /** Téléphones qui reçoivent les alertes : adresse d'envoi, compte, colis suivis. */
  pushSubscriptions: 'push_subscriptions',
  trackingCounters: 'tracking_counters',
  notifications: 'notifications',
  meta: 'meta',
  audit: 'audit',
} as const;

/** Document `meta/seed` : trace l'amorçage des données de démonstration. */
export const SEED_DOC = 'seed';

type TimestampLike = { toDate(): Date };

function isTimestamp(value: unknown): value is TimestampLike {
  return (
    !!value &&
    typeof value === 'object' &&
    typeof (value as TimestampLike).toDate === 'function'
  );
}

/** Convertit récursivement les Timestamp en Date (les autres valeurs passent). */
export function toPlain<T = unknown>(value: unknown): T {
  if (isTimestamp(value)) return value.toDate() as T;
  if (Array.isArray(value)) return value.map((item) => toPlain(item)) as T;
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, item]) => [
        key,
        toPlain(item),
      ]),
    ) as T;
  }
  return value as T;
}

/** Normalise une chaîne pour une recherche insensible à la casse. */
export function searchKey(value: string | null | undefined): string {
  return (value ?? '').toLowerCase();
}

/** Compare deux valeurs `Date | null` pour un tri décroissant. */
export function byDateDesc(
  a: { createdAt?: Date | string | null },
  b: { createdAt?: Date | string | null },
): number {
  return new Date(b.createdAt ?? 0).getTime() - new Date(a.createdAt ?? 0).getTime();
}
