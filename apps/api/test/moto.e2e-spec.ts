import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { resetRateLimits } from '../src/common/rate-limit.interceptor.js';
import { FirebaseAuthService } from '../src/firebase/auth.service.js';
import { FirestoreService } from '../src/firebase/firestore.service.js';
import { MapService } from '../src/moto/map.service.js';
import { asFirestoreService, createFakeFirestore } from '../src/test/fake-firestore.js';

/** Qui entre où : l'équipe, un motard, un e-commerçant, un visiteur. */

let app: INestApplication;
const http = () => request(app.getHttpServer());
const as = (uid: string) => ({ authorization: `Bearer ${uid}` });
const STAFF: Record<string, string> = { direction: 'SUPER_ADMIN', gerant: 'MANAGER', livreur: 'COURIER', kinshasa: 'MOTO_MANAGER' };
const person = { phone: '+242061234567', active: true, zoneId: null, createdAt: new Date(), updatedAt: new Date() };
const ZONE = {
  name: 'Brazzaville', country: 'CG', currency: 'XAF', active: true, depotAddress: 'Agence centrale', depotLat: -4.2634, depotLng: 15.2429, radiusKm: 20,
  tiers: [{ upToKm: 5, price: 1000 }], extraPerKm: 200, mediumFee: 0, largeFee: 0, expressFee: 0, nightPercent: 0, nightFrom: 0, nightTo: 0, roundTo: 50,
};
const stop = (lat: number, lng: number) => ({ address: 'Rue 1', lat, lng, contactName: 'Awa', contactPhone: '+242061112233' });
const ORDER = {
  name: 'Awa Mbemba', phone: '+242061112233', pickup: stop(-4.2634, 15.2429), dropoff: stop(-4.2734, 15.2529),
  description: 'Documents', size: 'SMALL', express: false, payer: 'SENDER', expectedPrice: 1000,
};

beforeAll(async () => {
  const fake = createFakeFirestore({
    // Sans membre réel, le premier compte connecté deviendrait administrateur.
    users: [{ id: 'direction', uid: 'direction', email: 'direction@exemple.cg', role: 'SUPER_ADMIN' }],
    moto_riders: [{ ...person, id: 'r1', uid: 'motard', name: 'Moïse', email: 'm@exemple.cg', percent: null, available: false, position: null }],
    moto_merchants: [{ ...person, id: 'b1', uid: 'marchand', name: 'Mode', contactName: 'Fatou', email: 'f@exemple.sn', flatFee: 1500, feePayer: 'MERCHANT', closing: false, closingFee: 0 }],
  });
  const fixture = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(FirestoreService)
    .useValue(asFirestoreService(fake))
    .overrideProvider(FirebaseAuthService)
    .useValue({
      verifyIdToken: async (uid: string) => ({ uid, auth_time: 1 }),
      findMember: async (uid: string) => (STAFF[uid] ? { id: uid, role: STAFF[uid], fullName: uid, ...(uid === 'kinshasa' ? { motoAreas: { countries: ['CD'], zoneIds: [] } } : {}) } : null),
      touchLastConnection: async () => undefined,
    })
    .compile();
  const map = fixture.get(MapService);
  map.route = async (from, to) => map.estimate(from, to);
  app = fixture.createNestApplication();
  app.setGlobalPrefix('api');
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  await app.init();
  resetRateLimits();
});

afterAll(async () => {
  await app?.close();
});

describe('livraison à moto', () => {
  it('ferme les écrans de l’équipe à tous les autres', async () => {
    for (const path of ['overview', 'rides', 'riders', 'fleet', 'merchants', 'due', 'settlements', 'settings']) {
      await http().get(`/api/moto/team/${path}`).expect(401);
      for (const uid of ['inconnu', 'motard', 'marchand', 'livreur']) {
        await http().get(`/api/moto/team/${path}`).set(as(uid)).expect(403);
      }
      await http().get(`/api/moto/team/${path}`).set(as('gerant')).expect(200);
    }
  });

  it('réserve grilles, commissions et comptes au super administrateur', async () => {
    const rider = { name: 'Paul', phone: '+242061234568', email: 'p@exemple.cg' };
    await http().post('/api/moto/team/zones').set(as('gerant')).send(ZONE).expect(403);
    await http().patch('/api/moto/team/settings').set(as('gerant')).send({ riderPercent: 90 }).expect(403);
    await http().post('/api/moto/team/riders').set(as('gerant')).send(rider).expect(403);
    await http().post('/api/moto/team/transfers').set(as('gerant')).send({ kind: 'RIDER', partyId: 'r1', currency: 'XAF', amount: 5000, label: 'Prime' }).expect(403);
    await http().patch('/api/moto/team/settings').set(as('direction')).send({ riderPercent: 120 }).expect(400);
    await http().patch('/api/moto/team/settings').set(as('direction')).send({ riderPercent: 75 }).expect(200);
    await http().post('/api/moto/team/zones').set(as('direction')).send({ ...ZONE, tiers: [] }).expect(400);
    await http().post('/api/moto/team/zones').set(as('direction')).send(ZONE).expect(201);
  });

  it('commande, confie, livre et clôture d’un bout à l’autre', async () => {
    const quote = await http().post('/api/moto/quote').send({ pickup: { lat: -4.2634, lng: 15.2429 }, dropoff: { lat: -4.2734, lng: 15.2529 }, size: 'SMALL', express: false }).expect(200);
    expect(quote.body).toMatchObject({ price: 1000, currency: 'XAF', zoneName: 'Brazzaville' });
    await http().post('/api/moto/orders').send({ ...ORDER, price: 1 }).expect(400);
    await http().post('/api/moto/orders').send({ ...ORDER, phone: 'abc' }).expect(400);
    const { body: placed } = await http().post('/api/moto/orders').send(ORDER).expect(201);
    const key = new URL(`http://x${placed.trackingPath}`).searchParams.get('cle')!;
    await http().post('/api/moto/track').send({ reference: placed.reference, key: '9999' }).expect(404);
    expect((await http().post('/api/moto/track').send({ reference: placed.reference, key }).expect(200)).body.status).toBe('NEW');

    const { body: rides } = await http().get('/api/moto/team/rides?open=1').set(as('gerant')).expect(200);
    expect(rides).toHaveLength(1);
    const id = rides[0].id;
    await http().get(`/api/moto/rider/rides/${id}`).set(as('motard')).expect(404);
    await http().post(`/api/moto/team/rides/${id}/assign`).set(as('gerant')).send({ riderId: 'r1' }).expect(200);

    const { body: home } = await http().get('/api/moto/rider').set(as('motard')).expect(200);
    expect(home.inHand[0]).toMatchObject({ reference: placed.reference, earning: 750, toCollect: 1000, percent: 75 });
    await http().get('/api/moto/rider').set(as('marchand')).expect(403);
    await http().get('/api/moto/merchant/fleet').set(as('motard')).expect(403);
    // Aucun colis en route pour lui : aucun motard à lui montrer.
    expect((await http().get('/api/moto/merchant/fleet').set(as('marchand')).expect(200)).body).toEqual([]);
    await http().post(`/api/moto/rider/rides/${id}/status`).set(as('motard')).send({ status: 'CANCELLED' }).expect(400);
    await http().post(`/api/moto/rider/rides/${id}/status`).set(as('motard')).send({ status: 'PICKED_UP' }).expect(200);
    await http().post('/api/moto/rider/position').set(as('motard')).send({ lat: -4.268, lng: 15.247 }).expect(200);
    const live = (await http().post('/api/moto/track').send({ reference: placed.reference, key }).expect(200)).body;
    expect(live).toMatchObject({ status: 'PICKED_UP', live: { lat: -4.268, lng: 15.247 }, rider: { name: 'Moïse' } });
    await http().post(`/api/moto/rider/rides/${id}/status`).set(as('motard')).send({ status: 'DELIVERED' }).expect(200);

    const { body: due } = await http().get('/api/moto/team/due').set(as('gerant')).expect(200);
    expect(due.riders[0]).toMatchObject({ expected: 250 });
    const { body: closing } = await http().post('/api/moto/team/settlements').set(as('gerant')).send({ kind: 'RIDER', partyId: 'r1', currency: 'XAF', rideIds: [id], paid: 250 }).expect(201);
    expect(closing).toMatchObject({ gap: 0 });
    await http().post(`/api/moto/team/settlements/${closing.id}/cancel`).set(as('gerant')).expect(403);
    const { body: paid } = await http().get('/api/moto/rider/settlements').set(as('motard')).expect(200);
    expect(paid).toHaveLength(1);
  });

  it('l’e-commerçant suit et demande ses livraisons, sans fixer le prix', async () => {
    const wanted = { dropoff: ORDER.dropoff, description: 'Robe', size: 'SMALL', express: false, goodsAmount: 15000, price: 1, merchantId: 'autre' };
    const { body } = await http().post('/api/moto/merchant/rides').set(as('marchand')).send(wanted).expect(201);
    expect(body).toMatchObject({ status: 'NEW', price: 1500, merchantName: 'Mode' });
    const { body: home } = await http().get('/api/moto/merchant').set(as('marchand')).expect(200);
    expect(home).toMatchObject({ counts: { waiting: 1 }, merchant: { name: 'Mode' } });
    await http().get('/api/moto/merchant').set(as('motard')).expect(403);
    expect((await http().get('/api/moto/me').set(as('marchand')).expect(200)).body).toEqual({ rider: null, merchant: { name: 'Mode', active: true } });
  });

  it('n’ouvre chaque portefeuille qu’à son titulaire', async () => {
    await http().get('/api/moto/merchant/wallet').expect(401);
    await http().get('/api/moto/merchant/wallet').set(as('motard')).expect(403);
    await http().get('/api/moto/rider/wallet').set(as('marchand')).expect(403);
    await http().post('/api/moto/team/transfers').set(as('direction')).send({ kind: 'MERCHANT', partyId: 'b1', currency: 'XAF', amount: 5000, label: 'Avance' }).expect(201);
    const { body } = await http().get('/api/moto/merchant/wallet').set(as('marchand')).expect(200);
    expect(body).toMatchObject({ balances: [{ currency: 'XAF', available: 5000 }], credits: [{ amount: 5000, label: 'Avance' }] });
    const ask = { amount: 9000, method: 'BANK', bankName: 'Ecobank', accountNumber: 'SN001122', recipientName: 'Fatou', clientKey: 'formulaire-1' };
    await http().post('/api/moto/merchant/wallet/payouts').set(as('marchand')).send(ask).expect(400);
    const { body: after } = await http().post('/api/moto/merchant/wallet/payouts').set(as('marchand')).send({ ...ask, amount: 4000 }).expect(200);
    expect(after.balances[0]).toMatchObject({ available: 1000, inProgress: 4000 });
  });

  it('tient un responsable dans ses villes, et réserve les nominations à la direction', async () => {
    const team = (path: string) => `/api/moto/team/${path}`;
    const KIN = { ...ZONE, name: 'Kinshasa', country: 'CD', currency: 'CDF', depotLat: -4.325, depotLng: 15.322 };
    const { body: settings } = await http().post(team('zones')).set(as('direction')).send(KIN).expect(201);
    const cityId = (name: string) => settings.zones.find((zone: { name: string }) => zone.name === name).id as string;
    for (const uid of ['gerant', 'kinshasa', 'livreur']) {
      await http().post(team('managers')).set(as(uid)).send({ fullName: 'Ami', email: 'ami@exemple.cd', countries: ['CD'], zoneIds: [] }).expect(403);
      await http().get(team('managers/candidates')).set(as(uid)).expect(403);
      await http().delete(team('managers/x')).set(as(uid)).expect(403);
    }

    const add = (zone: string, uid = 'direction') =>
      http().post(team('rides')).set(as(uid)).send({ zoneId: cityId(zone), pickup: stop(-4.325, 15.322), dropoff: { address: 'Rue 2', contactName: 'Jean', contactPhone: '+243810000000' }, description: 'Colis', size: 'SMALL', express: false, payer: 'SENDER' });
    const { body: brazza } = await add('Brazzaville').expect(201);
    const { body: kin } = await add('Kinshasa').expect(201);
    await add('Brazzaville', 'kinshasa').expect(403);
    await add('Kinshasa', 'kinshasa').expect(201);

    const { body: mine } = await http().get(team('rides')).set(as('kinshasa')).expect(200);
    expect(new Set(mine.map((ride: { zoneName: string }) => ride.zoneName))).toEqual(new Set(['Kinshasa']));
    await http().get(team(`rides/${kin.id}`)).set(as('kinshasa')).expect(200);
    await http().get(team(`rides/${brazza.id}`)).set(as('kinshasa')).expect(404);
    await http().post(team(`rides/${brazza.id}/status`)).set(as('kinshasa')).send({ status: 'ACCEPTED' }).expect(404);
    await http().post(team(`rides/${brazza.id}/assign`)).set(as('kinshasa')).send({ riderId: 'r1' }).expect(404);
    // Le motard et l'e-commerçant de la maison n'ont pas de ville : la direction seule les voit.
    expect((await http().get(team('riders')).set(as('kinshasa')).expect(200)).body).toEqual([]);
    expect((await http().get(team('merchants')).set(as('kinshasa')).expect(200)).body).toEqual([]);
    expect((await http().get(team('fleet')).set(as('kinshasa')).expect(200)).body).toEqual([]);
    for (const path of ['merchants/b1', 'merchants/b1/products', 'merchants/b1/movements', 'wallets/b1']) {
      await http().get(team(path)).set(as('kinshasa')).expect(404);
    }
    await http().post(team(`rides/${kin.id}/assign`)).set(as('kinshasa')).send({ riderId: 'r1' }).expect(403);
    await http().post(team('settlements')).set(as('kinshasa')).send({ kind: 'RIDER', partyId: 'r1', currency: 'XAF', rideIds: [brazza.id], paid: 0 }).expect(404);
    expect((await http().get(team('due')).set(as('kinshasa')).expect(200)).body).toEqual({ riders: [], merchants: [] });
    expect((await http().get(team('settings')).set(as('kinshasa')).expect(200)).body.zones).toHaveLength(1);
    expect((await http().get(team('overview')).set(as('kinshasa')).expect(200)).body.counts.total).toBe(2);
    const { body: network } = await http().get(team('network')).set(as('kinshasa')).expect(200);
    expect(network.map((country: { code: string }) => country.code)).toEqual(['CD']);
    // Ce compte ne donne accès à rien d'autre.
    await http().get('/api/shipments').set(as('kinshasa')).expect((answer) => {
      if (answer.status === 200 && answer.body.data.length > 0) throw new Error('colis visibles');
    });
    await http().get('/api/moto/coverage').expect(200);
  });

  it('refuse une période insensée', async () => {
    await http().get('/api/moto/team/overview?from=2027-02-01&to=2027-01-01').set(as('gerant')).expect(400);
    await http().get('/api/moto/team/overview?from=2020-01-01&to=2027-01-01').set(as('gerant')).expect(400);
  });
});
