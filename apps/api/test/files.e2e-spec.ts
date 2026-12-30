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
import { Role } from '../src/common/enums.js';
import { demoUsers } from '../src/common/demo-users.js';

/**
 * Envoi de photos (remplace le champ « Photo du colis (URL) »).
 *
 * Ce qui est vérifié ici est ce qui compte pour un guichet :
 *  - une photo choisie dans l'appareil ou la galerie est acceptée ;
 *  - un fichier qui n'est pas une image est refusé **avant** tout stockage ;
 *  - sans stockage configuré, l'API le dit (503) au lieu d'annoncer un envoi ;
 *  - un agent sans permission ne peut pas téléverser.
 *
 * Le stockage réel (Firebase Storage) n'est pas joignable depuis les tests :
 * on vérifie donc les refus et l'état du transport, pas l'écriture du fichier.
 */

let app: INestApplication;

const TOKENS = {
  ADMIN: 'token-admin',
  AGENT: 'token-agent',
  FINANCE: 'token-finance',
} as const;

/** Aucune fiche de démonstration n'a un rôle sans droit sur les colis. */
const FINANCE = {
  ...demoUsers()[0],
  id: '66666666-6666-4666-8666-666666666690',
  email: 'finance@muanabitinda.cd',
  role: Role.FINANCE_MANAGER,
  permissions: [],
};
const staff = () => [...demoUsers(), FINANCE];

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

/** En-têtes réels d'un PNG (8 octets de signature + IHDR). */
const PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48,
  0x44, 0x52,
]);

beforeAll(async () => {
  const moduleFixture: TestingModule = await Test.createTestingModule({
    imports: [AppModule],
  })
    .overrideProvider(FirebaseAuthService)
    .useValue({
      verifyIdToken: async (token: string) => {
        const email =
          token === TOKENS.ADMIN
            ? 'admin@muanabitinda.cd'
            : token === TOKENS.AGENT
              ? 'agent.lubumbashi@muanabitinda.cd'
              : token === TOKENS.FINANCE
                ? FINANCE.email
                : null;
        const member = email
          ? staff().find((user) => user.email === email)
          : null;
        if (!member) {
          throw new UnauthorizedException('Session expirée ou jeton invalide.');
        }
        return { uid: member.id, email: member.email, name: member.fullName };
      },
      findMember: async (uid: string) =>
        staff().find((user) => user.id === uid) ?? null,
      touchLastConnection: async () => undefined,
    })
    .compile();

  app = moduleFixture.createNestApplication({ rawBody: true });
  app.setGlobalPrefix('api');
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );
  await app.init();
});

afterAll(async () => {
  await app?.close();
});

const http = () => request(app.getHttpServer());

describe('envoi de photos depuis l’appareil ou la galerie', () => {
  it('annonce l’état du stockage sans jamais exposer de secret', async () => {
    const res = await http()
      .post('/api/files/status')
      .set(auth(TOKENS.ADMIN))
      .expect(201);

    expect(res.body).toHaveProperty('configured');
    expect(res.body.maxBytes).toBe(6 * 1024 * 1024);
    expect(res.body.accepted).toContain('image/jpeg');
    // Aucun secret de service dans la réponse.
    expect(JSON.stringify(res.body)).not.toMatch(/private_key|client_email|token/i);
  });

  it('refuse un fichier qui n’est pas une image, même nommé .jpg', async () => {
    const res = await http()
      .post('/api/files/photo')
      .set(auth(TOKENS.ADMIN))
      .field('folder', 'shipments')
      .attach('file', Buffer.from('#!/bin/sh\necho pwned\n'), {
        filename: 'photo.jpg',
        contentType: 'image/jpeg',
      });

    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/Format non accepté|ne correspond pas/i);
  });

  it('refuse un dossier inconnu et un identifiant mal formé', async () => {
    const folder = await http()
      .post('/api/files/photo')
      .set(auth(TOKENS.ADMIN))
      .field('folder', 'documents-secrets')
      .attach('file', PNG, { filename: 'photo.png', contentType: 'image/png' });
    expect(folder.status).toBe(400);

    const entity = await http()
      .post('/api/files/photo')
      .set(auth(TOKENS.ADMIN))
      .field('folder', 'shipments')
      .field('entityId', '../../etc/passwd')
      .attach('file', PNG, { filename: 'photo.png', contentType: 'image/png' });
    expect(entity.status).toBe(400);
  });

  it('accepte l’identifiant de brouillon d’un dossier en cours de création', async () => {
    // Les formulaires de création (colis, incident) photographient avant que
    // l'enregistrement existe : l'identifiant est `draft-<uuid durée>`. Il était
    // refusé par la validation, et la photo ne partait jamais.
    const res = await http()
      .post('/api/files/photo')
      .set(auth(TOKENS.ADMIN))
      .field('folder', 'incidents')
      .field('entityId', 'draft-8f1c2b64-1f2e-4f0a-9c3d-77aa11bb22cc')
      .attach('file', PNG, { filename: 'avarie.png', contentType: 'image/png' });

    // 201 quand le stockage est configuré, 503 sinon : jamais un refus de forme.
    expect([201, 503]).toContain(res.status);
    if (res.status === 400) throw new Error(JSON.stringify(res.body));
  });

  it('refuse toujours un identifiant de dossier fabriqué', async () => {
    const res = await http()
      .post('/api/files/photo')
      .set(auth(TOKENS.ADMIN))
      .field('folder', 'incidents')
      .field('entityId', 'draft-../../secret')
      .attach('file', PNG, { filename: 'avarie.png', contentType: 'image/png' });
    expect(res.status).toBe(400);
  });

  it('refuse un envoi sans fichier', async () => {
    const res = await http()
      .post('/api/files/photo')
      .set(auth(TOKENS.ADMIN))
      .field('folder', 'shipments');
    expect(res.status).toBe(400);
  });

  it('suit les droits du rôle, pas seulement ceux ajoutés à la main', async () => {
    const send = (token: string, folder: string) =>
      http()
        .post('/api/files/photo')
        .set(auth(token))
        .field('folder', folder)
        .attach('file', PNG, { filename: 'photo.png', contentType: 'image/png' });

    // Un jeton invalide est refusé avant toute lecture de fichier.
    const anonyme = await http()
      .post('/api/files/photo')
      .set(auth('jeton-inconnu'))
      .field('folder', 'shipments');
    expect(anonyme.status).toBe(401);

    // L'agent du guichet photographie les colis sans permission ajoutée.
    expect([201, 503]).toContain((await send(TOKENS.AGENT, 'shipments')).status);
    expect([201, 503]).toContain((await send(TOKENS.ADMIN, 'partners')).status);

    // Hors de son métier, chacun est refusé.
    expect((await send(TOKENS.AGENT, 'partners')).status).toBe(403);
    expect((await send(TOKENS.FINANCE, 'shipments')).status).toBe(403);
  });

  it('accepte la photo et la stocke (ou explique que le stockage manque)', async () => {
    const res = await http()
      .post('/api/files/photo')
      .set(auth(TOKENS.ADMIN))
      .field('folder', 'shipments')
      .attach('file', PNG, { filename: 'colis.png', contentType: 'image/png' });

    // Deux issues honnêtes, jamais un faux succès :
    //  - stockage branché (identifiants + bucket) : URL signée renvoyée ;
    //  - stockage absent en test : refus serveur explicite.
    if (res.status === 201) {
      // URL stable du bucket (jeton de téléchargement), pas une URL signée
      // qui expirerait et laisserait une photo morte dans le dossier.
      expect(res.body.url).toMatch(
        /^https:\/\/firebasestorage\.googleapis\.com\/v0\/b\/[^/]+\/o\/.+\?alt=media&token=/,
      );
      expect(res.body.expiresIn).toBeNull();
      expect(res.body.size).toBe(PNG.length);
      expect(res.body.contentType).toBe('image/png');
      expect(res.body.path).toMatch(/^shipments\/draft\/\d+-[a-z0-9]+\.png$/);
    } else {
      expect(res.status).toBe(503);
      expect(String(res.body.message)).toMatch(
        /n’est pas encore activé/,
      );
    }
  });

  it('accepte une pièce jointe de devis sans compte (type vérifié)', async () => {
    const res = await http()
      .post('/api/files/quote-attachment')
      .attach('file', PNG, { filename: 'facture.png', contentType: 'image/png' });

    // Le visiteur n'a pas de compte : la route ne doit jamais répondre 401.
    expect([201, 503]).toContain(res.status);
    if (res.status === 201) {
      expect(res.body.path).toMatch(/^quotes\/draft\/\d+-[a-z0-9]+\.png$/);
    } else {
      expect(String(res.body.message)).toMatch(/n’est pas encore activé/);
    }
  });

  it('refuse un faux fichier joint à un devis', async () => {
    const res = await http()
      .post('/api/files/quote-attachment')
      .attach('file', Buffer.from('pas une image'), {
        filename: 'facture.png',
        contentType: 'image/png',
      });

    expect(res.status).toBe(400);
  });
});
