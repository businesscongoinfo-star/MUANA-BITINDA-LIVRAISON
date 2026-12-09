import { Test, type TestingModule } from '@nestjs/testing';
import { UnauthorizedException, ValidationPipe } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { describe, expect, it, beforeAll, afterAll } from 'vitest';
import { AppModule } from './../src/app.module.js';
import { FirebaseAuthService } from './../src/firebase/auth.service.js';
import { demoUsers } from './../src/common/demo-users.js';
import { demoDb } from './../src/common/demo-store.js';

/**
 * « Supprimer » veut dire supprimer.
 *
 * Une agence, un membre, un client peuvent être effacés pour de bon — mais
 * seulement quand aucune expédition ne les cite. Sinon l'API répond 409 et
 * l'écran propose la fermeture (agence) ou la suspension (compte), qui coupent
 * l'usage sans rendre anonymes les reçus et la chronologie des colis.
 *
 * Ce fichier verrouille les deux moitiés de la règle : la fiche quitte
 * réellement la liste et la base quand rien ne la cite ; la suppression est
 * refusée quand un colis la référence.
 */
const TOKENS = { ADMIN: 'token-admin', MANAGER: 'token-manager' } as const;

const EMAIL_TO_TOKEN: Record<string, string> = {
  'admin@muanabitinda.cd': TOKENS.ADMIN,
  'manager@muanabitinda.cd': TOKENS.MANAGER,
};

const app = { current: null as INestApplication | null };
const http = () => request(app.current!.getHttpServer());
const auth = (role: keyof typeof TOKENS) => ({
  Authorization: `Bearer ${TOKENS[role]}`,
});

/** Nettoyage : on remet le jeu de démonstration dans son état d'origine. */
const undo: (() => void)[] = [];

beforeAll(async () => {
  const moduleFixture: TestingModule = await Test.createTestingModule({
    imports: [AppModule],
  })
    .overrideProvider(FirebaseAuthService)
    .useValue({
      verifyIdToken: async (token: string) => {
        const email = Object.entries(EMAIL_TO_TOKEN).find(
          ([, value]) => value === token,
        )?.[0];
        const member = demoUsers().find((user) => user.email === email);
        if (!member) throw new UnauthorizedException('jeton invalide');
        return { uid: member.id, email: member.email, name: member.fullName };
      },
      findMember: async (uid: string) =>
        demoUsers().find((user) => user.id === uid) ?? null,
      touchLastConnection: async () => undefined,
    })
    .compile();

  const instance = moduleFixture.createNestApplication();
  instance.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: false },
    }),
  );
  instance.setGlobalPrefix('api', { exclude: ['health'] });
  await instance.init();
  app.current = instance;
});

afterAll(async () => {
  for (const restore of undo.reverse()) restore();
  await app.current?.close();
});

describe('membres de l’équipe', () => {
  it('efface un membre qui n’a traité aucun colis', async () => {
    const created = await http()
      .post('/api/users')
      .set(auth('ADMIN'))
      .send({
        email: 'stagiaire.a.supprimer@muanabitinda.cd',
        fullName: 'Stagiaire À Supprimer',
        role: 'AGENT',
        countries: ['CD'],
        permissions: [],
      })
      .expect(201);

    const id = created.body.id as string;

    await http().delete(`/api/users/${id}`).set(auth('ADMIN')).expect(204);

    // La fiche a quitté la liste, et la base.
    const list = await http()
      .get('/api/users?pageSize=100')
      .set(auth('ADMIN'))
      .expect(200);
    expect(
      (list.body.data ?? []).some((row: { id: string }) => row.id === id),
    ).toBe(false);
    expect(demoUsers().some((user) => user.id === id)).toBe(false);
  });

  it('refuse de supprimer un membre cité par un colis', async () => {
    const created = await http()
      .post('/api/users')
      .set(auth('ADMIN'))
      .send({
        email: 'agent.cite@muanabitinda.cd',
        fullName: 'Agent Cité Par Un Colis',
        role: 'AGENT',
        countries: ['CD'],
        permissions: [],
      })
      .expect(201);

    const id = created.body.id as string;

    // Une expédition de démonstration le référence comme enregistreur. C'est
    // exactement ce que produit un colis saisi au guichet.
    const db = demoDb();
    const fake = {
      id: `ship-test-${id}`,
      trackingNumber: 'NTP-TEST-CITE',
      createdById: id,
      courierId: null,
    } as unknown as (typeof db.shipments)[number];
    db.shipments.push(fake);
    undo.push(() => {
      const index = db.shipments.findIndex((row) => row.id === fake.id);
      if (index !== -1) db.shipments.splice(index, 1);
      const userIndex = demoUsers().findIndex((user) => user.id === id);
      if (userIndex !== -1) demoUsers().splice(userIndex, 1);
    });

    const res = await http()
      .delete(`/api/users/${id}`)
      .set(auth('ADMIN'));

    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/ne peut pas être effacé/i);

    // La fiche est toujours listée : rien n'a été effacé.
    const after = await http()
      .get('/api/users?pageSize=100')
      .set(auth('ADMIN'))
      .expect(200);
    expect(
      (after.body.data ?? []).some((row: { id: string }) => row.id === id),
    ).toBe(true);
  });
});

describe('agences', () => {
  it('efface une agence sans colis et détache ses membres', async () => {
    const created = await http()
      .post('/api/agencies')
      .set(auth('ADMIN'))
      .send({
        code: 'TST',
        name: 'Agence de test à supprimer',
        country: 'CD',
        city: 'Kinshasa',
        address: 'Rue de test',
      })
      .expect(201);

    const id = created.body.id as string;
    undo.push(() => {
      const index = demoDb().agencies.findIndex((agency) => agency.id === id);
      if (index !== -1) demoDb().agencies.splice(index, 1);
    });

    // Un membre rattaché perd son affectation, pas son compte.
    const member = demoUsers().find(
      (user) => user.email === 'agent.lubumbashi@muanabitinda.cd',
    )!;
    const previousAgency = member.agencyId;
    member.agencyId = id;

    await http().delete(`/api/agencies/${id}`).set(auth('ADMIN')).expect(204);

    expect(demoDb().agencies.some((agency) => agency.id === id)).toBe(false);
    expect(member.agencyId).toBeNull();
    member.agencyId = previousAgency;

    const list = await http()
      .get('/api/agencies?pageSize=100')
      .set(auth('ADMIN'))
      .expect(200);
    expect(
      (list.body.data ?? []).some((row: { id: string }) => row.id === id),
    ).toBe(false);
  });

  it('refuse de supprimer une agence citée par un colis', async () => {
    const created = await http()
      .post('/api/agencies')
      .set(auth('ADMIN'))
      .send({
        code: 'TST2',
        name: 'Agence citée par un colis',
        country: 'CD',
        city: 'Lubumbashi',
        address: 'Avenue de test',
      })
      .expect(201);

    const id = created.body.id as string;

    const db = demoDb();
    const fake = {
      id: `ship-agency-${id}`,
      trackingNumber: 'NTP-TEST-AGENCE',
      originAgencyId: id,
      destinationAgencyId: null,
    } as unknown as (typeof db.shipments)[number];
    db.shipments.push(fake);
    undo.push(() => {
      const index = db.shipments.findIndex((row) => row.id === fake.id);
      if (index !== -1) db.shipments.splice(index, 1);
      const agencyIndex = demoDb().agencies.findIndex((a) => a.id === id);
      if (agencyIndex !== -1) demoDb().agencies.splice(agencyIndex, 1);
    });

    const res = await http()
      .delete(`/api/agencies/${id}`)
      .set(auth('ADMIN'));

    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/colis/i);
    expect(demoDb().agencies.some((agency) => agency.id === id)).toBe(true);
  });
});
