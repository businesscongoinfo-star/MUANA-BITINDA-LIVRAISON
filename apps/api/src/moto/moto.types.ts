/**
 * Livraison locale à moto.
 *
 * Trois familles de documents : la **course** (`moto_rides`), les personnes qui
 * la font vivre (`moto_riders`, `moto_merchants`) et l'argent ou la marchandise
 * qu'elle déplace (`moto_settlements`, `moto_products`, `moto_movements`).
 *
 * Les montants sont en unités de la devise (2 500 FCFA = 2500), comme le prix
 * des colis.
 */

export const RIDE_STATUSES = [
  'TO_CONFIRM',
  'NEW',
  'ACCEPTED',
  'ASSIGNED',
  'PICKED_UP',
  'DELIVERED',
  'FAILED',
  'CANCELLED',
] as const;
export type RideStatus = (typeof RIDE_STATUSES)[number];
export const CLOSED_STATUSES: RideStatus[] = ['DELIVERED', 'FAILED', 'CANCELLED'];

export const SIZES = ['SMALL', 'MEDIUM', 'LARGE'] as const;
export type Size = (typeof SIZES)[number];
export const PAYERS = ['SENDER', 'RECIPIENT', 'MERCHANT'] as const;
export type Payer = (typeof PAYERS)[number];
/** Résultat d'un appel de confirmation (closing). */
export const CALL_OUTCOMES = ['CONFIRMED', 'NO_ANSWER', 'POSTPONED', 'REFUSED'] as const;
export type CallOutcome = (typeof CALL_OUTCOMES)[number];
export const MOVEMENT_TYPES = ['IN', 'OUT', 'ADJUST', 'DELIVERY', 'RETURN'] as const;
export type MovementType = (typeof MOVEMENT_TYPES)[number];

export type Point = { lat: number; lng: number };
/** `[lat, lng]`, comme l'attend la carte. */
export type Path = [number, number][];

/** Palier de la grille : jusqu'à `upToKm` kilomètres, ce prix. */
export type Tier = { upToKm: number; price: number };

/** Ville desservie, avec sa propre grille et sa devise. */
export type Zone = {
  id: string;
  name: string;
  /** Code ISO du pays ; absent des grilles antérieures aux pays. */
  country?: string | null;
  currency: string;
  active: boolean;
  /** Dépôt ou agence : centre de la zone et départ des colis en stock. */
  depot: Point & { address: string };
  /** Distance maximale entre le dépôt et une adresse desservie. */
  radiusKm: number;
  tiers: Tier[];
  /** Au-delà du dernier palier, prix de chaque kilomètre entamé. */
  extraPerKm: number;
  sizeFees: { MEDIUM: number; LARGE: number };
  expressFee: number;
  /** Majoration de nuit en %, entre `nightFrom` et `nightTo` (heures locales). */
  nightPercent: number;
  nightFrom: number;
  nightTo: number;
  /** Le prix est arrondi au multiple supérieur. */
  roundTo: number;
};

/** Pays où le service existe, avec le numéro à appeler tant qu'on n'y commande pas en ligne. */
export type ServiceCountry = { code: string; phone: string | null; whatsapp: string | null };

export type MotoSettings = {
  /** Part du motard, en % du prix de la course. Le reste revient au service. */
  riderPercent: number;
  zones: Zone[];
  countries: ServiceCountry[];
  notifyEmails: string[];
  notifyPhones: string[];
  /** Le motard saisit le code du client pour clore la livraison. */
  requireCode: boolean;
  smsCustomers: boolean;
  /** Retrait Mobile Money envoyé sans attendre la direction, jusqu'à ce montant par jour. */
  instantPayouts: boolean;
  instantLimit: number;
};

export type Stop = {
  address: string;
  /** Repère : étage, couleur du portail… */
  details: string | null;
  lat: number | null;
  lng: number | null;
  contactName: string;
  contactPhone: string;
};

export type PriceLine = { kind: 'DISTANCE' | 'SIZE' | 'EXPRESS' | 'NIGHT' | 'ROUNDING' | 'FLAT'; amount: number };

export type RideItem = { productId: string; name: string; quantity: number };

export type Ride = {
  id: string;
  reference: string;
  /** Secret du lien de suivi envoyé au client. */
  key: string;
  /** Code que le client donne au motard à la remise. */
  code: string;
  source: 'PUBLIC' | 'TEAM' | 'MERCHANT';
  status: RideStatus;
  locale: string;
  zoneId: string;
  zoneName: string;
  currency: string;
  customer: { name: string; phone: string; email: string | null };
  uid: string | null;
  pickup: Stop;
  dropoff: Stop;
  /** Destination à demander : aucun motard ne part avant. */
  addressMissing?: boolean;
  description: string;
  size: Size;
  express: boolean;
  note: string | null;
  wantedAt: Date | null;
  distanceKm: number | null;
  durationMin: number | null;
  /** `ROAD` : trajet routier ; `ESTIMATE` : ligne droite majorée ; `MANUAL`. */
  distanceSource: 'ROAD' | 'ESTIMATE' | 'MANUAL' | null;
  path: Path;
  /** `null` : l'équipe doit encore le fixer (adresse imprécise). */
  price: number | null;
  breakdown: PriceLine[];
  payer: Payer;
  /** Prix de la marchandise à encaisser pour l'e-commerçant. */
  goodsAmount: number;
  closingFee: number;
  merchantId: string | null;
  merchantName: string | null;
  items: RideItem[];
  stockOut: boolean;
  riderId: string | null;
  riderName: string | null;
  riderPhone: string | null;
  riderPercent: number;
  /** Renseignés à la livraison. */
  riderEarning: number;
  serviceEarning: number;
  cashCollected: number;
  goodsCollected: number;
  receivedBy: string | null;
  reason: string | null;
  trail: Path;
  calls: { at: Date; by: string; outcome: CallOutcome; note: string | null }[];
  timeline: { status: RideStatus; at: Date; by: string | null }[];
  createdAt: Date;
  updatedAt: Date;
  closedAt: Date | null;
  // --- Champs de recherche : une requête, un seul champ, aucun index composé.
  /** Jour compté dans les rapports : création, puis clôture de la course. */
  day: string;
  open: boolean;
  riderDay: string | null;
  merchantDay: string | null;
  /** Motard, tant que la course est entre ses mains. */
  riderOpen: string | null;
  /** Motard ou marchand à qui la course reste à régler. */
  riderDue: string | null;
  merchantDue: string | null;
  riderSettlementId: string | null;
  merchantSettlementId: string | null;
};

export type Rider = {
  id: string;
  uid: string | null;
  name: string;
  phone: string;
  email: string;
  plate: string | null;
  zoneId: string | null;
  /** Commission propre ; `null` : celle des réglages. */
  percent: number | null;
  active: boolean;
  /** Le motard se déclare disponible depuis son espace. */
  available: boolean;
  position: (Point & { at: Date }) | null;
  createdAt: Date;
  updatedAt: Date;
};

export type Merchant = {
  id: string;
  uid: string | null;
  name: string;
  contactName: string;
  phone: string;
  email: string;
  country: string | null;
  city: string | null;
  zoneId: string | null;
  /** Prix fixe par livraison ; `null` : la grille au kilomètre. */
  flatFee: number | null;
  /** Qui paie la course : l'e-commerçant (retenue) ou son client. */
  feePayer: Exclude<Payer, 'SENDER'>;
  /** Service de confirmation par téléphone avant chaque livraison. */
  closing: boolean;
  closingFee: number;
  note: string | null;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
};

export type Product = {
  id: string;
  merchantId: string;
  name: string;
  sku: string | null;
  price: number;
  quantity: number;
  alertAt: number;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
};

export type Movement = {
  id: string;
  merchantId: string;
  productId: string;
  productName: string;
  type: MovementType;
  quantity: number;
  balance: number;
  rideReference: string | null;
  note: string | null;
  by: string | null;
  day: string;
  merchantDay: string;
  createdAt: Date;
};

/** Clôture de caisse d'un motard, ou versement à un e-commerçant. */
export type Settlement = {
  id: string;
  number: string;
  kind: 'RIDER' | 'MERCHANT';
  partyId: string;
  partyName: string;
  currency: string;
  rides: { id: string; reference: string; day: string; price: number; cash: number; goods: number; earning: number; closingFee: number; payer: Payer }[];
  cash: number;
  goods: number;
  fees: number;
  earnings: number;
  closingFees: number;
  adjustment: number;
  adjustmentLabel: string | null;
  /** Motard : à remettre à la caisse. Marchand : à lui verser. */
  expected: number;
  paid: number;
  gap: number;
  method: string | null;
  reference: string | null;
  note: string | null;
  by: string | null;
  day: string;
  partyDay: string;
  /** Viré sur le portefeuille de la personne ; 0 : réglé de la main à la main. */
  walletCredit: number;
  /** Personne créditée, pour relire son solde d'une seule requête. */
  walletParty: string | null;
  cancelledAt: Date | null;
  cancelledBy: string | null;
  createdAt: Date;
};
