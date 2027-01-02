import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FirebaseAccountsService } from '../firebase/firebase-accounts.service.js';
import type { MailerService } from '../notifications/mailer.service.js';
import type { PushService } from '../notifications/push.service.js';
import type { SmsService } from '../notifications/sms.service.js';
import { asFirestoreService, createFakeFirestore } from '../test/fake-firestore.js';
import { MapService, straightKm, thin } from './map.service.js';
import { MotoCashService } from './moto-cash.service.js';
import { MotoLiveService } from './moto-live.service.js';
import { MotoManagersService, scopeOf } from './moto-managers.service.js';
import { MotoNotifier } from './moto-notifier.service.js';
import { MotoPeopleService } from './moto-people.service.js';
import { MotoRidesService } from './moto-rides.service.js';
import { MotoSettingsService } from './moto-settings.service.js';
import { MotoStockService } from './moto-stock.service.js';
import { MotoWalletService } from './moto-wallet.service.js';
import { UsersService } from '../users/users.service.js';
import type { MonerailsService } from '../payments/monerails.service.js';
import { PayoutsService } from '../payments/payouts.service.js';
import type { OrderRideDto, TeamRideDto, ZoneDto } from './moto.dto.js';
import { MotoStore } from './moto.store.js';
import type { Zone } from './moto.types.js';
import { customerRide, merchantRide, riderRide, teamRide } from './moto.views.js';
import { localDay, priceRide, splitRide } from './pricing.js';

const ZONE: ZoneDto = {
  name: 'Brazzaville', country: 'CG', currency: 'XAF', active: true, depotAddress: 'Agence centrale', depotLat: -4.2634, depotLng: 15.2429,
  radiusKm: 20, tiers: [{ upToKm: 6, price: 2000 }, { upToKm: 3, price: 1000 }], extraPerKm: 300,
  mediumFee: 500, largeFee: 1000, expressFee: 700, nightPercent: 0, nightFrom: 21, nightTo: 6, roundTo: 50,
};
const zone = { ...ZONE, id: 'z', depot: { lat: ZONE.depotLat, lng: ZONE.depotLng, address: 'x' }, sizeFees: { MEDIUM: 500, LARGE: 1000 } } as unknown as Zone;
const stop = (lat: number, lng: number, name = 'Awa', phone = '+242 06 111 22 33') => ({ address: 'Rue 1', lat, lng, contactName: name, contactPhone: phone });
const order = (over: Partial<OrderRideDto> = {}): OrderRideDto => ({
  name: 'Awa Mbemba', phone: '+242 06 111 22 33', email: 'Awa@Exemple.cg',
  pickup: stop(-4.2634, 15.2429), dropoff: stop(-4.2734, 15.2529, 'Jean', '+242 05 444 55 66'),
  description: 'Documents', size: 'SMALL', express: false, payer: 'SENDER', expectedPrice: 1000, ...over,
});
const teamOrder = (over: Partial<TeamRideDto> = {}): TeamRideDto => ({
  dropoff: stop(-4.2734, 15.2529, 'Cliente', '+242 05 444 55 66'), description: 'Robe', size: 'SMALL', express: false, ...over,
});

describe('Prix d’une course', () => {
  it('prend le palier qui couvre la distance, quel que soit l’ordre de saisie', () => {
    expect(priceRide(zone, { km: 2.9, size: 'SMALL', express: false }).price).toBe(1000);
    expect(priceRide(zone, { km: 3, size: 'SMALL', express: false }).price).toBe(1000);
    expect(priceRide(zone, { km: 3.1, size: 'SMALL', express: false }).price).toBe(2000);
  });
  it('compte chaque kilomètre entamé au-delà du dernier palier', () => {
    expect(priceRide(zone, { km: 6.1, size: 'SMALL', express: false }).price).toBe(2300);
    expect(priceRide(zone, { km: 8, size: 'SMALL', express: false }).price).toBe(2600);
  });
  it('détaille chaque majoration, et la somme fait le prix', () => {
    const night = { ...zone, nightPercent: 15 };
    const { price, breakdown } = priceRide(night, { km: 2, size: 'LARGE', express: true, at: new Date('2027-01-05T22:30:00Z') });
    expect(breakdown.map((line) => line.kind)).toEqual(['DISTANCE', 'SIZE', 'EXPRESS', 'NIGHT']);
    expect(price).toBe(2850);
    expect(breakdown.reduce((sum, line) => sum + line.amount, 0)).toBe(price);
  });
  it('n’applique pas la nuit en journée, et arrondit au multiple supérieur', () => {
    const grid = { ...zone, nightPercent: 15, tiers: [{ upToKm: 5, price: 1010 }] };
    const { price, breakdown } = priceRide(grid, { km: 2, size: 'SMALL', express: false, at: new Date('2027-01-05T11:00:00Z') });
    expect(price).toBe(1050);
    expect(breakdown).toContainEqual({ kind: 'ROUNDING', amount: 40 });
  });
  it('partage la course sans toucher à la marchandise', () => {
    const ride = { price: 1500, riderPercent: 70, payer: 'RECIPIENT' as const, closingFee: 200, currency: 'XAF' };
    expect(splitRide(ride, 25_000)).toEqual({ riderEarning: 1050, serviceEarning: 650, goodsCollected: 25_000, cashCollected: 26_500 });
    expect(splitRide({ ...ride, payer: 'MERCHANT' }, 25_000).cashCollected).toBe(25_000);
  });
});

describe('Carte', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('estime la distance quand le service de trajets se tait', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('réseau')));
    const route = await new MapService().route({ lat: -4.26, lng: 15.24 }, { lat: -4.28, lng: 15.26 });
    expect(route.source).toBe('ESTIMATE');
    expect(route.km).toBeGreaterThan(straightKm({ lat: -4.26, lng: 15.24 }, { lat: -4.28, lng: 15.26 }));
    expect(route.path).toHaveLength(2);
  });
  it('lit le trajet routier et ne le redemande pas', async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ routes: [{ distance: 4260, duration: 600, geometry: { coordinates: [[15.24, -4.26], [15.26, -4.28]] } }] })));
    vi.stubGlobal('fetch', fetch);
    const map = new MapService();
    const points = [{ lat: -4.26, lng: 15.24 }, { lat: -4.28, lng: 15.26 }] as const;
    expect(await map.route(...points)).toMatchObject({ km: 4.3, minutes: 10, source: 'ROAD', path: [[-4.26, 15.24], [-4.28, 15.26]] });
    await map.route(...points);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it('ne propose que des adresses de la zone', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ features: [
      { geometry: { coordinates: [15.25, -4.26] }, properties: { name: 'Marché Total', city: 'Brazzaville' } },
      { geometry: { coordinates: [2.35, 48.85] }, properties: { name: 'Total', city: 'Paris' } },
    ] }))));
    const places = await new MapService().search('total', { lat: -4.26, lng: 15.24 }, 20, 'fr');
    expect(places?.map((place) => place.label)).toEqual(['Marché Total']);
  });
  it('allège un tracé en gardant ses extrémités', () => {
    const path = Array.from({ length: 1000 }, (_, index) => [index, index] as [number, number]);
    const light = thin(path, 50);
    expect(light).toHaveLength(50);
    expect([light[0], light.at(-1)]).toEqual([[0, 0], [999, 999]]);
  });
});

describe('Livraison à moto', () => {
  const sent = vi.fn().mockResolvedValue({ status: 'sent' });
  const sms = vi.fn().mockResolvedValue({ status: 'sent' });
  const toUsers = vi.fn().mockResolvedValue(undefined);
  const toTeam = vi.fn().mockResolvedValue(undefined);
  const toFollowers = vi.fn().mockResolvedValue(undefined);
  const setPassword = vi.fn().mockResolvedValue(undefined);
  const createPayout = vi.fn();
  const monerails = {
    configured: true,
    congoPhone: (phone: string) => (phone.replace(/\D/g, '').length >= 9 ? '242061234567' : null),
    hintOf: () => 'MTN',
    operatorCode: async () => 'MTN_CG',
    createPayout,
    findPayout: async () => null,
    getPayout: async () => ({ id: 'gw', status: 'pending' }),
  };
  const boss = { name: 'Direction', superAdmin: true };
  const agent = { name: 'Agent', superAdmin: false };

  function setup() {
    const fake = createFakeFirestore({ users: [{ id: 'm1', uid: 'uid-staff', role: 'AGENT' }] });
    const firestore = asFirestoreService(fake);
    const store = new MotoStore(firestore);
    const settings = new MotoSettingsService(firestore);
    const map = new MapService();
    vi.spyOn(map, 'route').mockImplementation(async (from, to) => map.estimate(from, to));
    const mailer = { send: sent, sendToTeam: sent } as unknown as MailerService;
    const managers = new MotoManagersService(firestore, new UsersService(firestore, { ready: false } as FirebaseAccountsService, mailer), settings, store, mailer);
    const notifier = new MotoNotifier(mailer, { send: sms } as unknown as SmsService, { toUsers, toTeam, toFollowers } as unknown as PushService, settings, managers);
    const accounts = {
      ready: true,
      createAccount: async ({ email }: { email: string }) => email.includes('connu') || email.includes('collegue') ? { uid: '', created: false } : { uid: `uid-${email}`, created: true },
      findUidByEmail: async (email: string) => (email.includes('collegue') ? 'uid-staff' : 'uid-connu'),
      setPassword,
    } as unknown as FirebaseAccountsService;
    const people = new MotoPeopleService(store, accounts, mailer, firestore);
    const stock = new MotoStockService(store, people, notifier);
    const live = new MotoLiveService(store, map);
    const rides = new MotoRidesService(store, settings, map, people, stock, live, notifier);
    const payouts = new PayoutsService(firestore, monerails as unknown as MonerailsService, { vendorEarnings: async () => ({}) } as never, undefined, mailer);
    const wallet = new MotoWalletService(store, people, settings, payouts, mailer);
    wallet.onModuleInit();
    const cash = new MotoCashService(store, people, rides, live, notifier, wallet);
    return { fake, store, settings, managers, people, stock, live, rides, cash, wallet, payouts };
  }
  type World = ReturnType<typeof setup>;
  let world: World;

  const withZone = () => world.settings.saveZone(null, ZONE);
  const newRider = (over = {}) => world.people.addRider({ name: 'Moïse', phone: '+242061234567', email: 'moise@exemple.cg', ...over });
  const newMerchant = (over = {}) =>
    world.people.addMerchant({ name: 'Mode Dakar', contactName: 'Fatou', phone: '+221771234567', email: 'fatou@exemple.sn', feePayer: 'MERCHANT', ...over });
  const deliver = async (id: string, riderId: string, over = {}) => {
    await world.rides.assign(id, riderId, agent);
    await world.rides.move(id, { status: 'PICKED_UP' }, agent);
    return world.rides.move(id, { status: 'DELIVERED', ...over }, agent);
  };

  beforeEach(() => {
    vi.clearAllMocks();
    createPayout.mockImplementation(async ({ reference }: { reference: string }) => ({ kind: 'accepted', payout: { id: 'gw', status: 'succeeded', fee: 50, failure: null, clientReference: reference } }));
    world = setup();
  });

  it('ne propose aucune ville tant que la direction n’a pas saisi de grille', async () => {
    expect(await world.settings.openZones()).toEqual([]);
    await expect(world.rides.order(order(), null)).rejects.toThrow('hors de nos zones');
  });

  it('chiffre la course au serveur et prévient l’équipe et le client', async () => {
    await withZone();
    await world.settings.update({ notifyEmails: ['Equipe@Exemple.cg '], notifyPhones: ['+242060000000'] });
    const ride = await world.rides.order(order(), 'client');
    expect(ride).toMatchObject({ status: 'NEW', price: 1000, currency: 'XAF', riderPercent: 70, uid: 'client', customer: { email: 'awa@exemple.cg' } });
    expect(ride.reference).toMatch(/^MT-[A-Z2-9]{6}$/);
    await vi.waitFor(() => expect(toTeam).toHaveBeenCalledWith('moto.manage', expect.anything(), expect.any(Function)));
    expect(sent.mock.calls.map(([mail]) => mail.to)).toEqual(expect.arrayContaining(['equipe@exemple.cg', 'awa@exemple.cg']));
    expect(sms.mock.calls.map(([to]) => to)).toEqual(expect.arrayContaining(['+242060000000', '+242 06 111 22 33']));
  });

  it('refuse une commande si le prix affiché était plus bas', async () => {
    await withZone();
    await expect(world.rides.order(order({ expectedPrice: 100 }), null)).rejects.toThrow('prix vient de changer');
  });

  it('suit la ville choisie, sans passer la frontière entre deux villes voisines', async () => {
    await withZone();
    await world.settings.saveZone(null, { ...ZONE, name: 'Kinshasa', country: 'CD', currency: 'CDF', depotLat: -4.325, depotLng: 15.322 });
    const zoneId = (await world.settings.read()).zones.find((item) => item.name === 'Kinshasa')!.id;
    const ngaliema = { lat: -4.335, lng: 15.245 };
    const base = { size: 'SMALL' as const, express: false, zoneId };
    expect(await world.rides.quote({ ...base, pickup: ngaliema, dropoff: { lat: -4.33, lng: 15.31 } })).toMatchObject({ zoneName: 'Kinshasa', currency: 'CDF' });
    await expect(world.rides.quote({ ...base, pickup: ngaliema, dropoff: { lat: -4.2634, lng: 15.2429 } })).rejects.toThrow('ne passent pas la frontière');
    await expect(world.rides.quote({ ...base, pickup: { lat: -11.66, lng: 27.48 }, dropoff: ngaliema })).rejects.toThrow('hors de nos zones');
  });

  it('refuse les adresses hors zone', async () => {
    await withZone();
    await expect(world.rides.quote({ pickup: { lat: 48.8, lng: 2.3 }, dropoff: { lat: -4.27, lng: 15.25 }, size: 'SMALL', express: false })).rejects.toThrow('hors de nos zones');
    await expect(world.rides.quote({ pickup: { lat: -4.26, lng: 15.24 }, dropoff: { lat: -4.77, lng: 11.86 }, size: 'SMALL', express: false })).rejects.toThrow('trop loin');
  });

  it('déroule une course complète : commission, dette du motard, clôture', async () => {
    await withZone();
    const rider = await newRider({ percent: 60 });
    const ride = await world.rides.order(order(), null);
    await world.rides.move(ride.id, { status: 'ACCEPTED' }, agent);
    const done = await deliver(ride.id, rider.id, { receivedBy: 'Jean' });
    expect(done).toMatchObject({ status: 'DELIVERED', riderPercent: 60, riderEarning: 600, serviceEarning: 400, cashCollected: 1000, receivedBy: 'Jean', open: false, riderDue: rider.id });
    await vi.waitFor(() => expect(sent.mock.calls.some(([mail]) => mail.subject.startsWith('Livraison effectuée'))).toBe(true));

    const [due] = await world.cash.due('RIDER');
    expect(due).toMatchObject({ partyId: rider.id, cash: 1000, earnings: 600, expected: 400 });
    const closing = await world.cash.settle({ kind: 'RIDER', partyId: rider.id, currency: 'XAF', rideIds: [ride.id], paid: 350 }, boss);
    expect(closing).toMatchObject({ expected: 400, paid: 350, gap: -50, partyName: 'Moïse' });
    expect(await world.cash.due('RIDER')).toEqual([]);
    await expect(world.cash.settle({ kind: 'RIDER', partyId: rider.id, currency: 'XAF', rideIds: [ride.id], paid: 350 }, boss)).rejects.toThrow('vient d’être réglée');
    await expect(world.rides.edit(ride.id, { price: 2000 }, boss)).rejects.toThrow('déjà réglée');

    await world.cash.cancel(closing.id, boss);
    expect((await world.cash.due('RIDER'))[0].expected).toBe(400);
  });

  it('garde une seule transition quand deux personnes agissent en même temps', async () => {
    await withZone();
    const rider = await newRider();
    const ride = await world.rides.order(order(), null);
    await world.rides.assign(ride.id, rider.id, agent);
    await world.rides.move(ride.id, { status: 'PICKED_UP' }, agent);
    const results = await Promise.allSettled([1, 2].map(() => world.rides.move(ride.id, { status: 'DELIVERED' }, agent)));
    expect(results.map((result) => result.status).sort()).toEqual(['fulfilled', 'rejected']);
  });

  it('réserve au super administrateur le prix et la commission', async () => {
    await withZone();
    const ride = await world.rides.order(order(), null);
    await expect(world.rides.edit(ride.id, { riderPercent: 80 }, agent)).rejects.toThrow('super administrateur');
    await expect(world.rides.add(teamOrder({ pickup: stop(-4.26, 15.24), price: 5 }), agent)).rejects.toThrow('super administrateur');
    expect(await world.rides.edit(ride.id, { riderPercent: 80, price: 3000 }, boss)).toMatchObject({ price: 3000, riderPercent: 80 });
  });

  it('recalcule les parts quand une course livrée est corrigée', async () => {
    await withZone();
    const rider = await newRider();
    const ride = await world.rides.order(order(), null);
    await deliver(ride.id, rider.id);
    expect(await world.rides.edit(ride.id, { price: 2000 }, boss)).toMatchObject({ riderEarning: 1400, serviceEarning: 600, cashCollected: 2000 });
  });

  it('un motard ne touche que ses courses, et donne le code si la direction l’exige', async () => {
    await withZone();
    await world.settings.update({ requireCode: true });
    const mine = await newRider();
    const other = await newRider({ name: 'Autre', email: 'autre@exemple.cg' });
    const ride = await world.rides.order(order(), null);
    await world.rides.assign(ride.id, mine.id, agent);
    const as = (rider: typeof mine) => ({ name: rider.name, rider });
    await expect(world.rides.move(ride.id, { status: 'PICKED_UP' }, as(other))).rejects.toThrow('plus la vôtre');
    await expect(world.rides.ownedBy(ride.id, 'riderId', other.id)).rejects.toThrow('pas la vôtre');
    await world.rides.move(ride.id, { status: 'PICKED_UP' }, as(mine));
    await expect(world.rides.move(ride.id, { status: 'DELIVERED', code: '0000' }, as(mine))).rejects.toThrow('code');
    expect((await world.rides.move(ride.id, { status: 'DELIVERED', code: ride.code }, as(mine))).status).toBe('DELIVERED');
  });

  it('sort le stock au départ et le remet si la livraison échoue', async () => {
    await withZone();
    const rider = await newRider();
    const merchant = await newMerchant();
    const product = await world.stock.addProduct(merchant.id, { name: 'Robe', price: 15_000, quantity: 3, alertAt: 1 }, 'Agent');
    const ride = await world.rides.add(teamOrder({ merchantId: merchant.id, goodsAmount: 30_000, items: [{ productId: product.id, quantity: 2 }] }), agent);
    expect(ride).toMatchObject({ status: 'ACCEPTED', payer: 'MERCHANT', merchantName: 'Mode Dakar' });
    await world.rides.assign(ride.id, rider.id, agent);
    await world.rides.move(ride.id, { status: 'PICKED_UP' }, agent);
    expect((await world.stock.products(merchant.id))[0].quantity).toBe(1);
    await vi.waitFor(() => expect(sent.mock.calls.some(([mail]) => mail.subject.startsWith('Stock bas'))).toBe(true));
    await expect(world.rides.move(ride.id, { status: 'FAILED' }, agent)).rejects.toThrow('raison');
    await world.rides.move(ride.id, { status: 'FAILED', reason: 'Absent' }, agent);
    expect((await world.stock.products(merchant.id))[0].quantity).toBe(3);
    const day = localDay();
    const moves = await world.stock.movements(merchant.id, day, day);
    expect(moves.map(({ type, quantity }) => [type, quantity]).sort()).toEqual([['DELIVERY', -2], ['IN', 3], ['RETURN', 2]]);

    // Relancée puis livrée : la marchandise ressort une seule fois.
    await world.rides.move(ride.id, { status: 'REOPENED' }, agent);
    await deliver(ride.id, rider.id);
    expect((await world.stock.products(merchant.id))[0].quantity).toBe(1);
  });

  it('bloque le départ quand le dépôt n’a pas de quoi servir', async () => {
    await withZone();
    const rider = await newRider();
    const merchant = await newMerchant();
    const product = await world.stock.addProduct(merchant.id, { name: 'Robe', quantity: 1 }, null);
    const ride = await world.rides.add(teamOrder({ merchantId: merchant.id, items: [{ productId: product.id, quantity: 2 }] }), agent);
    await world.rides.assign(ride.id, rider.id, agent);
    await expect(world.rides.move(ride.id, { status: 'PICKED_UP' }, agent)).rejects.toThrow('Stock insuffisant');
    await expect(world.stock.move(product.id, { type: 'OUT', quantity: 5 }, null)).rejects.toThrow('que 1');
    expect((await world.stock.move(product.id, { type: 'ADJUST', quantity: 9 }, null)).quantity).toBe(9);
  });

  it('confirme par téléphone avant de livrer, puis règle l’e-commerçant', async () => {
    await withZone();
    const rider = await newRider();
    const merchant = await newMerchant({ closing: true, closingFee: 500, flatFee: 1500 });
    const ride = await world.rides.add(teamOrder({ goodsAmount: 20_000 }), { name: merchant.name }, merchant);
    expect(ride).toMatchObject({ status: 'TO_CONFIRM', source: 'MERCHANT', price: 1500, closingFee: 500 });
    await expect(world.rides.assign(ride.id, rider.id, agent)).rejects.toThrow('maintenant');
    expect((await world.rides.call(ride.id, { outcome: 'NO_ANSWER' }, agent)).status).toBe('TO_CONFIRM');
    expect((await world.rides.call(ride.id, { outcome: 'CONFIRMED' }, agent)).status).toBe('ACCEPTED');
    await deliver(ride.id, rider.id);

    const [owed] = await world.cash.due('MERCHANT', merchant.id);
    expect(owed).toMatchObject({ goods: 20_000, fees: 1500, closingFees: 500, expected: 18_000 });
    const paid = await world.cash.settle({ kind: 'MERCHANT', partyId: merchant.id, currency: 'XAF', rideIds: [ride.id], adjustment: -1000, adjustmentLabel: 'Stockage', paid: 17_000 }, boss);
    expect(paid).toMatchObject({ expected: 17_000, gap: 0 });
    // Le motard doit encore sa caisse : 20 000 encaissés, 1 050 gagnés.
    expect((await world.cash.due('RIDER'))[0]).toMatchObject({ cash: 20_000, earnings: 1050, expected: 18_950 });
  });

  it('attend un prix quand l’adresse n’est pas sur la carte', async () => {
    await withZone();
    const rider = await newRider();
    const merchant = await newMerchant();
    const ride = await world.rides.add(teamOrder({ merchantId: merchant.id, dropoff: { address: 'Quartier Nkombo', contactName: 'Lina', contactPhone: '+242051112233' } }), agent);
    expect(ride.price).toBeNull();
    await expect(world.rides.assign(ride.id, rider.id, agent)).rejects.toThrow('distance ou le prix');
    expect(await world.rides.edit(ride.id, { manualKm: 5 }, agent)).toMatchObject({ price: 2000, distanceSource: 'MANUAL' });
  });

  it('montre la position en direct au client, pas une position périmée', async () => {
    await withZone();
    const rider = await newRider();
    const ride = await world.rides.order(order(), null);
    await world.rides.assign(ride.id, rider.id, agent);
    const open = await world.rides.move(ride.id, { status: 'PICKED_UP' }, agent);
    expect(await world.live.of(open)).toBeNull();
    await world.live.report(rider, { lat: -4.2654, lng: 15.2449 });
    await world.live.report(rider, { lat: -4.2694, lng: 15.2489 });
    const live = await world.live.of(open);
    expect(live).toMatchObject({ lat: -4.2694, lng: 15.2489 });
    expect(live!.km).toBeGreaterThan(0);
    vi.useFakeTimers({ now: Date.now() + 10 * 60_000, toFake: ['Date'] });
    // Signal perdu : le dernier point connu, dit comme tel, sans heure d'arrivée inventée.
    expect(await world.live.of(open)).toMatchObject({ lat: -4.2694, late: true, minutes: null, km: null });
    vi.setSystemTime(Date.now() + 30 * 60_000);
    expect(await world.live.of(open)).toBeNull();
    vi.useRealTimers();
    const done = await world.rides.move(ride.id, { status: 'DELIVERED' }, agent);
    expect(done.trail).toHaveLength(2);
    expect((await world.rides.get(ride.id)).trail).toEqual([[-4.2654, 15.2449], [-4.2694, 15.2489]]);
  });

  it('place les motards au travail sur la carte, jamais ceux en pause', async () => {
    await withZone();
    const rider = await newRider();
    const row = async () => (await world.live.fleet()).find((item) => item.rider.id === rider.id)!;
    const available = async (value: boolean) => {
      await world.people.setAvailable(rider.id, value);
      world.live.changed(rider.id);
    };
    await available(true);
    await world.live.report(rider, { lat: -4.2654, lng: 15.2449 });
    expect(await row()).toMatchObject({ state: 'FREE', live: true, position: { lat: -4.2654 } });
    await available(false);
    expect(await row()).toMatchObject({ state: 'OFF', live: false, position: null });
    const ride = await world.rides.order(order(), null);
    await world.rides.assign(ride.id, rider.id, agent);
    expect(await row()).toMatchObject({ state: 'RIDING', inHand: [{ reference: ride.reference }] });
    vi.useFakeTimers({ now: Date.now() + 60 * 60_000, toFake: ['Date'] });
    expect(await row()).toMatchObject({ live: false, position: { lat: -4.2654 } });
    vi.useRealTimers();
  });

  it('garde le trajet quand le colis est pris pendant l’envoi d’une position', async () => {
    await withZone();
    const rider = await newRider();
    const ride = await world.rides.order(order(), null);
    await world.rides.assign(ride.id, rider.id, agent);
    // La lecture des courses part avant la prise en charge et revient après.
    const where = world.store.rides.where.bind(world.store.rides);
    let free = () => {};
    const gate = new Promise<void>((resolve) => { free = resolve; });
    world.store.rides.where = async (...args) => {
      const list = await where(...args);
      await gate;
      return list;
    };
    const early = world.live.report(rider, { lat: -4.2654, lng: 15.2449 });
    await new Promise((resolve) => setTimeout(resolve, 5));
    world.store.rides.where = where;
    await world.rides.move(ride.id, { status: 'PICKED_UP' }, agent);
    free();
    await early;
    await world.live.report(rider, { lat: -4.2694, lng: 15.2489 });
    expect((await world.rides.move(ride.id, { status: 'DELIVERED' }, agent)).trail).toEqual([[-4.2694, 15.2489]]);
  });

  it('refuse sans rien marquer un portefeuille qui deviendrait négatif', async () => {
    await withZone();
    const rider = await newRider();
    const merchant = await newMerchant();
    const ride = await world.rides.add(teamOrder({ merchantId: merchant.id, goodsAmount: 0 }), agent);
    if (ride.status === 'TO_CONFIRM') await world.rides.call(ride.id, { outcome: 'CONFIRMED' }, agent);
    await deliver(ride.id, rider.id);
    await expect(world.cash.settle({ kind: 'MERCHANT', partyId: merchant.id, currency: 'XAF', rideIds: [ride.id], paid: 0, toWallet: true }, agent)).rejects.toThrow('doit de l’argent');
    expect(await world.cash.due('MERCHANT', merchant.id)).toHaveLength(1);
  });

  describe('demandes des e-commerçants', () => {
    const from = { name: 'Mode Dakar' };
    const home = stop(-4.2654, 15.2449, 'Fatou', '+242 06 777 88 99');
    const send = (merchant: Awaited<ReturnType<typeof newMerchant>>, over: Partial<TeamRideDto> = {}) =>
      world.rides.add(teamOrder({ goodsAmount: 20_000, ...over }), from, merchant);

    it('chiffre pendant la saisie comme à l’enregistrement', async () => {
      await withZone();
      const merchant = await newMerchant();
      const draft = { pickup: { lat: -4.2654, lng: 15.2449 }, dropoff: { lat: -4.2734, lng: 15.2529 }, size: 'MEDIUM' as const, express: true };
      const view = await world.rides.draft(draft, merchant);
      const ride = await send(merchant, { pickup: home, size: 'MEDIUM', express: true });
      expect(view.price).toBe(ride.price);
      expect(view.distanceKm).toBe(ride.distanceKm);
      expect(ride.pickup.address).toBe(home.address);
      expect(await world.rides.draft({ size: 'SMALL', express: false }, merchant)).toMatchObject({ price: null, distanceKm: null });
      await expect(world.rides.draft({ ...draft, dropoff: { lat: -4.9, lng: 15.9 } }, merchant)).rejects.toThrow('trop loin');
    });

    it('applique le prix fixe sans attendre la destination', async () => {
      await withZone();
      const merchant = await newMerchant({ flatFee: 1500, closing: true, closingFee: 300 });
      expect(await world.rides.draft({ size: 'SMALL', express: false }, merchant)).toMatchObject({ price: 1500, closingFee: 300 });
    });

    it('attend la destination de l’équipe, puis calcule le prix et prévient le partenaire', async () => {
      await withZone();
      const rider = await newRider();
      const merchant = await newMerchant();
      const ride = await send(merchant, { addressMissing: true });
      expect(ride).toMatchObject({ addressMissing: true, price: null, payer: 'MERCHANT' });
      await vi.waitFor(() => expect(sent.mock.calls.some(([mail]) => /Livraison demandée par Mode Dakar/.test(mail.subject))).toBe(true));
      await expect(world.rides.assign(ride.id, rider.id, agent)).rejects.toThrow('destination');
      const placed = await world.rides.edit(ride.id, { dropoff: stop(-4.2734, 15.2529, 'Cliente', '+242 05 444 55 66'), payer: 'RECIPIENT' }, agent);
      expect(placed).toMatchObject({ addressMissing: false, payer: 'RECIPIENT' });
      expect(placed.price).toBeGreaterThan(0);
      await vi.waitFor(() => expect(sent.mock.calls.some(([mail]) => mail.to === 'fatou@exemple.sn' && mail.subject.startsWith(ride.reference))).toBe(true));
      expect((await world.rides.assign(ride.id, rider.id, agent)).status).toBe('ASSIGNED');
    });

    it('ne fait partir du dépôt que les articles en dépôt', async () => {
      await withZone();
      const merchant = await newMerchant();
      const product = await world.stock.addProduct(merchant.id, { name: 'Robe', quantity: 3 }, 'Agent');
      await expect(send(merchant, { pickup: home, items: [{ productId: product.id, quantity: 1 }] })).rejects.toThrow('partent de notre dépôt');
    });

    it('ne déduit la course que si c’est le partenaire qui la paie', async () => {
      await withZone();
      const rider = await newRider();
      const merchant = await newMerchant({ flatFee: 1500 });
      const byClient = await send(merchant, { payer: 'RECIPIENT' });
      const byPartner = await send(merchant, { payer: 'MERCHANT' });
      expect((await deliver(byClient.id, rider.id)).cashCollected).toBe(21_500);
      expect((await deliver(byPartner.id, rider.id)).cashCollected).toBe(20_000);
      const [owed] = await world.cash.due('MERCHANT', merchant.id);
      expect(owed).toMatchObject({ goods: 40_000, fees: 1500, expected: 38_500 });
    });

    it('prend les frais sur le portefeuille quand le client avait déjà tout payé', async () => {
      await withZone();
      const rider = await newRider();
      const merchant = await newMerchant({ flatFee: 1500 });
      const pay = (id: string, over = {}) =>
        world.cash.settle({ kind: 'MERCHANT', partyId: merchant.id, currency: 'XAF', rideIds: [id], paid: 0, toWallet: true, ...over }, agent);
      const prepaid = await send(merchant, { goodsAmount: 0 });
      await deliver(prepaid.id, rider.id);
      await expect(pay(prepaid.id)).rejects.toThrow('doit de l’argent');
      const sold = await send(merchant);
      await deliver(sold.id, rider.id);
      await pay(sold.id);
      await expect(pay(prepaid.id, { adjustment: -100, adjustmentLabel: 'Retenue' })).rejects.toThrow('super administrateur');
      expect(await pay(prepaid.id)).toMatchObject({ walletCredit: -1500 });
      expect((await world.wallet.of(merchant.id)).balances[0].available).toBe(17_000);
      expect(await world.cash.due('MERCHANT', merchant.id)).toEqual([]);
    });
  });

  it('ouvre le suivi avec la clé ou 4 chiffres, et ne dit rien d’autre', async () => {
    await withZone();
    const ride = await world.rides.order(order(), null);
    expect((await world.rides.track(ride.reference.toLowerCase(), ride.key)).id).toBe(ride.id);
    expect((await world.rides.track(ride.reference, '2233')).id).toBe(ride.id);
    await expect(world.rides.track(ride.reference, '0000')).rejects.toThrow('Aucune course');
    const seen = JSON.stringify(customerRide(ride, null, false));
    for (const secret of [ride.key, 'awa@exemple.cg', '444 55 66', 'riderPercent']) expect(seen).not.toContain(secret);
  });

  it('ne montre à chacun que ce qui le regarde', async () => {
    await withZone();
    const merchant = await newMerchant();
    const ride = await world.rides.add(teamOrder({ merchantId: merchant.id, email: 'cliente@exemple.cg' }), agent);
    expect(merchantRide(ride)).not.toHaveProperty('riderPercent');
    expect(JSON.stringify(merchantRide(ride))).not.toContain('Earning');
    expect(JSON.stringify(riderRide(ride))).not.toMatch(/cliente@exemple|serviceEarning|"code"/);
    expect(teamRide(ride)).not.toHaveProperty('key');
  });

  it('laisse le client annuler avant le motard, pas après', async () => {
    await withZone();
    const rider = await newRider();
    const first = await world.rides.order(order(), null);
    expect((await world.rides.cancelByCustomer(first.reference, first.key)).status).toBe('CANCELLED');
    const second = await world.rides.order(order(), null);
    await world.rides.assign(second.id, rider.id, agent);
    await expect(world.rides.cancelByCustomer(second.reference, second.key)).rejects.toThrow('déjà confiée');
  });

  it('ouvre les accès sans toucher au mot de passe d’un collègue', async () => {
    const rider = await newRider();
    expect(rider).toMatchObject({ uid: 'uid-moise@exemple.cg', accountCreated: true });
    expect(rider.initialPassword).toBeTruthy();
    expect(JSON.stringify(world.fake._dump('moto_riders'))).not.toContain(rider.initialPassword);
    await expect(newRider()).rejects.toThrow('déjà celle de');

    expect((await newMerchant({ email: 'connu@exemple.cg' })).initialPassword).toBeTruthy();
    expect(setPassword).toHaveBeenCalledTimes(1);
    expect(await newRider({ email: 'collegue@exemple.cg' })).toMatchObject({ uid: 'uid-staff', initialPassword: null });
    expect(setPassword).toHaveBeenCalledTimes(1);
  });

  it('bloque un accès, et refuse d’effacer quelqu’un à qui il reste une dette', async () => {
    await withZone();
    const rider = await newRider();
    const ride = await world.rides.order(order(), null);
    await deliver(ride.id, rider.id);
    await expect(world.people.remove('rider', rider.id)).rejects.toThrow('à régler');
    await world.people.editRider(rider.id, { active: false });
    await expect(world.people.riderOf(rider.uid!)).rejects.toThrow('suspendu');
    await expect(world.people.merchantOf(rider.uid!)).rejects.toThrow('pas d’espace');
  });

  it('résume une période par devise', async () => {
    await withZone();
    const rider = await newRider();
    for (const _ of [1, 2]) await deliver((await world.rides.order(order(), null)).id, rider.id);
    await world.rides.order(order(), null);
    const day = localDay();
    const view = await world.cash.overview({ from: day, to: day });
    expect(view.counts).toMatchObject({ total: 3, new: 1, delivered: 2 });
    expect(view.money).toEqual([{ currency: 'XAF', fees: 2000, riders: 1400, service: 600, goods: 0, cash: 2000, closing: 0 }]);
    expect(view.days).toEqual([{ date: day, created: 3, delivered: 2 }]);
    expect(view.riders[0]).toMatchObject({ name: 'Moïse', delivered: 2, earned: 1400 });
  });

  describe('responsables par pays et par ville', () => {
    const KIN: ZoneDto = { ...ZONE, name: 'Kinshasa', country: 'CD', currency: 'CDF', depotLat: -4.325, depotLng: 15.322 };
    const LUBUM: ZoneDto = { ...KIN, name: 'Lubumbashi', depotLat: -11.66, depotLng: 27.48 };
    const zoneNamed = async (name: string) => (await world.settings.read()).zones.find((zone) => zone.name === name)!.id;
    const userRow = (id: string) => world.fake._dump('users').find((row) => row.id === id);
    beforeEach(() => vi.stubEnv('MB_DATA_BACKEND', 'firestore'));
    afterEach(() => vi.unstubAllEnvs());
    const person = { fullName: 'Grâce Ilunga', email: 'Grace@Exemple.cd' };

    it('confie un pays entier, villes à venir comprises', async () => {
      await withZone();
      await world.settings.saveZone(null, KIN);
      const named = await world.managers.appoint({ ...person, countries: ['CD'], zoneIds: [] });
      expect(named).toMatchObject({ name: 'Grâce Ilunga', email: 'grace@exemple.cd', role: 'MOTO_MANAGER', areas: { countries: ['CD'], zoneIds: [] } });
      await world.settings.saveZone(null, LUBUM);
      const { zones } = await world.settings.read();
      expect(scopeOf({ role: 'MOTO_MANAGER', motoAreas: named.areas }, zones)).toEqual(new Set([await zoneNamed('Kinshasa'), await zoneNamed('Lubumbashi')]));
    });

    it('limite à la ville choisie, et la direction voit tout', async () => {
      await world.settings.saveZone(null, KIN);
      await world.settings.saveZone(null, LUBUM);
      const kinshasa = await zoneNamed('Kinshasa');
      const { zones } = await world.settings.read();
      const motoAreas = { countries: [], zoneIds: [kinshasa] };
      expect(scopeOf({ role: 'MANAGER', countries: ['CD'], motoAreas }, zones)).toEqual(new Set([kinshasa]));
      expect(scopeOf({ role: 'ADMIN', countries: ['CD'] }, zones)).toBeNull();
      expect(scopeOf({ role: 'COUNTRY_ADMIN', countries: [], country: 'CG' }, zones)).toEqual(new Set());
      expect(scopeOf({ role: 'MANAGER', countries: [] }, zones)).toBeNull();
      // Sans secteur, un responsable moto ne voit rien plutôt que tout.
      expect(scopeOf({ role: 'MOTO_MANAGER', countries: [] }, zones)).toEqual(new Set());
    });

    it('prévient le responsable de la ville, pas celui d’à côté', async () => {
      await withZone();
      await world.settings.saveZone(null, KIN);
      await world.managers.appoint({ ...person, countries: ['CD'], zoneIds: [] });
      await world.managers.appoint({ fullName: 'Paul', email: 'paul@exemple.cg', countries: ['CG'], zoneIds: [] });
      sent.mockClear();
      await world.rides.order(order(), null);
      await vi.waitFor(() => expect(sent).toHaveBeenCalledWith(expect.objectContaining({ to: 'paul@exemple.cg' })));
      expect(sent).not.toHaveBeenCalledWith(expect.objectContaining({ to: 'grace@exemple.cd' }));
      const concerned = toTeam.mock.calls.at(-1)![2] as (member: unknown) => boolean;
      expect(concerned({ role: 'MOTO_MANAGER', motoAreas: { countries: ['CD'], zoneIds: [] } })).toBe(false);
      expect(concerned({ role: 'MANAGER', countries: [] })).toBe(true);
    });

    it('nomme un collègue sans toucher à son métier, puis lui retire seulement la livraison', async () => {
      await world.settings.saveZone(null, KIN);
      await world.managers.appoint({ memberId: 'm1', countries: ['CD'], zoneIds: [] });
      const row = () => userRow('m1') as Record<string, unknown>;
      expect(row()).toMatchObject({ role: 'AGENT', permissions: ['moto.manage'], motoAreas: { countries: ['CD'], zoneIds: [] } });
      expect((await world.managers.candidates()).map((member) => member.id)).not.toContain('m1');
      await world.managers.withdraw('m1');
      expect(row()).toMatchObject({ role: 'AGENT', permissions: [], motoAreas: null });
      expect(row().isActive).not.toBe(false);
      await expect(world.managers.withdraw('m1')).rejects.toThrow('n’est plus responsable');
    });

    it('ferme l’accès de qui n’était là que pour la livraison à moto', async () => {
      await world.settings.saveZone(null, KIN);
      const { id } = await world.managers.appoint({ ...person, countries: [], zoneIds: [await zoneNamed('Kinshasa')] });
      await world.managers.withdraw(id);
      expect(userRow(id)).toMatchObject({ isActive: false, countries: [], motoAreas: null });
      expect(await world.managers.list()).toEqual([]);
      // Renommée, la même personne retrouve son accès.
      await world.managers.appoint({ memberId: id, countries: ['CD'], zoneIds: [] });
      expect(userRow(id)).toMatchObject({ isActive: true, countries: ['CD'] });
    });

    it('refuse une nomination sans lieu, en double ou pour la direction', async () => {
      await expect(world.managers.appoint({ ...person, countries: [], zoneIds: ['inconnue'] })).rejects.toThrow('au moins un pays');
      await world.managers.appoint({ ...person, countries: ['CD'], zoneIds: [] });
      await expect(world.managers.appoint({ ...person, countries: ['CG'], zoneIds: [] })).rejects.toThrow('déjà dans l’équipe');
    });

    it('annonce au site les pays déclarés, et les villes seulement quand elles ont un tarif', async () => {
      await world.settings.saveZone(null, KIN);
      await world.settings.update({ countries: [{ code: 'AO', phone: '+244923000000' }] });
      expect(await world.settings.coverage()).toEqual([
        { code: 'AO', phone: '+244923000000', whatsapp: null, cities: [] },
        { code: 'CD', phone: null, whatsapp: null, cities: [{ id: await zoneNamed('Kinshasa'), name: 'Kinshasa', currency: 'CDF', from: 1000 }] },
      ]);
    });
  });

  it('efface une ville retirée des réglages', async () => {
    const { zones } = await withZone();
    expect(zones[0].tiers.map((tier) => tier.upToKm)).toEqual([3, 6]);
    expect((await world.settings.removeZone(zones[0].id)).zones).toEqual([]);
  });

  const ask = (over = {}) => ({ amount: 5000, phone: '06 123 45 67', recipientName: 'Fatou', clientKey: `cle-${Math.random()}`, ...over });
  const soldRide = async (over = {}) => {
    await withZone();
    const merchant = await newMerchant({ flatFee: 1500 });
    const rider = await newRider();
    const ride = await world.rides.add(teamOrder({ merchantId: merchant.id, goodsAmount: 20_000, ...over }), agent);
    await deliver(ride.id, rider.id);
    return { merchant, rider, ride };
  };
  const toWallet = (merchant: { id: string }, ride: { id: string }, over = {}) =>
    world.cash.settle({ kind: 'MERCHANT', partyId: merchant.id, currency: 'XAF', rideIds: [ride.id], paid: 0, toWallet: true, ...over }, agent);

  it('vire le dû sur le portefeuille, et le partenaire le retire aussitôt', async () => {
    const { merchant, ride } = await soldRide();
    const closing = await toWallet(merchant, ride, { paid: 999_999 });
    expect(closing).toMatchObject({ walletCredit: 18_500, paid: 18_500, gap: 0, method: 'WALLET' });
    const person = await world.people.merchant(merchant.id);
    const wallet = await world.wallet.withdraw(person, 'fatou@exemple.sn', ask());
    expect(createPayout).toHaveBeenCalledWith(expect.objectContaining({ amount: 5000, phone: '242061234567' }));
    expect(wallet.payouts[0]).toMatchObject({ status: 'PAID', amount: 5000 });
    expect(wallet.balances[0]).toMatchObject({ currency: 'XAF', available: 13_500, paid: 5000 });
    await expect(world.wallet.withdraw(person, 'x', ask({ amount: 13_501 }))).rejects.toThrow('dépasse votre solde');
    expect(createPayout).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(sent.mock.calls.some(([mail]) => mail.to === 'fatou@exemple.sn' && /Retrait versé/.test(mail.subject))).toBe(true));
  });

  it('ne part pas deux fois pour un double clic', async () => {
    const { merchant, ride } = await soldRide();
    await toWallet(merchant, ride);
    const person = await world.people.merchant(merchant.id);
    const twice = ask({ clientKey: 'meme-formulaire' });
    await Promise.all([world.wallet.withdraw(person, 'x', twice), world.wallet.withdraw(person, 'x', twice)]);
    expect(createPayout).toHaveBeenCalledTimes(1);
    expect((await world.wallet.of(merchant.id)).balances[0].available).toBe(13_500);
  });

  it('laisse la direction décider au-delà du plafond du jour, ou d’un virement bancaire', async () => {
    const { merchant, ride } = await soldRide();
    await toWallet(merchant, ride);
    await world.settings.update({ instantLimit: 6000 });
    const person = await world.people.merchant(merchant.id);
    await world.wallet.withdraw(person, 'x', ask());
    await world.wallet.withdraw(person, 'x', ask({ amount: 2000 }));
    const view = await world.wallet.withdraw(person, 'x', ask({ amount: 1000, method: 'BANK', bankName: 'Ecobank', accountNumber: 'SN00112233' }));
    expect(createPayout).toHaveBeenCalledTimes(1);
    expect(view.payouts.map((row) => row.status).sort()).toEqual(['PAID', 'REQUESTED', 'REQUESTED']);
    expect(view.balances[0]).toMatchObject({ available: 10_500, inProgress: 3000 });
  });

  it('garde la demande quand MonéRails refuse l’envoi', async () => {
    createPayout.mockResolvedValue({ kind: 'refused', message: 'Solde insuffisant' });
    const { merchant, ride } = await soldRide();
    await toWallet(merchant, ride);
    const view = await world.wallet.withdraw(await world.people.merchant(merchant.id), 'x', ask());
    expect(view.payouts[0].status).toBe('REQUESTED');
  });

  it('verse la commission du motard, qui remet tout ce qu’il a encaissé', async () => {
    const { rider, ride } = await soldRide();
    const closing = await world.cash.settle({ kind: 'RIDER', partyId: rider.id, currency: 'XAF', rideIds: [ride.id], paid: 20_000, toWallet: true }, agent);
    expect(closing).toMatchObject({ expected: 20_000, gap: 0, walletCredit: 1050 });
    expect((await world.wallet.of(rider.id)).balances[0].available).toBe(1050);
  });

  it('n’annule plus un virement déjà retiré, et protège l’argent qui reste', async () => {
    const { merchant, ride } = await soldRide();
    const closing = await toWallet(merchant, ride);
    await expect(world.wallet.assertEmpty(merchant.id)).rejects.toThrow('Il reste de l’argent');
    await world.wallet.withdraw(await world.people.merchant(merchant.id), 'x', ask());
    await expect(world.cash.cancel(closing.id, boss)).rejects.toThrow('déjà été retiré');
    const bonus = await world.cash.transfer({ kind: 'MERCHANT', partyId: merchant.id, currency: 'XAF', amount: 1000, label: 'Geste' }, boss);
    expect((await world.wallet.of(merchant.id)).balances[0].available).toBe(14_500);
    await world.cash.cancel(bonus.id, boss);
    expect((await world.wallet.of(merchant.id)).balances[0].available).toBe(13_500);
  });

  it('interdit à un agent de gonfler un virement', async () => {
    const { merchant, ride } = await soldRide();
    await expect(toWallet(merchant, ride, { adjustment: 50_000 })).rejects.toThrow('super administrateur');
    expect(await world.cash.due('MERCHANT', merchant.id)).toHaveLength(1);
  });
});
