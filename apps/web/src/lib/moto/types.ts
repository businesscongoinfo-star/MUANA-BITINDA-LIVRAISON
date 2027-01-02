import type { VendorWallet } from "@/lib/api";

/** Livraison locale à moto : ce que renvoie l'API (`/api/moto`). */

export type RideStatus =
  | "TO_CONFIRM" | "NEW" | "ACCEPTED" | "ASSIGNED" | "PICKED_UP" | "DELIVERED" | "FAILED" | "CANCELLED";
export type Size = "SMALL" | "MEDIUM" | "LARGE";
export type Payer = "SENDER" | "RECIPIENT" | "MERCHANT";
export type CallOutcome = "CONFIRMED" | "NO_ANSWER" | "POSTPONED" | "REFUSED";
export type MovementType = "IN" | "OUT" | "ADJUST" | "DELIVERY" | "RETURN";
export type Point = { lat: number; lng: number };
export type Path = [number, number][];
export type Tier = { upToKm: number; price: number };
export type PriceLine = { kind: "DISTANCE" | "SIZE" | "EXPRESS" | "NIGHT" | "ROUNDING" | "FLAT"; amount: number };

/** Ville ouverte aux commandes en ligne. */
export type OpenZone = {
  id: string;
  name: string;
  country?: string | null;
  currency: string;
  center: Point;
  radiusKm: number;
  tiers: Tier[];
  extraPerKm: number;
  sizeFees: { MEDIUM: number; LARGE: number };
  expressFee: number;
  nightPercent: number;
  nightFrom: number;
  nightTo: number;
};

export type Zone = Omit<OpenZone, "center"> & { active: boolean; depot: Point & { address: string }; roundTo: number };

/** Pays du service ; sans numéro, celui du site. */
export type ServiceCountry = { code: string; phone: string | null; whatsapp: string | null };
/** Ce que le site public dit d'un pays : les villes où l'on commande en ligne. */
export type Coverage = ServiceCountry & { cities: { id: string; name: string; currency: string; from: number }[] };

export type Areas = { countries: string[]; zoneIds: string[] };
export type Manager = { id: string; name: string; email: string; phone: string | null; role: string; areas: Areas };
export type Candidate = { id: string; name: string; email: string; role: string; active: boolean };
/** Un pays vu par l'équipe ; `code` vide : villes enregistrées sans pays. */
export type NetworkCountry = ServiceCountry & {
  zones: { id: string; name: string; currency: string; active: boolean; riders: number; merchants: number; open: number; delivered: number }[];
  managers: Manager[];
};

export type MotoSettings = {
  riderPercent: number;
  zones: Zone[];
  countries: ServiceCountry[];
  notifyEmails: string[];
  notifyPhones: string[];
  requireCode: boolean;
  smsCustomers: boolean;
  instantPayouts: boolean;
  instantLimit: number;
};

export type Place = Point & { label: string; detail: string | null };

/** Prix d'une saisie en cours ; `null` tant que la distance manque. */
export type Draft = {
  zoneId: string;
  zoneName: string;
  currency: string;
  distanceKm: number | null;
  durationMin: number | null;
  distanceSource: "ROAD" | "ESTIMATE" | "MANUAL" | null;
  path: Path;
  price: number | null;
  breakdown: PriceLine[];
  closingFee?: number;
};
export type Quote = Draft & { distanceKm: number; durationMin: number; price: number };

export type Stop = {
  address: string;
  details: string | null;
  lat: number | null;
  lng: number | null;
  contactName: string;
  contactPhone: string;
};
export type Step = { status: RideStatus; at: string };
export type Live = Point & { at: string; km: number | null; minutes: number | null; path: Path; late: boolean };

/** Ce que tous les espaces connaissent d'une course. */
export type RideCore = {
  id: string;
  reference: string;
  status: RideStatus;
  source: "PUBLIC" | "TEAM" | "MERCHANT";
  zoneName: string;
  currency: string;
  pickup: Stop;
  dropoff: Stop;
  /** L'e-commerçant n'avait pas l'adresse : l'équipe doit la mettre. */
  addressMissing: boolean;
  description: string;
  size: Size;
  express: boolean;
  note: string | null;
  wantedAt: string | null;
  distanceKm: number | null;
  durationMin: number | null;
  path: Path;
  price: number | null;
  payer: Payer;
  goodsAmount: number;
  goodsCollected: number;
  merchantName: string | null;
  items: { productId: string; name: string; quantity: number }[];
  receivedBy: string | null;
  reason: string | null;
  day: string;
  createdAt: string;
  closedAt: string | null;
};

export type Call = { at: string; by?: string; outcome: CallOutcome; note: string | null };

export type TeamRide = RideCore & {
  customer: { name: string; phone: string; email: string | null };
  code: string;
  zoneId: string;
  distanceSource: "ROAD" | "ESTIMATE" | "MANUAL" | null;
  breakdown: PriceLine[];
  closingFee: number;
  merchantId: string | null;
  riderId: string | null;
  riderName: string | null;
  riderPhone: string | null;
  riderPercent: number;
  expectedEarning: number;
  expectedService: number;
  cashCollected: number;
  trail: Path;
  calls: Call[];
  timeline: (Step & { by: string | null })[];
  trackingPath: string;
  live: Live | null;
  settled: boolean;
};

export type RiderRide = RideCore & {
  timeline: Step[];
  percent: number;
  earning: number;
  toCollect: number;
  settled: boolean;
  requireCode?: boolean;
};

export type MerchantRide = RideCore & {
  timeline: Step[];
  riderName: string | null;
  closingFee: number;
  calls: Call[];
  net: number | null;
  /** Ce qu'il recevra à la livraison, tant qu'elle est en cours. */
  expected: number | null;
  settled: boolean;
};

export type CustomerRide = {
  reference: string;
  status: RideStatus;
  zoneName: string;
  currency: string;
  pickup: Omit<Stop, "contactName" | "contactPhone">;
  dropoff: Omit<Stop, "contactName" | "contactPhone">;
  description: string;
  distanceKm: number | null;
  durationMin: number | null;
  path: Path;
  trail: Path;
  price: number | null;
  payer: Payer;
  toPay: number | null;
  merchantName: string | null;
  code: string | null;
  rider: { name: string; phone: string } | null;
  receivedBy: string | null;
  reason: string | null;
  timeline: Step[];
  createdAt: string;
  closedAt: string | null;
  canCancel: boolean;
  live: Live | null;
};

export type MyRide = Pick<CustomerRide, "reference" | "status" | "price" | "currency" | "createdAt"> & {
  to: string;
  trackingPath: string;
};

export type Spaces = {
  rider: { name: string; active: boolean } | null;
  merchant: { name: string; active: boolean } | null;
};

export type Rider = {
  id: string;
  name: string;
  phone: string;
  email: string;
  plate: string | null;
  zoneId: string | null;
  percent: number | null;
  effectivePercent: number;
  active: boolean;
  available: boolean;
  position: (Point & { at: string }) | null;
};

export type Merchant = {
  id: string;
  name: string;
  contactName: string;
  phone: string;
  email: string;
  country: string | null;
  city: string | null;
  zoneId: string | null;
  flatFee: number | null;
  feePayer: "RECIPIENT" | "MERCHANT";
  closing: boolean;
  closingFee: number;
  note: string | null;
  active: boolean;
};

export type Product = {
  id: string;
  name: string;
  sku: string | null;
  price: number;
  quantity: number;
  alertAt: number;
  active: boolean;
};

export type Movement = {
  id: string;
  productName: string;
  type: MovementType;
  quantity: number;
  balance: number;
  rideReference: string | null;
  note: string | null;
  by?: string | null;
  createdAt: string;
};

export type SettlementLine = {
  id: string;
  reference: string;
  day: string;
  price: number;
  cash: number;
  goods: number;
  earning: number;
  closingFee: number;
  payer: Payer;
};
export type Totals = { cash: number; goods: number; fees: number; earnings: number; closingFees: number; expected: number };

/** Livraisons faites, pas encore réglées. */
export type Due = Totals & {
  kind: "RIDER" | "MERCHANT";
  partyId: string;
  partyName: string;
  currency: string;
  since: string;
  rides: SettlementLine[];
};
export type DueSummary = Omit<Due, "rides"> & { count: number };

export type Settlement = Totals & {
  id: string;
  number: string;
  kind: "RIDER" | "MERCHANT";
  partyId: string;
  partyName: string;
  currency: string;
  rides: SettlementLine[];
  adjustment: number;
  adjustmentLabel: string | null;
  paid: number;
  gap: number;
  method: string | null;
  reference: string | null;
  note: string | null;
  by?: string | null;
  day: string;
  walletCredit: number;
  cancelledAt: string | null;
  cancelledBy: string | null;
  createdAt: string;
};

type Ranked = { id: string; name: string; currency: string; delivered: number; earned: number };
export type Day = { date: string; created: number; delivered: number };
export type Overview = {
  from: string;
  to: string;
  counts: Record<
    "total" | "toConfirm" | "new" | "accepted" | "assigned" | "pickedUp" | "delivered" | "failed" | "cancelled",
    number
  >;
  distanceKm: number;
  money: { currency: string; fees: number; riders: number; service: number; goods: number; cash: number; closing: number }[];
  days: Day[];
  riders: Ranked[];
  merchants: Ranked[];
  fleet: { id: string; name: string; phone: string; available: boolean; position: (Point & { at: string }) | null; inHand: number }[];
};

/** Un motard sur la carte en direct. */
export type FleetRider = {
  id: string;
  name: string;
  phone: string;
  plate: string | null;
  zoneName: string | null;
  state: "RIDING" | "FREE" | "OFF";
  /** Position de moins de trois minutes. */
  live: boolean;
  position: (Point & { at: string }) | null;
  rides: { id: string; reference: string; status: RideStatus; address: string }[];
};

export type RiderHome = {
  rider: { id: string; name: string; phone: string; email: string; plate: string | null; available: boolean; percent: number };
  requireCode: boolean;
  inHand: RiderRide[];
  done: RiderRide[];
  due: DueSummary[];
};

export type MerchantHome = {
  merchant: Omit<Merchant, "zoneId" | "note" | "active">;
  counts: Record<"toConfirm" | "waiting" | "pickedUp" | "delivered" | "failed" | "cancelled", number>;
  days: Day[];
  money: { currency: string; goods: number }[];
  due: Omit<DueSummary, "cash" | "earnings">[];
  open: MerchantRide[];
  products: Product[];
};

export type PartnerWallet = {
  /** Faux : aucun compte Mobile Money relié, seul le virement reste possible. */
  configured: boolean;
  minimum: number;
  /** Envoi immédiat jusqu'à ce montant par jour ; 0 : tout passe par la direction. */
  instantLimit: number;
  balances: { currency: string; available: number; inProgress: number; paid: number }[];
  payouts: VendorWallet["items"];
  credits: {
    id: string;
    number: string;
    amount: number;
    currency: string;
    rides: number;
    label: string | null;
    createdAt: string;
  }[];
};
