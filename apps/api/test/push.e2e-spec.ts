import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { demoDb } from '../src/common/demo-store.js';
import { resetRateLimits } from '../src/common/rate-limit.interceptor.js';
import { FirebaseAuthService } from '../src/firebase/auth.service.js';
import { FirestoreService } from '../src/firebase/firestore.service.js';
import { PushService } from '../src/notifications/push.service.js';
import { supportRequestAlert } from '../src/notifications/push-texts.js';
import { phone, RecordedPush } from '../src/test/push-stub.js';

/** Les routes d'alerte, application entière montée ; seul le réseau est remplacé. */

let app: INestApplication;
let push: RecordedPush;
let tracking: string;
const http = () => request(app.getHttpServer());

beforeAll(async () => {
  const fixture = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PushService)
    .useFactory({
      factory: (firestore) => new RecordedPush(firestore),
      inject: [FirestoreService],
    })
    .overrideProvider(FirebaseAuthService)
    .useValue({
      verifyIdToken: async (uid: string) => ({ uid, auth_time: 1 }),
      // Une direction à double authentification, qui n'a pas encore donné son code.
      findMember: async (uid: string) =>
        uid === 'direction'
          ? { id: 'm1', role: 'SUPER_ADMIN', twoFactorEnabled: true }
          : null,
      touchLastConnection: async () => undefined,
    })
    .compile();
  app = fixture.createNestApplication();
  app.setGlobalPrefix('api');
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  await app.init();
  push = app.get(PushService);
  tracking = demoDb().shipments[0].trackingNumber;
  resetRateLimits();
});

afterAll(async () => {
  await app?.close();
});

describe('alertes sur téléphone', () => {
  it('suit un colis sans compte, puis arrête', async () => {
    const { subscription } = phone('e2e');
    const { endpoint } = subscription;
    const state = { endpoint, trackingNumber: tracking };
    expect(
      (await http().get('/api/push/key').expect(200)).body.key,
    ).toHaveLength(87);

    await http()
      .post('/api/push/parcel')
      .send({ subscription, locale: 'pt', trackingNumber: tracking })
      .expect(200, { active: true, delivered: true });
    expect(push.take()[0].payload.body).toContain('Alertas ativados');

    await http()
      .post('/api/push/parcel/status')
      .send(state)
      .expect(200, { active: true });
    await http()
      .post('/api/push/parcel/remove')
      .send(state)
      .expect(200, { active: false });
    await http()
      .post('/api/push/parcel/status')
      .send(state)
      .expect(200, { active: false });
  });

  it('refuse un numéro inconnu, une adresse étrangère et des clés fausses', async () => {
    const { subscription } = phone('refus');
    const follow = (body: object) =>
      http()
        .post('/api/push/parcel')
        .send({ subscription, trackingNumber: tracking, ...body });
    await follow({ trackingNumber: 'MB-1999-000000' }).expect(404);
    await follow({
      subscription: { ...subscription, endpoint: 'https://exemple.test/x' },
    }).expect(400);
    await follow({
      subscription: { ...subscription, keys: { p256dh: 'x', auth: 'y' } },
    }).expect(400);
    await follow({ subscription: { endpoint: subscription.endpoint } }).expect(
      400,
    );
    await follow({ subscription: undefined }).expect(400);
    await http().post('/api/push/rotate').send({ previous: 'x' }).expect(400);
    expect(push.take()).toEqual([]);
  });

  it('réserve les alertes d’un compte à son titulaire', async () => {
    const { subscription } = phone('compte');
    const { endpoint } = subscription;
    const as = (uid: string) => ({ Authorization: `Bearer ${uid}` });
    await http().post('/api/push/account').send({ subscription }).expect(401);
    await http()
      .post('/api/push/account')
      .set(as('marie'))
      .send({ subscription, locale: 'fr' })
      .expect(200, { active: true, delivered: true });
    await http()
      .post('/api/push/test')
      .set(as('marie'))
      .send({ endpoint })
      .expect(200);
    await http()
      .post('/api/push/test')
      .set(as('paul'))
      .send({ endpoint })
      .expect(404);
    await http()
      .post('/api/push/account/status')
      .set(as('marie'))
      .send({ endpoint })
      .expect(200, { active: true });
    await http()
      .post('/api/push/account/remove')
      .send({ endpoint })
      .expect(200);
    await http()
      .post('/api/push/account/status')
      .set(as('marie'))
      .send({ endpoint })
      .expect(200, { active: false });
  });
  it('sans code de sécurité, la direction ne reçoit pas les alertes de l’équipe', async () => {
    const { subscription } = phone('direction');
    await http()
      .post('/api/push/account')
      .set({ Authorization: 'Bearer direction' })
      .send({ subscription })
      .expect(200);
    push.take();
    await push.toTeam('support.manage', supportRequestAlert('SUP-1'));
    expect(push.take()).toEqual([]);
  });
});
