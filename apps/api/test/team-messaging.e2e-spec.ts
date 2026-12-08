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
import { demoUsers } from '../src/common/demo-users.js';

/**
 * Messagerie interne du personnel.
 *
 * Ce que ces tests protègent :
 *  - **cloisonnement** : un membre qui n'est pas dans un fil reçoit 404, même
 *    en connaissant son identifiant ;
 *  - **signature** : l'auteur d'un message est la session, jamais un champ du
 *    formulaire ;
 *  - **destinataires réels** : on ne peut pas écrire à un identifiant inventé
 *    ni à un compte désactivé ;
 *  - **suite directe** : deux collègues qui se reparlent continuent dans le
 *    même fil au lieu d'en créer un nouveau ;
 *  - **compteur** : le non-lu est propre à chaque participant.
 *
 * Les membres viennent de l'équipe de démonstration (mêmes fiches que
 * l'espace administration), avec de vrais jetons de session simulés.
 */

let app: INestApplication;

const TOKENS = {
  ADMIN: 'token-admin',
  AGENT: 'token-agent',
  MANAGER: 'token-manager',
  COURIER: 'token-livreur',
} as const;

const EMAILS: Record<string, string> = {
  'token-admin': 'admin@muanabitinda.cd',
  'token-agent': 'agent.lubumbashi@muanabitinda.cd',
  'token-manager': 'manager@muanabitinda.cd',
  'token-livreur': 'livreur@muanabitinda.cd',
};

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

function memberId(email: string): string {
  const member = demoUsers().find((user) => user.email === email);
  if (!member) throw new Error(`Membre de démonstration introuvable : ${email}`);
  return member.id;
}

beforeAll(async () => {
  const moduleFixture: TestingModule = await Test.createTestingModule({
    imports: [AppModule],
  })
    .overrideProvider(FirebaseAuthService)
    .useValue({
      verifyIdToken: async (token: string) => {
        const email = EMAILS[token];
        const member = email
          ? demoUsers().find((user) => user.email === email)
          : null;
        if (!member) {
          throw new UnauthorizedException('Session expirée ou jeton invalide.');
        }
        return { uid: member.id, email: member.email, name: member.fullName };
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
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );
  await app.init();
});

afterAll(async () => {
  await app?.close();
});

describe('Messagerie interne', () => {
  let threadId = '';

  it('refuse une session absente', async () => {
    await request(app.getHttpServer()).get('/api/team/messages/threads').expect(401);
  });

  it('propose les collègues sans exposer leur e-mail ni leurs permissions', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/team/messages/colleagues')
      .set(auth(TOKENS.AGENT))
      .expect(200);

    const rows = response.body.data as Record<string, unknown>[];
    expect(rows.length).toBeGreaterThan(0);

    // On ne se propose pas soi-même comme destinataire.
    const self = demoUsers().find(
      (user) => user.email === 'agent.lubumbashi@muanabitinda.cd',
    );
    expect(rows.some((row) => row.id === self?.id)).toBe(false);

    for (const row of rows) {
      expect(row).not.toHaveProperty('email');
      expect(row).not.toHaveProperty('permissions');
      expect(typeof row.fullName).toBe('string');
    }
  });

  it('ouvre une conversation directe et la retrouve des deux côtés', async () => {
    const created = await request(app.getHttpServer())
      .post('/api/team/messages/threads')
      .set(auth(TOKENS.AGENT))
      .send({
        recipientId: memberId('manager@muanabitinda.cd'),
        message: 'Le colis KIN-2024 est arrivé abîmé, tu peux vérifier ?',
        kind: 'URGENT',
      })
      .expect(201);

    threadId = created.body.id as string;
    expect(created.body.direct).toBe(true);
    expect(created.body.kind).toBe('URGENT');
    expect(created.body.participants).toHaveLength(2);

    // Le destinataire voit le fil et le compte comme non lu.
    const mine = await request(app.getHttpServer())
      .get('/api/team/messages/threads')
      .set(auth(TOKENS.MANAGER))
      .expect(200);

    const row = (mine.body.data as { id: string; unread: number }[]).find(
      (item) => item.id === threadId,
    );
    expect(row).toBeTruthy();
    expect(row!.unread).toBe(1);
    expect(mine.body.unread).toBeGreaterThan(0);

    // L'auteur ne compte pas son propre message comme non lu.
    const own = await request(app.getHttpServer())
      .get(`/api/team/messages/threads/${threadId}`)
      .set(auth(TOKENS.AGENT))
      .expect(200);
    expect(own.body.unread).toBe(0);
  });

  it('réutilise le fil direct au lieu d’en créer un second', async () => {
    const again = await request(app.getHttpServer())
      .post('/api/team/messages/threads')
      .set(auth(TOKENS.MANAGER))
      .send({
        recipientId: memberId('agent.lubumbashi@muanabitinda.cd'),
        message: 'Je regarde ce matin.',
      })
      .expect(201);

    expect(again.body.id).toBe(threadId);
    expect(again.body.messages).toHaveLength(2);
  });

  it('signe le message avec la session, pas avec le formulaire', async () => {
    const response = await request(app.getHttpServer())
      .post(`/api/team/messages/threads/${threadId}/messages`)
      .set(auth(TOKENS.MANAGER))
      .send({
        message: 'Photo reçue, dossier ouvert.',
        authorName: 'Quelqu’un d’autre',
        authorId: memberId('agent.lubumbashi@muanabitinda.cd'),
      });

    // `forbidNonWhitelisted` : un auteur passé dans le corps est refusé net.
    expect(response.status).toBe(400);

    const ok = await request(app.getHttpServer())
      .post(`/api/team/messages/threads/${threadId}/messages`)
      .set(auth(TOKENS.MANAGER))
      .send({ message: 'Photo reçue, dossier ouvert.' })
      .expect(201);

    const last = ok.body.messages.at(-1);
    expect(last.authorId).toBe(memberId('manager@muanabitinda.cd'));
    expect(last.authorName).toBe('Chantal Mbuyi');
  });

  it('cache le fil à un membre qui n’y participe pas (404, jamais 403)', async () => {
    await request(app.getHttpServer())
      .get(`/api/team/messages/threads/${threadId}`)
      .set(auth(TOKENS.COURIER))
      .expect(404);

    await request(app.getHttpServer())
      .post(`/api/team/messages/threads/${threadId}/messages`)
      .set(auth(TOKENS.COURIER))
      .send({ message: 'Je m’incruste.' })
      .expect(404);
  });

  it('refuse un destinataire inexistant et un compte désactivé', async () => {
    await request(app.getHttpServer())
      .post('/api/team/messages/threads')
      .set(auth(TOKENS.AGENT))
      .send({ recipientId: 'inconnu-0000', message: 'Bonjour ?' })
      .expect(400);

    const target = demoUsers().find(
      (user) => user.email === 'manager@muanabitinda.cd',
    )!;
    const previous = target.isActive;
    target.isActive = false;
    try {
      await request(app.getHttpServer())
        .post('/api/team/messages/threads')
        .set(auth(TOKENS.AGENT))
        .send({ recipientId: target.id, message: 'Toujours là ?' })
        .expect(400);
    } finally {
      target.isActive = previous;
    }
  });

  it('groupe plusieurs collègues dans un fil nommé', async () => {
    const created = await request(app.getHttpServer())
      .post('/api/team/messages/threads')
      .set(auth(TOKENS.ADMIN))
      .send({
        participantIds: [
          memberId('manager@muanabitinda.cd'),
          memberId('agent.lubumbashi@muanabitinda.cd'),
        ],
        subject: 'Rotation Douala',
        message: 'Merci de confirmer vos disponibilités vendredi.',
      })
      .expect(201);

    expect(created.body.direct).toBe(false);
    expect(created.body.subject).toBe('Rotation Douala');
    expect(created.body.participants).toHaveLength(3);

    // Chaque participant le voit de son côté.
    for (const token of [TOKENS.MANAGER, TOKENS.AGENT]) {
      const mine = await request(app.getHttpServer())
        .get('/api/team/messages/threads')
        .set(auth(token))
        .expect(200);
      expect(
        (mine.body.data as { id: string }[]).some(
          (row) => row.id === created.body.id,
        ),
      ).toBe(true);
    }
  });

  it('remet le compteur à zéro quand le fil est marqué lu', async () => {
    await request(app.getHttpServer())
      .patch(`/api/team/messages/threads/${threadId}/read`)
      .set(auth(TOKENS.MANAGER))
      .expect(200);

    const mine = await request(app.getHttpServer())
      .get('/api/team/messages/threads')
      .set(auth(TOKENS.MANAGER))
      .expect(200);

    const row = (mine.body.data as { id: string; unread: number }[]).find(
      (item) => item.id === threadId,
    );
    expect(row!.unread).toBe(0);
  });

  it('quitte le fil sans en priver les autres', async () => {
    await request(app.getHttpServer())
      .delete(`/api/team/messages/threads/${threadId}`)
      .set(auth(TOKENS.AGENT))
      .expect(200);

    // L'agent n'y a plus accès…
    await request(app.getHttpServer())
      .get(`/api/team/messages/threads/${threadId}`)
      .set(auth(TOKENS.AGENT))
      .expect(404);

    // …le manager si.
    await request(app.getHttpServer())
      .get(`/api/team/messages/threads/${threadId}`)
      .set(auth(TOKENS.MANAGER))
      .expect(200);
  });
});
