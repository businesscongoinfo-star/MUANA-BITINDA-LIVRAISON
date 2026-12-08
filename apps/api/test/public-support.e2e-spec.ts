import { Test, type TestingModule } from '@nestjs/testing';
import { ValidationPipe, type INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { FirebaseAuthService } from '../src/firebase/auth.service.js';
import { demoUsers } from '../src/common/demo-users.js';

/**
 * Support public : assistant et tickets, **sans compte**.
 *
 * Ce que ces tests protègent :
 *  - l'assistant répond sans session, mais **refuse d'inventer** un tarif ou
 *    une décision de remboursement, et ne lit aucun colis ;
 *  - un ticket public est bien ouvert, avec une référence citable, et il est
 *    créé dans sa propre collection : il n'apparaît pas dans les
 *    conversations d'un client connecté ;
 *  - la réponse de l'équipe reste réservée à la permission `support.manage`.
 */

let app: INestApplication;

const TOKEN_TO_EMAIL: Record<string, string> = {
  'token-admin': 'admin@muanabitinda.cd',
  'token-manager': 'manager@muanabitinda.cd',
  'token-sarah': 'sarah.ilunga@example.com',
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
        if (!email) throw new Error('Jeton inconnu');
        const member = demoUsers().find((user) => user.email === email);
        return { uid: member?.id ?? email, email, name: member?.fullName };
      },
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
});

afterAll(async () => {
  await app?.close();
});

describe('Assistant public', () => {
  it('répond sans session à une question générale', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/public/support/assistant')
      .send({ question: 'Comment fonctionne le paiement ?' });

    expect(response.status).toBe(200);
    expect(response.body.answer.length).toBeGreaterThan(40);
    expect(response.body.intent).toBeTruthy();
    expect(Array.isArray(response.body.sources)).toBe(true);
  });

  it('ne donne jamais de tarif et renvoie vers le devis', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/public/support/assistant')
      .send({ question: 'Combien coûte un envoi de 20 kg vers Pointe-Noire ?' });

    expect(response.status).toBe(200);
    expect(response.body.intent).toBe('PRICE');
    // Aucun chiffre de prix ne doit sortir de l'assistant.
    expect(response.body.answer).not.toMatch(/\d[\s.]?\d*\s?(FCFA|XAF|€|\$)/i);
  });

  it('renvoie le suivi vers la page protégée, sans lire de colis', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/public/support/assistant')
      .send({ question: 'Où est mon colis MB-2026-000003 ?' });

    expect(response.status).toBe(200);
    expect(response.body.intent).toBe('TRACK');
    expect(response.body.answer).toContain('Suivre un colis');
    // Le numéro n'est jamais confirmé ni infirmé : ce serait une fuite.
    expect(response.body.answer).not.toMatch(/MB-2026-000003.*(livré|transit)/i);
  });

  it('signale une passation quand la décision appartient à l’équipe', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/public/support/assistant')
      .send({ question: 'Mon carton est arrivé cassé, je veux un remboursement.' });

    expect(response.status).toBe(200);
    expect(response.body.intent).toBe('CLAIM');
    expect(response.body.handoff).toBe(true);
  });

  it('refuse une question vide', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/public/support/assistant')
      .send({ question: '' });

    expect(response.status).toBe(400);
  });
});

describe('Tickets publics', () => {
  let id = '';

  it('ouvre un ticket avec une référence citable', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/public/support/tickets')
      .send({
        fullName: 'Visiteur Test',
        email: 'visiteur@example.com',
        phone: '+242 06 417 79 09',
        subject: 'Colis bloqué en douane',
        message:
          'Bonjour, mon colis est bloqué en douane depuis une semaine, que dois-je fournir ?',
        topic: 'COLIS',
        question: 'Pourquoi mon colis est-il bloqué ?',
      });

    expect(response.status).toBe(201);
    expect(response.body.thread.reference).toMatch(/^SUP-\d{4}-\d{6}$/);
    expect(response.body.thread.status).toBe('OPEN');
    id = response.body.thread.id;
  });

  it('refuse un ticket sans adresse e-mail valide', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/public/support/tickets')
      .send({
        fullName: 'Sans adresse',
        email: 'pas-une-adresse',
        subject: 'Test',
        message: 'Ce message suffisamment long pour passer la validation.',
      });

    expect(response.status).toBe(400);
  });

  it('n’apparaît pas dans les conversations d’un client connecté', async () => {
    const own = await request(app.getHttpServer())
      .get('/api/client/support/threads')
      .set(auth('token-sarah'));

    expect(own.status).toBe(200);
    const ids = (own.body.data as { id: string }[]).map((thread) => thread.id);
    expect(ids).not.toContain(id);
  });

  it('n’est pas lisible par un client, même avec l’identifiant', async () => {
    const attempt = await request(app.getHttpServer())
      .get(`/api/client/support/threads/${id}`)
      .set(auth('token-sarah'));

    expect(attempt.status).toBe(404);
  });

  it('reste invisible sans la permission support.manage', async () => {
    const forbidden = await request(app.getHttpServer())
      .get('/api/support/public-tickets')
      .set(auth('token-sarah'));
    expect([401, 403]).toContain(forbidden.status);
  });

  it('l’équipe le voit et y répond', async () => {
    const list = await request(app.getHttpServer())
      .get('/api/support/public-tickets')
      .set(auth('token-admin'));

    expect(list.status).toBe(200);
    const found = (list.body as { id: string }[]).find((row) => row.id === id);
    expect(found).toBeTruthy();

    const reply = await request(app.getHttpServer())
      .post(`/api/support/public-tickets/${id}/messages`)
      .set(auth('token-admin'))
      .send({
        message:
          'Bonjour, la douane demande la facture du fournisseur. Envoyez-la par retour d’e-mail.',
        status: 'PENDING',
      });

    expect(reply.status).toBe(201);
    expect(reply.body.status).toBe('PENDING');
    const authors = (reply.body.messages as { author: string }[]).map(
      (message) => message.author,
    );
    expect(authors).toEqual(['CLIENT', 'SUPPORT']);
  });
});
