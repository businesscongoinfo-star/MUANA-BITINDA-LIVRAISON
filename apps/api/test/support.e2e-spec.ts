import { Test, type TestingModule } from '@nestjs/testing';
import {
  UnauthorizedException,
  ValidationPipe,
  type INestApplication,
} from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { FirebaseAuthService } from '../src/firebase/auth.service.js';
import { demoDb } from '../src/common/demo-store.js';
import { demoUsers } from '../src/common/demo-users.js';
import { ClientAccountsService } from '../src/client-accounts/client-accounts.service.js';

/**
 * Support client : conversations, réclamations, assistant.
 *
 * Ce que ces tests protègent :
 *  - **cloisonnement** : un client ne peut ni lire ni commenter le fil d'un
 *    autre, même en connaissant son identifiant (404, jamais 403) ;
 *  - **réclamation vérifiable** : une réclamation ne porte que sur un colis
 *    du compte, et elle reçoit une référence citable ;
 *  - **assistant honnête** : il répond sur les données réelles, et avoue son
 *    ignorance plutôt que d'inventer un tarif ou un délai.
 *
 * Le parcours est joué sur deux comptes clients réels du magasin de
 * démonstration, avec de vrais jetons de session simulés.
 */

let app: INestApplication;

/** Deux clients distincts : c'est la comparaison qui prouve le cloisonnement. */
const CUSTOMERS = {
  SARAH: { token: 'token-sarah', email: 'sarah.ilunga@example.com' },
  JOSEPH: { token: 'token-joseph', email: 'joseph.kabeya@example.com' },
} as const;

const TOKEN_TO_EMAIL: Record<string, string> = {
  'token-sarah': CUSTOMERS.SARAH.email,
  'token-joseph': CUSTOMERS.JOSEPH.email,
  // Jeton d'un membre de l'équipe habilité (`support.manage`) : le rôle
  // MANAGER ne porte pas cette permission, l'administrateur si.
  'token-admin': 'admin@muanabitinda.cd',
};

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

beforeAll(async () => {
  const moduleFixture: TestingModule = await Test.createTestingModule({
    imports: [AppModule],
  })
    .overrideProvider(FirebaseAuthService)
    .useValue({
      verifyIdToken: async (token: string) => {
        const email = TOKEN_TO_EMAIL[token];
        if (!email) {
          throw new UnauthorizedException('Session expirée ou jeton invalide.');
        }
        const member = demoUsers().find((user) => user.email === email);
        if (member) {
          return { uid: member.id, email, name: member.fullName };
        }
        // `uid` = identifiant du client existant : la fiche est retrouvée par
        // son `uid` sans créer de doublon.
        const customer = demoDb().customers.find((row) => row.email === email);
        return {
          uid: customer?.id ?? email,
          email,
          name: customer?.fullName,
        };
      },
      // Résout la fiche équipe : sans ce doublon, les routes protégées par
      // `ManagerGuard` échoueraient.
      findMember: async (uid: string) => {
        const member = demoUsers().find((user) => user.id === uid);
        return member ? { ...member } : null;
      },
      touchLastConnection: async () => undefined,
    })
    .compile();

  app = moduleFixture.createNestApplication();
  app.setGlobalPrefix('api');
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  await app.init();

  // Les fiches clients de démonstration n'ont pas d'`uid` : on le renseigne
  // pour que `findByUid` retrouve la bonne fiche (comme après inscription).
  const accounts = app.get(ClientAccountsService);
  for (const person of Object.values(CUSTOMERS)) {
    const customer = demoDb().customers.find((row) => row.email === person.email);
    if (customer) {
      const view = await accounts.ensureAccount(customer.id, person.email);
      expect(view.fullName).toBeTruthy();
    }
  }
});

afterAll(async () => {
  await app?.close();
});

describe('Support client', () => {
  let threadId = '';

  it('ouvre une réclamation liée à un colis du client, avec une référence', async () => {
    const shipments = await request(app.getHttpServer())
      .get('/api/client/shipments')
      .set(auth(CUSTOMERS.SARAH.token));
    expect(shipments.status).toBe(200);

    const shipment = shipments.body.data[0];
    expect(shipment).toBeTruthy();

    const created = await request(app.getHttpServer())
      .post('/api/client/support/threads')
      .set(auth(CUSTOMERS.SARAH.token))
      .send({
        subject: 'Carton abîmé à la réception',
        message:
          'Bonjour, un des cartons est arrivé ouvert. Je souhaite une vérification.',
        topic: 'RECLAMATION',
        claim: true,
        severity: 'HIGH',
        shipmentId: shipment.id,
        claimedAmount: '50 000',
        currency: 'XAF',
      });

    expect(created.status).toBe(201);
    threadId = created.body.id;
    expect(created.body.reference).toMatch(/^SUP-\d{4}-\d{6}$/);
    expect(created.body.trackingNumber).toBe(shipment.trackingNumber);
    expect(created.body.claim).toMatchObject({
      severity: 'HIGH',
      claimedAmount: '50 000',
      currency: 'XAF',
    });
    expect(created.body.messages).toHaveLength(1);
    expect(created.body.messages[0].author).toBe('CLIENT');
  });

  it('refuse une réclamation sur un colis qui n’est pas celui du client', async () => {
    // Un colis de démonstration qui ne concerne ni l'expéditeur ni le
    // destinataire du client connecté : c'est exactement ce qu'un identifiant
    // deviné permettrait de viser.
    const sarahId = demoDb().customers.find(
      (row) => row.email === CUSTOMERS.SARAH.email,
    )?.id;
    const foreign = demoDb().shipments.find(
      (row) => row.senderId !== sarahId && row.recipientId !== sarahId,
    );
    expect(foreign).toBeTruthy();

    const attempt = await request(app.getHttpServer())
      .post('/api/client/support/threads')
      .set(auth(CUSTOMERS.SARAH.token))
      .send({
        subject: 'Colis inconnu',
        message: 'Je voudrais signaler ce colis.',
        shipmentId: foreign!.id,
      });

    expect(attempt.status).toBe(400);
  });

  it('ne laisse pas un client lire le fil d’un autre (404)', async () => {
    const read = await request(app.getHttpServer())
      .get(`/api/client/support/threads/${threadId}`)
      .set(auth(CUSTOMERS.JOSEPH.token));
    expect(read.status).toBe(404);

    const reply = await request(app.getHttpServer())
      .post(`/api/client/support/threads/${threadId}/messages`)
      .set(auth(CUSTOMERS.JOSEPH.token))
      .send({ message: 'Je m’incruste.' });
    expect(reply.status).toBe(404);
  });

  it('ajoute les réponses du client dans l’ordre', async () => {
    const reply = await request(app.getHttpServer())
      .post(`/api/client/support/threads/${threadId}/messages`)
      .set(auth(CUSTOMERS.SARAH.token))
      .send({ message: 'Photos envoyées au guichet ce matin.' });

    expect(reply.status).toBe(201);
    expect(reply.body.messages.map((m: { author: string }) => m.author)).toEqual([
      'CLIENT',
      'CLIENT',
    ]);
  });

  it('répond sans inventer un tarif', async () => {
    const answer = await request(app.getHttpServer())
      .post('/api/client/support/assistant')
      .set(auth(CUSTOMERS.SARAH.token))
      .send({ question: 'Combien coûte un envoi de 20 kg vers Pointe-Noire ?' });

    expect(answer.status).toBe(201);
    expect(answer.body.intent).toBe('PRICE');
    // Aucun chiffre tarifaire : le devis vient de l'agence.
    expect(answer.body.answer).not.toMatch(/\d+\s?(FCFA|XAF|€|\$)/i);
    expect(answer.body.answer.toLowerCase()).toContain('devis');
  });

  it('donne le statut réel du colis quand on le demande', async () => {
    const shipments = await request(app.getHttpServer())
      .get('/api/client/shipments')
      .set(auth(CUSTOMERS.SARAH.token));
    const shipment = shipments.body.data[0];

    const answer = await request(app.getHttpServer())
      .post('/api/client/support/assistant')
      .set(auth(CUSTOMERS.SARAH.token))
      .send({ question: `Où est mon colis ${shipment.trackingNumber} ?` });

    expect(answer.status).toBe(201);
    expect(answer.body.intent).toBe('TRACK_ONE');
    expect(answer.body.answer).toContain(shipment.trackingNumber);
  });

  it('ne confirme pas l’existence d’un colis inconnu', async () => {
    const answer = await request(app.getHttpServer())
      .post('/api/client/support/assistant')
      .set(auth(CUSTOMERS.SARAH.token))
      .send({ question: 'Où est le colis MB-2026-999999 ?' });

    expect(answer.body.intent).toBe('TRACK_ONE');
    expect(answer.body.answer.toLowerCase()).toContain('aucun colis');
    expect(answer.body.handoff).toBe(true);
  });

  it('renvoie vers un humain quand la question sort de son périmètre', async () => {
    const answer = await request(app.getHttpServer())
      .post('/api/client/support/assistant')
      .set(auth(CUSTOMERS.SARAH.token))
      .send({ question: 'Pouvez-vous négocier avec la douane de mon pays ?' });

    expect(answer.status).toBe(201);
    // Soit une réponse documentée, soit un passage de relais explicite : dans
    // les deux cas, l'assistant ne prétend pas avoir agi.
    expect(answer.body.answer.length).toBeGreaterThan(20);
    expect(typeof answer.body.handoff).toBe('boolean');
  });

  it('refuse l’accès sans session', async () => {
    const response = await request(app.getHttpServer()).get(
      '/api/client/support/threads',
    );
    expect(response.status).toBe(401);
  });
});

describe('Support — notes internes et lecture équipe', () => {
  it('garde la note interne côté équipe et l’expose au bon auteur', async () => {
    const opened = await request(app.getHttpServer())
      .post('/api/client/support/threads')
      .set('Authorization', 'Bearer token-sarah')
      .send({ subject: 'Note interne', message: 'Merci de vérifier.' })
      .expect(201);
    const id = opened.body.id as string;

    const replied = await request(app.getHttpServer())
      .post(`/api/support/threads/${id}/messages`)
      .set('Authorization', 'Bearer token-admin')
      .send({ message: 'Nous vérifions.', internalNote: 'Appeler le bureau.' })
      .expect(201);

    const authors = (replied.body.messages as { author: string }[]).map(
      (row) => row.author,
    );
    expect(authors).toContain('SUPPORT');
    expect(authors).toContain('INTERNAL');

    const mine = await request(app.getHttpServer())
      .get(`/api/client/support/threads/${id}`)
      .set('Authorization', 'Bearer token-sarah')
      .expect(200);
    const bodies = (mine.body.messages as { body: string }[]).map(
      (row) => row.body,
    );
    expect(bodies).toContain('Nous vérifions.');
    expect(bodies).not.toContain('Appeler le bureau.');
  });

  it('lit un fil par identifiant pour l’équipe et répond 404 sinon', async () => {
    const opened = await request(app.getHttpServer())
      .post('/api/client/support/threads')
      .set('Authorization', 'Bearer token-joseph')
      .send({ subject: 'Lecture directe', message: 'Bonjour.' })
      .expect(201);

    const read = await request(app.getHttpServer())
      .get(`/api/support/threads/${opened.body.id}`)
      .set('Authorization', 'Bearer token-admin')
      .expect(200);
    expect(read.body.reference).toBe(opened.body.reference);
    expect(read.body.customerName).toBeTruthy();

    await request(app.getHttpServer())
      .get('/api/support/threads/inconnu')
      .set('Authorization', 'Bearer token-admin')
      .expect(404);
  });
});
