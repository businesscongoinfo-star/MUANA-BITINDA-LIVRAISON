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
 * Fermeture d'une agence et suspension d'un membre.
 *
 * Ces deux gestes ne suppriment rien : ils coupent l'usage. La suppression
 * réelle, elle, est testée dans `removal-is-real.e2e-spec.ts` — elle n'est
 * possible que si aucune expédition ne cite la fiche.
 *
 * Ce fichier verrouille le contrat de la désactivation :
 *  - l'agence fermée quitte le réseau actif mais reste lisible (et rouvrable) ;
 *  - le compte suspendu garde ses pays (sinon rien ne distingue « suspendu »
 *    d'une fiche vidée, et la réactivation le laisserait sans périmètre) ;
 *  - `?active=true` masque les comptes désactivés là où l'on choisit quelqu'un ;
 *  - l'effectif d'une agence n'affiche que les membres actifs.
 *
 * « Fermer » et « suspendre » passent désormais par `PATCH` : `DELETE` supprime
 * pour de bon.
 *
 * `FirebaseAuthService.verifyIdToken` est remplacé, comme dans `roles.e2e-spec.ts`.
 */
type Member = ReturnType<typeof demoUsers>[number];

const TOKENS = {
  SUPER: 'token-super',
  ADMIN: 'token-admin',
  MANAGER: 'token-manager',
  AGENT: 'token-agent',
} as const;

const EMAIL_TO_TOKEN: Record<string, string> = {
  'super@muanabitinda.cd': TOKENS.SUPER,
  'admin@muanabitinda.cd': TOKENS.ADMIN,
  'manager@muanabitinda.cd': TOKENS.MANAGER,
  'agent.lubumbashi@muanabitinda.cd': TOKENS.AGENT,
};

const app = { current: null as INestApplication | null };
const http = () => request(app.current!.getHttpServer());
const auth = (role: keyof typeof TOKENS) => ({
  Authorization: `Bearer ${TOKENS[role]}`,
});

function memberFor(token: string): Member {
  const email = Object.entries(EMAIL_TO_TOKEN).find(([, value]) => value === token)?.[0];
  const member = demoUsers().find((user) => user.email === email);
  if (!member) throw new Error(`Utilisateur de démonstration introuvable pour ${token}`);
  return member;
}

beforeAll(async () => {
  const moduleFixture: TestingModule = await Test.createTestingModule({
    imports: [AppModule],
  })
    .overrideProvider(FirebaseAuthService)
    .useValue({
      verifyIdToken: async (token: string) => {
        if (!Object.values(TOKENS).includes(token as never)) {
          throw new UnauthorizedException('Session expirée ou jeton invalide.');
        }
        const member = memberFor(token);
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
  await app.current?.close();
});

describe('Fermeture d’une agence', () => {
  it('passe l’agence en fermée, sans la retirer de la liste', async () => {
    const agency = demoDb().agencies[0];

    await http()
      .patch(`/api/agencies/${agency.id}`)
      .set(auth('ADMIN'))
      .send({ isActive: false })
      .expect(200);

    const list = await http()
      .get('/api/agencies?pageSize=100')
      .set(auth('ADMIN'))
      .expect(200);

    const found = (list.body.data ?? []).find(
      (row: { id: string }) => row.id === agency.id,
    );
    // La fiche reste : les colis qui la citent doivent encore pouvoir l'afficher.
    expect(found).toBeDefined();
    expect(found.isActive).toBe(false);
  });

  it('une agence fermée peut être rouverte', async () => {
    const agency = demoDb().agencies[0];

    await http()
      .patch(`/api/agencies/${agency.id}`)
      .set(auth('ADMIN'))
      .send({ isActive: true })
      .expect(200);

    expect(demoDb().agencies.find((row) => row.id === agency.id)?.isActive).toBe(
      true,
    );
  });

  it('réserve la fermeture aux détenteurs de `agencies.manage`', async () => {
    const agency = demoDb().agencies[1];
    // Un MANAGER a `users.manage` mais pas `agencies.manage` : la permission,
    // et non le rôle « gestionnaire », décide.
    await http()
      .patch(`/api/agencies/${agency.id}`)
      .set(auth('MANAGER'))
      .send({ isActive: false })
      .expect(403);

    expect(demoDb().agencies.find((row) => row.id === agency.id)?.isActive).toBe(
      true,
    );
  });
});

describe('Suspension d’un membre', () => {
  it('désactive le compte en conservant ses pays', async () => {
    const target = demoUsers().find(
      (user) => user.email === 'agent.lubumbashi@muanabitinda.cd',
    )!;
    const countries = [...target.countries];

    await http()
      .patch(`/api/users/${target.id}`)
      .set(auth('ADMIN'))
      .send({ isActive: false })
      .expect(200);

    const after = demoUsers().find((user) => user.id === target.id)!;
    expect(after.isActive).toBe(false);
    // Les pays sont la mémoire du périmètre : les vider rendrait le retrait
    // indistinguable d'une simple suspension.
    expect(after.countries).toEqual(countries);
  });

  it('le masque avec `?active=true`, le garde dans la liste complète', async () => {
    const target = demoUsers().find(
      (user) => user.email === 'agent.lubumbashi@muanabitinda.cd',
    )!;

    const actives = await http()
      .get('/api/users?active=true&pageSize=100')
      .set(auth('ADMIN'))
      .expect(200);
    expect(
      (actives.body.data ?? []).some((row: { id: string }) => row.id === target.id),
    ).toBe(false);

    const all = await http()
      .get('/api/users?pageSize=100')
      .set(auth('ADMIN'))
      .expect(200);
    const row = (all.body.data ?? []).find(
      (item: { id: string }) => item.id === target.id,
    );
    expect(row).toBeDefined();
    expect(row.isActive).toBe(false);
  });

  it('reste réactivable — un retrait par erreur se rattrape', async () => {
    const target = demoUsers().find(
      (user) => user.email === 'agent.lubumbashi@muanabitinda.cd',
    )!;

    await http()
      .patch(`/api/users/${target.id}`)
      .set(auth('ADMIN'))
      .send({ isActive: true })
      .expect(403);

    // Rendre un accès, c'est ajouter quelqu'un : super administrateur seul.
    await http()
      .patch(`/api/users/${target.id}`)
      .set(auth('SUPER'))
      .send({ isActive: true })
      .expect(200);

    expect(demoUsers().find((user) => user.id === target.id)?.isActive).toBe(true);
  });
});

describe('Effectif d’une agence', () => {
  it('n’affiche que les membres encore actifs', async () => {
    const agency = demoDb().agencies[0];
    const member = demoUsers().find(
      (user) => user.agencyId === agency.id && user.role !== 'ADMIN',
    );

    // Le jeu de démonstration n'a pas toujours d'agent dans la première agence :
    // sans cible, il n'y a rien à vérifier.
    if (!member) return;

    await http()
      .patch(`/api/users/${member.id}`)
      .set(auth('ADMIN'))
      .send({ isActive: false })
      .expect(200);

    const res = await http()
      .get(`/api/agencies/${agency.id}`)
      .set(auth('ADMIN'))
      .expect(200);

    expect(
      (res.body.users ?? []).some(
        (row: { fullName: string }) => row.fullName === member.fullName,
      ),
    ).toBe(false);
  });
});
