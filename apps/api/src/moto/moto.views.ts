import type { MotoLiveService } from './moto-live.service.js';
import { trackingPath } from './moto-notifier.service.js';
import type { Merchant, Product, Ride, Rider } from './moto.types.js';
import { splitRide } from './pricing.js';

type Live = Awaited<ReturnType<MotoLiveService['of']>>;

const rideOf = (ride: Ride) => ({
  id: ride.id,
  reference: ride.reference,
  status: ride.status,
  source: ride.source,
  zoneName: ride.zoneName,
  currency: ride.currency,
  pickup: ride.pickup,
  dropoff: ride.dropoff,
  addressMissing: Boolean(ride.addressMissing),
  description: ride.description,
  size: ride.size,
  express: ride.express,
  note: ride.note,
  wantedAt: ride.wantedAt,
  distanceKm: ride.distanceKm,
  durationMin: ride.durationMin,
  path: ride.path,
  price: ride.price,
  payer: ride.payer,
  goodsAmount: ride.goodsAmount,
  goodsCollected: ride.goodsCollected,
  merchantName: ride.merchantName,
  items: ride.items,
  receivedBy: ride.receivedBy,
  reason: ride.reason,
  day: ride.day,
  createdAt: ride.createdAt,
  closedAt: ride.closedAt,
});

/** Étapes sans les noms de l'équipe. */
const steps = (ride: Ride) => ride.timeline.map(({ status, at }) => ({ status, at }));

/** L'équipe voit tout, sauf la clé brute du lien client. */
export function teamRide({ key, ...ride }: Ride, live: Live = null) {
  const shares = splitRide(ride, ride.goodsAmount);
  return {
    ...ride,
    trackingPath: trackingPath({ reference: ride.reference, key }),
    live,
    expectedEarning: ride.status === 'DELIVERED' ? ride.riderEarning : shares.riderEarning,
    expectedService: ride.status === 'DELIVERED' ? ride.serviceEarning : shares.serviceEarning,
    settled: Boolean(ride.riderSettlementId || ride.merchantSettlementId),
  };
}

/** Le motard : où aller, qui appeler, combien encaisser, combien il gagne. */
export function riderRide(ride: Ride) {
  const shares = splitRide(ride, ride.goodsAmount);
  const done = ride.status === 'DELIVERED';
  return {
    ...rideOf(ride),
    timeline: steps(ride),
    percent: ride.riderPercent,
    earning: done ? ride.riderEarning : shares.riderEarning,
    toCollect: done ? ride.cashCollected : shares.cashCollected,
    settled: Boolean(ride.riderSettlementId),
  };
}

/** L'e-commerçant : sa commande et ce qu'elle lui rapporte, pas nos marges. */
export function merchantRide(ride: Ride) {
  const delivered = ride.status === 'DELIVERED';
  const fee = ride.payer === 'MERCHANT' ? (ride.price ?? 0) : 0;
  const known = ride.open && (ride.price !== null || ride.payer !== 'MERCHANT');
  return {
    ...rideOf(ride),
    timeline: steps(ride),
    riderName: ride.riderName,
    closingFee: ride.closingFee,
    calls: ride.calls.map(({ at, outcome, note }) => ({ at, outcome, note })),
    net: delivered ? ride.goodsCollected - fee - ride.closingFee : null,
    /** Ce qu'il recevra une fois livré ; `null` tant que le prix manque. */
    expected: known ? ride.goodsAmount - fee - ride.closingFee : null,
    settled: Boolean(ride.merchantSettlementId),
  };
}

/** Le client : sa course, le motard, le trajet. Rien sur les autres. */
export function customerRide(ride: Ride, live: Live, requireCode: boolean) {
  const moving = ride.status === 'ASSIGNED' || ride.status === 'PICKED_UP';
  const stop = ({ address, details, lat, lng }: Ride['pickup']) => ({ address, details, lat, lng });
  return {
    reference: ride.reference,
    status: ride.status,
    zoneName: ride.zoneName,
    currency: ride.currency,
    pickup: stop(ride.pickup),
    dropoff: stop(ride.dropoff),
    description: ride.description,
    distanceKm: ride.distanceKm,
    durationMin: ride.durationMin,
    path: ride.path,
    trail: ride.trail,
    price: ride.merchantId && ride.payer === 'MERCHANT' ? null : ride.price,
    payer: ride.payer,
    /** Ce que le client final doit préparer à la porte. */
    toPay: ride.merchantId ? ride.goodsAmount + (ride.payer === 'RECIPIENT' ? (ride.price ?? 0) : 0) : null,
    merchantName: ride.merchantName,
    code: requireCode && moving ? ride.code : null,
    rider: moving ? { name: ride.riderName, phone: ride.riderPhone } : null,
    receivedBy: ride.receivedBy,
    reason: ride.reason,
    timeline: steps(ride),
    createdAt: ride.createdAt,
    closedAt: ride.closedAt,
    canCancel: !ride.merchantId && (ride.status === 'NEW' || ride.status === 'ACCEPTED'),
    live,
  };
}

export const riderProfile = (rider: Rider, percent: number) => ({
  id: rider.id,
  name: rider.name,
  phone: rider.phone,
  email: rider.email,
  plate: rider.plate,
  available: rider.available,
  percent,
});

export const merchantProfile = (merchant: Merchant) => ({
  id: merchant.id,
  name: merchant.name,
  contactName: merchant.contactName,
  phone: merchant.phone,
  email: merchant.email,
  country: merchant.country,
  city: merchant.city,
  flatFee: merchant.flatFee,
  feePayer: merchant.feePayer,
  closing: merchant.closing,
  closingFee: merchant.closingFee,
});

export const productView = ({ id, name, sku, price, quantity, alertAt, active }: Product) => ({
  id, name, sku, price, quantity, alertAt, active,
});

/** Un motard sur la carte en direct : son état, sa position, ce qu'il porte. */
export function fleetRider({ rider, inHand, state, position, live }: Awaited<ReturnType<MotoLiveService['fleet']>>[number], zoneName: string | null) {
  return {
    id: rider.id,
    name: rider.name,
    phone: rider.phone,
    plate: rider.plate,
    zoneName,
    state,
    live,
    position,
    rides: inHand.map((ride) => ({
      id: ride.id,
      reference: ride.reference,
      status: ride.status,
      // Là où il va maintenant : chercher le colis, ou le remettre.
      address: (ride.status === 'PICKED_UP' ? ride.dropoff : ride.pickup).address,
    })),
  };
}
