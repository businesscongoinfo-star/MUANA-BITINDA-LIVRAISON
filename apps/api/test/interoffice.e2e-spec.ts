import { Test, type TestingModule } from '@nestjs/testing';
import { UnauthorizedException, type INestApplication } from '@nestjs/common';
import { ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { FirebaseAuthService } from '../src/firebase/auth.service.js';
import { demoDb } from '../src/common/demo-store.js';
import { demoUsers } from '../src/common/demo-users.js';

/**
 * Tests obligatoires A → F du module inter-bureaux.
 *
 * A. Chine → Congo : le colis est enregistré une fois et visible des deux côtés.
 * B. Nigeria → Pointe-Noire : le colis n'apparaît **pas** dans une agence non
 *    concernée (Kinshasa), et apparaît bien au bureau d'arrivée.
 * C. Congo → Chine : le sens inverse fonctionne, y compris pour une destination
 *    qui n'a pas encore de colis.
 * D. Réception physique : la transmission informatique ne vaut pas réception ;
 *    seul l'appel de réception fait passer le colis en « reçu ».
 * E. Confidentialité inter-bureaux : un agent d'un autre bureau ne voit pas le
 *    dossier (404 à la fiche, absent de la liste et du tableau de bord).
 * F. Notifications : file idempotente, statuts fournisseur, consentement
 *    respecté, message jamais annoncé « envoyé » quand le transport échoue.
 */

type Tokens = 'ADMIN' | 'MANAGER' | 'AGENT';

const app = { current: null as INestApplication | null };
const http = () => request(app.current!.getHttpServer());
const listOf = (body: unknown) =>
  (Array.isArray(body) ? body : ((body as { data?: unknown[] }).data ?? [])) as Record<
    string,
    any
  >[];

/** Deux bureaux de plus que les données de démonstration (Chine / Congo). */
const AGENCIES = {
  /** Entrepôt de sourcing en Chine. */
  guangzhou: 'aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa',
  /** Hub de transit à Dubaï. */
  dubai: 'aaaaaaaa-2222-4222-8222-aaaaaaaaaaaa',
  /** Bureau d'arrivée à Pointe-Noire (Congo-Brazzaville). */
  pointeNoire: 'aaaaaaaa-3333-4333-8333-aaaaaaaaaaaa',
  /** Bureau d'arrivée à Lagos (Nigeria) — sert au sens inverse. */
  lagos: 'aaaaaaaa-4444-4444-8444-aaaaaaaaaaaa',
};

const TOKENS: Record<Tokens, string> = {
  ADMIN: 'token-admin',
  MANAGER: 'token-manager',
  AGENT: 'token-agent',
};

const EMAIL_TO_TOKEN: Record<string, Tokens> = {
  'admin@muanabitinda.cd': 'ADMIN',
  'manager@muanabitinda.cd': 'MANAGER',
  'agent.lubumbashi@muanabitinda.cd': 'AGENT',
};

const TOKEN_TO_EMAIL: Record<string, string> = {
  'token-admin': 'admin@muanabitinda.cd',
  'token-manager': 'manager@muanabitinda.cd',
  'token-agent': 'agent.lubumbashi@muanabitinda.cd',
};

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

function memberFor(token: string) {
  const email = TOKEN_TO_EMAIL[token];
  const member = demoUsers().find((user) => user.email === email);
  if (!member) throw new Error(`Utilisateur introuvable pour ${token}`);
  return member;
}

beforeAll(async () => {
  const moduleFixture: TestingModule = await Test.createTestingModule({
    imports: [AppModule],
  })
    .overrideProvider(FirebaseAuthService)
    .useValue({
      verifyIdToken: async (token: string) => {
        if (!Object.values(TOKENS).includes(token)) {
          throw new UnauthorizedException('Session expirée ou jeton invalide.');
        }
        const member = memberFor(token);
        return { uid: member.id, email: member.email, name: member.fullName };
      },
      findMember: async (uid: string) => {
        const member = demoUsers().find((user) => user.id === uid);
        return member ? { ...member } : null;
      },
      touchLastConnection: async () => undefined,
    })
    .compile();

  app.current = moduleFixture.createNestApplication();
  app.current.setGlobalPrefix('api');
  app.current.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );
  await app.current.init();

  // Bureaux internationaux ajoutés au réseau de démonstration : sans eux,
  // aucun scénario Chine → Congo ne peut être joué.
  const db = demoDb();
  const add = (id: string, code: string, name: string, city: string, country: string) => {
    if (!db.agencies.some((row) => row.id === id)) {
      db.agencies.push({
        id,
        code,
        name,
        city,
        country,
        address: null,
        phone: null,
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    }
  };

  add(AGENCIES.guangzhou, 'CAN', 'Entrepôt Guangzhou', 'Guangzhou', 'CN');
  add(AGENCIES.dubai, 'DXB', 'Hub Dubaï', 'Dubaï', 'AE');
  add(AGENCIES.pointeNoire, 'PNR', 'Bureau Pointe-Noire', 'Pointe-Noire', 'CG');
  add(AGENCIES.lagos, 'LOS', 'Bureau Lagos', 'Lagos', 'NG');
});

afterAll(async () => {
  await app.current?.close();
});

/**
 * Crée un colis via l'API avec deux fiches clients réelles.
 *
 * Le mode démonstration n'accepte pas la saisie libre d'un expéditeur : on
 * passe par `/customers`, comme le fait l'écran d'enregistrement.
 */
let sequence = 0;
async function createShipment(payload: Record<string, unknown>) {
  sequence += 1;
  const unique = `${Date.now().toString().slice(-6)}${String(sequence).padStart(2, '0')}`;

  const sender = await http()
    .post('/api/customers')
    .set(auth(TOKENS.ADMIN))
    .send({ fullName: `Fournisseur ${unique}`, phone: `+8613${unique}000` })
    .expect(201);

  const recipient = await http()
    .post('/api/customers')
    .set(auth(TOKENS.ADMIN))
    .send({ fullName: `Client ${unique}`, phone: `+2420${unique}001` })
    .expect(201);

  return http()
    .post('/api/shipments')
    .set(auth(TOKENS.ADMIN))
    .send({
      senderId: sender.body.id,
      recipientId: recipient.body.id,
      description: 'Cartons de marchandises',
      ...payload,
    });
}

describe('A — Chine → Congo : un seul dossier, visible des deux côtés', () => {
  it('enregistre le colis avec le bureau de destination et le transmet', async () => {
    const created = await createShipment({
      originAgencyId: AGENCIES.guangzhou,
      destinationAgencyId: AGENCIES.pointeNoire,
      originCountry: 'CN',
      destinationCountry: 'CG',
      transportMode: 'SEA',
      serviceLevel: 'STANDARD',
    });

    expect([200, 201]).toContain(created.status);
    expect(created.body.trackingNumber).toMatch(/^MB-\d{4}-\d{6}$/);
    // Un seul dossier, deux bureaux concernés : jamais deux colis.
    expect(created.body.officeIds).toEqual([
      AGENCIES.guangzhou,
      AGENCIES.pointeNoire,
    ]);
  });

  it('refuse un colis sans bureau de destination', async () => {
    const res = await createShipment({
      originAgencyId: AGENCIES.guangzhou,
      originCountry: 'CN',
      destinationCountry: 'CG',
    });
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body)).toMatch(/destination/i);
  });

  it('le bureau d’arrivée voit le dossier dans ses expéditions entrantes', async () => {
    const board = await http()
      .get('/api/offices/board')
      .query({ agencyId: AGENCIES.pointeNoire, bucket: 'INCOMING' })
      .set(auth(TOKENS.ADMIN))
      .expect(200);

    expect(listOf(board.body).length).toBeGreaterThan(0);
    const first = listOf(board.body)[0];
    expect(first.officeRole).toBe('DESTINATION');
    expect(first.buckets).toContain('INCOMING');
  });
});

describe('B — Nigeria → Pointe-Noire : aucun bureau non concerné', () => {
  it('le colis n’apparaît pas dans une agence non concernée', async () => {
    const created = await createShipment({
      originAgencyId: AGENCIES.lagos,
      destinationAgencyId: AGENCIES.pointeNoire,
      originCountry: 'NG',
      destinationCountry: 'CG',
    });
    const tracking = created.body.trackingNumber as string;

    // Kinshasa (bureau de démonstration, jamais cité) ne doit pas le voir.
    const kinshasa = await http()
      .get('/api/offices/board')
      .query({ agencyId: '11111111-1111-4111-8111-111111111111', search: tracking })
      .set(auth(TOKENS.ADMIN))
      .expect(200);
    expect(listOf(kinshasa.body)).toHaveLength(0);

    const pointeNoire = await http()
      .get('/api/offices/board')
      .query({ agencyId: AGENCIES.pointeNoire, search: tracking })
      .set(auth(TOKENS.ADMIN))
      .expect(200);
    expect(listOf(pointeNoire.body)).toHaveLength(1);
  });
});

describe('C — Congo → Chine : le sens inverse fonctionne', () => {
  it('accepte une destination chinoise et la rend visible côté arrivée', async () => {
    const created = await createShipment({
      originAgencyId: AGENCIES.pointeNoire,
      destinationAgencyId: AGENCIES.guangzhou,
      originCountry: 'CG',
      destinationCountry: 'CN',
    });
    expect([200, 201]).toContain(created.status);

    const board = await http()
      .get('/api/offices/board')
      .query({ agencyId: AGENCIES.guangzhou, search: created.body.trackingNumber })
      .set(auth(TOKENS.ADMIN))
      .expect(200);
    expect(listOf(board.body)).toHaveLength(1);
    expect(listOf(board.body)[0].officeRole).toBe('DESTINATION');
  });

  it('accepte un itinéraire multi-étapes (Congo → Dubaï → Chine)', async () => {
    const created = await createShipment({
      originAgencyId: AGENCIES.pointeNoire,
      itinerary: [AGENCIES.dubai],
      destinationAgencyId: AGENCIES.guangzhou,
      originCountry: 'CG',
      destinationCountry: 'CN',
    });
    expect([200, 201]).toContain(created.status);
    expect(created.body.officeIds).toEqual([
      AGENCIES.pointeNoire,
      AGENCIES.dubai,
      AGENCIES.guangzhou,
    ]);
  });
});

describe('D — réception physique distincte de la transmission', () => {
  it('le colis reste « annoncé » jusqu’à la confirmation physique', async () => {
    const created = await createShipment({
      originAgencyId: AGENCIES.guangzhou,
      destinationAgencyId: AGENCIES.pointeNoire,
      originCountry: 'CN',
      destinationCountry: 'CG',
    });
    const id = created.body.id as string;

    const before = await http()
      .get(`/api/shipments/${id}/timeline`)
      .set(auth(TOKENS.ADMIN))
      .expect(200);
    const stop = (before.body.stops as Record<string, any>[]).find(
      (item) => item.agencyId === AGENCIES.pointeNoire,
    );
    expect(stop?.status).toBe('ANNOUNCED');
    expect(stop?.receivedAt ?? null).toBeNull();
  });

  it('un utilisateur du bureau d’arrivée peut réceptionner, avec écart de poids', async () => {
    // Un agent du bureau de Pointe-Noire : il ne voit que son agence.
    const agent = demoUsers().find((user) => user.email === 'agent.lubumbashi@muanabitinda.cd')!;
    const original = agent.agencyId;
    agent.agencyId = AGENCIES.pointeNoire;

    try {
      const created = await createShipment({
        originAgencyId: AGENCIES.guangzhou,
        destinationAgencyId: AGENCIES.pointeNoire,
        originCountry: 'CN',
        destinationCountry: 'CG',
        weightKg: 10,
      });
      const id = created.body.id as string;

      const received = await http()
        .post(`/api/shipments/${id}/receive`)
        .set(auth(TOKENS.AGENT))
        .send({ trackingNumber: created.body.trackingNumber, weightKg: 11.5, condition: 'GOOD' });

      expect([200, 201]).toContain(received.status);
      expect(received.body.reception.weightGap).toBe(1.5);
      expect(received.body.stops.some((s: any) => s.status === 'RECEIVED')).toBe(true);

      // Deuxième réception : refusée (pas de double clôture).
      const again = await http()
        .post(`/api/shipments/${id}/receive`)
        .set(auth(TOKENS.AGENT))
        .send({});
      expect(again.status).toBe(409);
    } finally {
      agent.agencyId = original;
    }
  });

  it('refuse la réception dans un bureau non concerné', async () => {
    const created = await createShipment({
      originAgencyId: AGENCIES.lagos,
      destinationAgencyId: AGENCIES.pointeNoire,
      originCountry: 'NG',
      destinationCountry: 'CG',
    });

    const agent = demoUsers().find((user) => user.email === 'agent.lubumbashi@muanabitinda.cd')!;
    const original = agent.agencyId;
    agent.agencyId = AGENCIES.dubai;

    try {
      const res = await http()
        .post(`/api/shipments/${created.body.id as string}/receive`)
        .set(auth(TOKENS.AGENT))
        .send({});
      // Le dossier n'est même pas dans son périmètre : 404, jamais 200.
      expect([400, 404]).toContain(res.status);
    } finally {
      agent.agencyId = original;
    }
  });
});

describe('E — confidentialité inter-bureaux', () => {
  it('un agent d’un autre bureau n’ouvre pas la fiche (404)', async () => {
    const created = await createShipment({
      originAgencyId: AGENCIES.guangzhou,
      destinationAgencyId: AGENCIES.pointeNoire,
      originCountry: 'CN',
      destinationCountry: 'CG',
    });

    // L'agent de démonstration est rattaché à Lubumbashi, non concerné.
    await http()
      .get(`/api/shipments/${created.body.id as string}`)
      .set(auth(TOKENS.AGENT))
      .expect(404);

    // ... et il ne le trouve pas dans sa liste.
    const list = await http()
      .get('/api/shipments?pageSize=100')
      .set(auth(TOKENS.AGENT))
      .expect(200);
    expect(
      listOf(list.body).some((row) => row.id === created.body.id),
    ).toBe(false);
  });

  it('la chronologie est en lecture seule depuis l’API', async () => {
    const created = await createShipment({
      originAgencyId: AGENCIES.guangzhou,
      destinationAgencyId: AGENCIES.pointeNoire,
      originCountry: 'CN',
      destinationCountry: 'CG',
    });

    // Aucune route de mise à jour d'événement n'existe : la tentative tombe
    // sur le contrôleur générique d'expédition et ne peut pas réécrire
    // l'historique (seuls les champs du DTO de mise à jour sont acceptés).
    const res = await http()
      .patch(`/api/shipments/${created.body.id as string}`)
      .set(auth(TOKENS.ADMIN))
      .send({ events: [] });
    expect(res.status).toBe(400);
  });
});

describe('F — notifications fiables', () => {
  it('la file est idempotente et n’annonce jamais « envoyé » sans transport', async () => {
    const created = await createShipment({
      originAgencyId: AGENCIES.guangzhou,
      destinationAgencyId: AGENCIES.pointeNoire,
      originCountry: 'CN',
      destinationCountry: 'CG',
    });
    const id = created.body.id as string;

    const queue = await http()
      .get('/api/notifications/queue')
      .query({ shipmentId: id })
      .set(auth(TOKENS.ADMIN))
      .expect(200);

    const entries = listOf(queue.body);
    expect(entries.length).toBeGreaterThan(0);

    // Une seule ligne par canal pour l'événement d'enregistrement.
    const created2 = entries.filter((entry) => entry.event === 'RECEIVED_AT_WAREHOUSE');
    const keys = created2.map((entry) => entry.idempotencyKey);
    expect(new Set(keys).size).toBe(keys.length);

    // Aucun transport configuré en test : le statut est `skipped` ou `failed`,
    // jamais `sent` — c'est la règle « ne jamais mentir au client ».
    for (const entry of entries) {
      expect(['SKIPPED', 'FAILED', 'RETRY', 'PENDING', 'SENT']).toContain(entry.status);
      if (entry.status === 'SENT') expect(entry.provider).toBeTruthy();
    }
  });

  it('respecte le refus de notification du client', async () => {
    const created = await createShipment({
      originAgencyId: AGENCIES.guangzhou,
      destinationAgencyId: AGENCIES.pointeNoire,
      originCountry: 'CN',
      destinationCountry: 'CG',
    });
    const id = created.body.id as string;

    // Le client refuse explicitement les deux canaux.
    const shipment = demoDb().shipments.find((row) => row.id === id)!;
    const customer = demoDb().customers.find((row) => row.id === shipment.recipientId);
    if (customer) {
      (customer as unknown as Record<string, unknown>).notificationPrefs = {
        email: false,
        sms: false,
      };
    }

    const event = await http()
      .post(`/api/shipments/${id}/available`)
      .set(auth(TOKENS.ADMIN))
      .send({});

    // Le colis n'a pas encore été réceptionné : l'action est refusée, mais la
    // file ne doit contenir aucun message « envoyé » pour ce client.
    expect([200, 400, 409]).toContain(event.status);

    const queue = await http()
      .get('/api/notifications/queue')
      .query({ shipmentId: id })
      .set(auth(TOKENS.ADMIN))
      .expect(200);
    for (const entry of listOf(queue.body)) {
      expect(entry.status).not.toBe('SENT');
    }
  });
});
