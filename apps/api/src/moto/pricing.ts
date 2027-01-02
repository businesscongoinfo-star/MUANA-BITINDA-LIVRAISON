import type { MotoSettings, PriceLine, Ride, Size, Zone } from './moto.types.js';

/** L'entreprise compte ses journées à l'heure de Brazzaville. */
const TIME_ZONE = 'Africa/Brazzaville';

/** Jour local au format `AAAA-MM-JJ`. */
export const localDay = (date: Date = new Date()): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE }).format(date);

const localHour = (date: Date): number =>
  Number(new Intl.DateTimeFormat('en-GB', { timeZone: TIME_ZONE, hour: '2-digit', hourCycle: 'h23' }).format(date));

/** Devises sans centimes : on n'y rend pas la monnaie en fractions. */
const WHOLE = new Set(['XAF', 'XOF', 'CDF', 'GNF', 'RWF', 'BIF', 'UGX', 'JPY', 'KRW']);
export const money = (amount: number, currency: string): number =>
  WHOLE.has(currency) ? Math.round(amount) : Math.round(amount * 100) / 100;

export const isNight = (zone: Zone, date: Date): boolean => {
  if (!zone.nightPercent || zone.nightFrom === zone.nightTo) return false;
  const hour = localHour(date);
  return zone.nightFrom < zone.nightTo
    ? hour >= zone.nightFrom && hour < zone.nightTo
    : hour >= zone.nightFrom || hour < zone.nightTo;
};

/** Une grille est utilisable dès qu'elle a un palier. */
export const hasRates = (zone: Zone): boolean => zone.active && zone.tiers.length > 0;

/**
 * Prix d'une course d'après la grille saisie par la direction.
 *
 * Chaque majoration garde sa ligne : le client voit d'où vient le total, et
 * l'équipe peut l'expliquer au téléphone.
 */
export function priceRide(
  zone: Zone,
  input: { km: number; size: Size; express: boolean; at?: Date },
): { price: number; breakdown: PriceLine[] } {
  const tiers = [...zone.tiers].sort((a, b) => a.upToKm - b.upToKm);
  const last = tiers.at(-1);
  if (!last) throw new Error('Grille vide');
  const tier = tiers.find((item) => input.km <= item.upToKm);
  const distance = tier
    ? tier.price
    : last.price + Math.ceil(Math.max(0, input.km - last.upToKm) - 1e-9) * zone.extraPerKm;

  const breakdown: PriceLine[] = [{ kind: 'DISTANCE', amount: distance }];
  const add = (kind: PriceLine['kind'], amount: number) => {
    if (amount > 0) breakdown.push({ kind, amount: money(amount, zone.currency) });
  };
  if (input.size !== 'SMALL') add('SIZE', zone.sizeFees[input.size]);
  if (input.express) add('EXPRESS', zone.expressFee);
  if (isNight(zone, input.at ?? new Date())) add('NIGHT', (distance * zone.nightPercent) / 100);

  const total = breakdown.reduce((sum, line) => sum + line.amount, 0);
  const step = zone.roundTo > 0 ? zone.roundTo : 1;
  const price = money(Math.ceil(total / step - 1e-9) * step, zone.currency);
  add('ROUNDING', price - total);
  return { price, breakdown };
}

/**
 * Partage d'une course livrée.
 *
 * Le motard touche son pourcentage du prix de la course, jamais de la
 * marchandise. Le service garde le reste et les frais de closing. La
 * marchandise encaissée appartient à l'e-commerçant.
 */
export function splitRide(
  ride: Pick<Ride, 'price' | 'riderPercent' | 'payer' | 'closingFee' | 'currency'>,
  goodsCollected: number,
) {
  const price = ride.price ?? 0;
  const riderEarning = money((price * ride.riderPercent) / 100, ride.currency);
  return {
    riderEarning,
    serviceEarning: money(price - riderEarning + ride.closingFee, ride.currency),
    goodsCollected: money(goodsCollected, ride.currency),
    cashCollected: money(goodsCollected + (ride.payer === 'MERCHANT' ? 0 : price), ride.currency),
  };
}

/** Commission appliquée : celle du motard si elle existe, sinon la commune. */
export const percentFor = (settings: MotoSettings, rider: { percent: number | null } | null): number =>
  rider?.percent ?? settings.riderPercent;
