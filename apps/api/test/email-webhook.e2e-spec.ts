import { Test, type TestingModule } from '@nestjs/testing';
import { ValidationPipe } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createHmac } from 'node:crypto';
import { describe, expect, it, beforeAll, afterAll } from 'vitest';
import { AppModule } from './../src/app.module.js';

/**
 * Webhook Resend : accusés de distribution des e-mails.
 *
 * La route est publique (Resend n'a pas de jeton Firebase) mais signée par
 * Svix. Deux choses comptent ici :
 *  - sans signature valide, rien n'est accepté en production ;
 *  - un événement bien signé est reconnu et acquitté, même quand il ne
 *    correspond à aucun envoi tracé (base de démonstration) — sinon Resend
 *    réessaierait indéfiniment.
 */
const SECRET = 'whsec_' + Buffer.from('secret-de-test-resend-webhook').toString('base64');

const app = { current: null as INestApplication | null };
const http = () => request(app.current!.getHttpServer());

/** Signature Svix d'un corps donné, comme le fournisseur la calcule. */
function sign(id: string, timestamp: string, body: string): string {
  const key = Buffer.from(SECRET.slice('whsec_'.length), 'base64');
  const digest = createHmac('sha256', key)
    .update(`${id}.${timestamp}.`)
    .update(body)
    .digest('base64');
  return `v1,${digest}`;
}

beforeAll(async () => {
  process.env.RESEND_WEBHOOK_SECRET = SECRET;

  const moduleFixture: TestingModule = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();

  const instance = moduleFixture.createNestApplication({ rawBody: true });
  instance.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );
  instance.setGlobalPrefix('api', { exclude: ['health'] });
  await instance.init();
  app.current = instance;
});

afterAll(async () => {
  delete process.env.RESEND_WEBHOOK_SECRET;
  await app.current?.close();
});

const EVENT = JSON.stringify({
  type: 'email.delivered',
  data: { email_id: 're_test_123', to: ['client@example.com'] },
});

const sid = 'msg_2abcdef';
const now = () => String(Math.floor(Date.now() / 1000));

describe('webhook e-mail (Resend)', () => {
  it('refuse une requête non signée', async () => {
    const res = await http()
      .post('/api/notifications/resend/webhook')
      .send(JSON.parse(EVENT));

    expect(res.status).toBe(403);
  });

  it('refuse une signature fabriquée', async () => {
    const res = await http()
      .post('/api/notifications/resend/webhook')
      .set('content-type', 'application/json')
      .set('svix-id', sid)
      .set('svix-timestamp', now())
      .set('svix-signature', 'v1,AAAA')
      .send(EVENT);

    expect(res.status).toBe(403);
  });

  it('refuse un horodatage trop ancien (anti-rejeu)', async () => {
    const stamp = String(Math.floor(Date.now() / 1000) - 3600);
    const res = await http()
      .post('/api/notifications/resend/webhook')
      .set('content-type', 'application/json')
      .set('svix-id', sid)
      .set('svix-timestamp', stamp)
      .set('svix-signature', sign(sid, stamp, EVENT))
      .send(EVENT);

    expect(res.status).toBe(403);
  });

  it('accepte un événement correctement signé', async () => {
    const stamp = now();
    const res = await http()
      .post('/api/notifications/resend/webhook')
      .set('content-type', 'application/json')
      .set('svix-id', sid)
      .set('svix-timestamp', stamp)
      .set('svix-signature', sign(sid, stamp, EVENT))
      .send(EVENT);

    expect(res.status).toBe(200);
    expect(res.body.received).toBe(true);
    expect(res.body.kind).toBe('email.delivered');
    // Aucun envoi tracé en démonstration : l'événement est acquitté sans effet.
    expect(res.body.matched).toBe(0);
  });
});
