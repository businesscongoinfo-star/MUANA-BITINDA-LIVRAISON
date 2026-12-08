import { Test, type TestingModule } from '@nestjs/testing';
import {
  UnauthorizedException,
  ValidationPipe,
  type INestApplication,
} from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { FirebaseAuthService } from '../src/firebase/auth.service.js';
import { demoUsers } from '../src/common/demo-users.js';
import { resetRateLimits } from '../src/common/rate-limit.interceptor.js';

/**
 * Demandes de devis et catalogue public.
 *
 * Les tests suivent les deux parcours qui comptent :
 *  - **visiteur** : il dépose une demande sans compte, reçoit une référence,
 *    et personne ne peut lire les coordonnées déposées depuis l'extérieur ;
 *  - **équipe** : elle retrouve la demande, la fait avancer, et seule une
 *    personne habilitée (`support.manage`) y accède.
 *
 * Le formulaire n'est pas simulé : la route écrit réellement dans le magasin
 * de démonstration quand Firestore n'est pas configuré, exactement comme en
 * production avec la base.
 */

let app: INestApplication;

const TOKENS = {
  ADMIN: 'token-admin',
  AGENT: 'token-agent',
} as const;

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

const dossier = {
  fullName: 'Grace Mbemba',
  phone: '+242061234567',
  email: 'grace@example.com',
  originCountry: 'CN',
  originCity: 'Guangzhou',
  destinationCountry: 'CG',
  destinationCity: 'Brazzaville',
  goodsType: 'Électroménager',
  packages: 8,
  weightKg: 210,
  volumeM3: 1.8,
  mode: 'AIR',
  description: 'Huit cartons de petits appareils.',
};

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
              : null;
        const member = email
          ? demoUsers().find((user) => user.email === email)
          : null;
        if (!member) {
          throw new UnauthorizedException('Session expirée ou jeton invalide.');
        }
        return { uid: member.id, email: member.email, name: member.fullName };
      },
      // Le garde résout la fiche équipe après vérification du jeton : sans ce
      // doublon, chaque appel authentifié échouerait en 500.
      findMember: async (uid: string) => {
        const member = demoUsers().find((user) => user.id === uid);
        return member ? { ...member } : null;
      },
      touchLastConnection: async () => undefined,
    })
    .compile();

  app = moduleFixture.createNestApplication();
  // Configuration identique à `main.ts` : c'est elle qui valide les entrées
  // et qui préfixe toutes les routes par `/api`.
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: false },
    }),
  );
  app.setGlobalPrefix('api', { exclude: ['health'] });
  await app.init();
});

beforeEach(() => {
  // Le quota anti-spam (5 dépôts par quart d'heure et par IP) est réel : on
  // remet le compteur à zéro entre deux cas pour tester le comportement
  // métier, pas la limite elle-même.
  resetRateLimits();
});

afterAll(async () => {
  await app.close();
});

describe('POST /api/quotes — dépôt public', () => {
  it('accepte une demande complète et renvoie une référence lisible', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/quotes')
      .send(dossier)
      .expect(201);

    expect(response.body.accepted).toBe(true);
    expect(response.body.reference).toMatch(/^DEV-\d{4}-\d{6}$/);
    expect(response.body.id).toBeTruthy();
  });

  it('refuse une demande sans téléphone plutôt que de l’enregistrer vide', async () => {
    const { phone: _phone, ...sansTelephone } = dossier;
    await request(app.getHttpServer())
      .post('/api/quotes')
      .send(sansTelephone)
      .expect(400);
  });

  it('refuse un e-mail invalide', async () => {
    await request(app.getHttpServer())
      .post('/api/quotes')
      .send({ ...dossier, email: 'pas-un-email' })
      .expect(400);
  });

  it('refuse un mode de transport inconnu', async () => {
    await request(app.getHttpServer())
      .post('/api/quotes')
      .send({ ...dossier, mode: 'SOUS-MARIN' })
      .expect(400);
  });

  it('n’ouvre aucune lecture publique des demandes déposées', async () => {
    // Une demande contient un nom, un téléphone et une adresse : la liste
    // n'est pas lisible sans session.
    await request(app.getHttpServer()).get('/api/quotes').expect(401);
  });
});

describe('GET /api/quotes — suivi commercial', () => {
  it('liste les demandes pour un administrateur', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/quotes')
      .set(auth(TOKENS.ADMIN))
      .expect(200);

    expect(Array.isArray(response.body.data)).toBe(true);
    expect(response.body.data[0].reference).toContain('DEV-');
    expect(response.body.counts.NEW).toBeGreaterThan(0);
  });

  it('refuse la liste à un agent sans permission commerciale', async () => {
    await request(app.getHttpServer())
      .get('/api/quotes')
      .set(auth(TOKENS.AGENT))
      .expect(403);
  });

  it('fait avancer une demande et conserve la référence', async () => {
    const created = await request(app.getHttpServer())
      .post('/api/quotes')
      .send({ ...dossier, email: 'suivi@example.com' })
      .expect(201);

    const updated = await request(app.getHttpServer())
      .patch(`/api/quotes/${created.body.id}`)
      .set(auth(TOKENS.ADMIN))
      .send({ status: 'QUOTED', quotedAmount: 950000, currency: 'xaf' })
      .expect(200);

    expect(updated.body.status).toBe('QUOTED');
    expect(updated.body.currency).toBe('XAF');
    expect(updated.body.reference).toBe(created.body.reference);
  });

  it('renvoie 400 sur une demande inconnue', async () => {
    await request(app.getHttpServer())
      .patch('/api/quotes/inconnu')
      .set(auth(TOKENS.ADMIN))
      .send({ status: 'WON' })
      .expect(400);
  });
});

describe('Catalogue public de la vitrine', () => {
  it('publie les destinations sans session', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/public/destinations')
      .expect(200);

    expect(['network', 'vide']).toContain(response.body.source);
    expect(Array.isArray(response.body.countries)).toBe(true);
  });

  it('publie les bureaux avec leurs coordonnées', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/public/offices')
      .expect(200);

    expect(Array.isArray(response.body.data)).toBe(true);
  });

  it('sert onze questions fréquentes au visiteur', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/public/faq')
      .expect(200);

    expect(response.body).toHaveLength(11);
    expect(response.body[0]).toHaveProperty('question');
    expect(response.body[0]).toHaveProperty('answer');
  });

  it('réserve la gestion de la FAQ à l’administrateur', async () => {
    await request(app.getHttpServer()).get('/api/catalog/faq').expect(401);
    await request(app.getHttpServer())
      .get('/api/catalog/faq')
      .set(auth(TOKENS.AGENT))
      .expect(403);
  });

  it('ajoute une question administrable et la publie aussitôt', async () => {
    const created = await request(app.getHttpServer())
      .post('/api/catalog/faq')
      .set(auth(TOKENS.ADMIN))
      .send({
        question: 'Expédiez-vous vers le Kenya ?',
        answer: 'Nous étudions chaque demande au départ de notre réseau Afrique de l’Est.',
      })
      .expect(201);

    const publicList = await request(app.getHttpServer())
      .get('/api/public/faq')
      .expect(200);

    expect(publicList.body.some((entry: { id: string }) => entry.id === created.body.id)).toBe(true);
  });

  it('retire une question sans la détruire', async () => {
    const created = await request(app.getHttpServer())
      .post('/api/catalog/faq')
      .set(auth(TOKENS.ADMIN))
      .send({ question: 'Question temporaire ?', answer: 'Réponse temporaire conservée.' })
      .expect(201);

    await request(app.getHttpServer())
      .delete(`/api/catalog/faq/${created.body.id}`)
      .set(auth(TOKENS.ADMIN))
      .expect(200);

    const publicList = await request(app.getHttpServer())
      .get('/api/public/faq')
      .expect(200);
    expect(publicList.body.some((entry: { id: string }) => entry.id === created.body.id)).toBe(false);

    const adminList = await request(app.getHttpServer())
      .get('/api/catalog/faq')
      .set(auth(TOKENS.ADMIN))
      .expect(200);
    const retired = adminList.body.find((entry: { id: string }) => entry.id === created.body.id);
    expect(retired.isActive).toBe(false);
  });
});
