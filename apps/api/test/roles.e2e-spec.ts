import { Test, type TestingModule } from '@nestjs/testing';
import { UnauthorizedException } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { describe, expect, it, beforeAll, afterAll } from 'vitest';
import { AppModule } from './../src/app.module.js';
import { FirebaseAuthService } from './../src/firebase/auth.service.js';
import { demoUsers } from './../src/common/demo-users.js';
import { demoDb } from './../src/common/demo-store.js';

/**
 * Parcours HTTP par rôle — le référentiel d'accès de la plateforme.
 *
 * Les tests unitaires vérifient les services, pas les décisions d'accès : quel
 * garde protège quelle route, quel code de retour, quelles données sont
 * filtrées. Ce fichier démarre l'application complète, **avec le même
 * `ValidationPipe` que `main.ts`** et le préfixe `api`, puis la joue avec
 * chaque rôle de démonstration, comme le ferait le navigateur.
 *
 * `FirebaseAuthService.verifyIdToken` est remplacé : vérifier une signature
 * Firebase exigerait les vraies clés ; la vérification cryptographique a ses
 * propres tests (`auth.service.spec.ts`).
 *
 * Rôles couverts :
 * - ADMIN   : tout, sur tous les pays ;
 * - MANAGER : expéditions et équipe de ses pays, pas les réglages publics ;
 * - AGENT   : les colis de son agence, création et statut, pas de gestion ;
 * - COURIER : uniquement les colis qui lui sont affectés.
 */
type Member = ReturnType<typeof demoUsers>[number];

const app = { current: null as INestApplication | null };

const TOKENS = {
  SUPER: 'token-super',
  ADMIN: 'token-admin',
  MANAGER: 'token-manager',
  AGENT: 'token-agent',
  COURIER: 'token-courier',
  DISABLED: 'token-disabled',
} as const;

const EMAIL_TO_TOKEN: Record<string, string> = {
  'super@muanabitinda.cd': TOKENS.SUPER,
  'admin@muanabitinda.cd': TOKENS.ADMIN,
  'manager@muanabitinda.cd': TOKENS.MANAGER,
  'agent.lubumbashi@muanabitinda.cd': TOKENS.AGENT,
  'livreur@muanabitinda.cd': TOKENS.COURIER,
  'agent.douala@muanabitinda.cd': TOKENS.DISABLED,
};

const auth = (role: keyof typeof TOKENS) => ({ Authorization: `Bearer ${TOKENS[role]}` });
const http = () => request(app.current!.getHttpServer());
const listOf = (body: unknown) =>
  (Array.isArray(body) ? body : ((body as { data?: unknown[] }).data ?? [])) as Record<
    string,
    unknown
  >[];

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
      findMember: async (uid: string) => {
        const member = demoUsers().find((user) => user.id === uid);
        return member ? { ...member } : null;
      },
      touchLastConnection: async () => undefined,
    })
    .compile();

  const instance = moduleFixture.createNestApplication();
  // Configuration identique à `main.ts` : c'est elle qui valide les entrées.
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

/** Colis du jeu de démonstration, et la fin du téléphone de son destinataire. */
const DEMO_TRACKING = `MB-${new Date().getFullYear()}-000003`;
const DEMO_PHONE_ENDING = '0021';

describe('Routes publiques (sans session)', () => {
  it('GET /api/status renvoie 503 en mode démonstration, 200 en production', async () => {
    // 503 signale « base non branchée » à la supervision : ce n'est pas une
    // erreur applicative, les deux codes sont donc acceptés ici.
    const res = await http().get('/api/status');
    expect([200, 503]).toContain(res.status);
    expect(res.body).toHaveProperty('database');
    expect(res.body).toHaveProperty('configured');
  });

  it('les agences, les statistiques et les derniers colis sont publics', async () => {
    const agencies = await http().get('/api/public/agencies').expect(200);
    expect(listOf(agencies.body).length).toBeGreaterThan(0);
    await http().get('/api/public/stats').expect(200);
    await http().get('/api/public/latest').expect(200);
  });

  it('le suivi vérifié exige le numéro de suivi ET les 4 derniers chiffres', async () => {
    const tracking = DEMO_TRACKING;

    // Sans téléphone : refusé (l'ancien annuaire par téléphone n'existe plus).
    await http().get('/api/public/client').query({ tracking }).expect(400);

    // Mauvais numéro : 404, sans confirmer que le colis existe.
    const wrong = await http()
      .get('/api/public/client')
      .query({ tracking, phone: '0000' });
    expect([400, 404]).toContain(wrong.status);

    // Le numéro de suivi seul ne donne aucune donnée client.
    const body = JSON.stringify(wrong.body);
    expect(body).not.toContain('@');
  });

  it('le suivi vérifié donne le colis à qui présente le bon téléphone', async () => {
    const tracking = DEMO_TRACKING;
    const ending = DEMO_PHONE_ENDING;

    const ok = await http()
      .get('/api/public/client')
      .query({ tracking, phone: ending })
      .expect(200);

    expect(ok.body.shipment.trackingNumber).toBe(tracking);
    // Ni e-mail, ni nom de personne : la réponse ne sert qu'à suivre.
    const payload = JSON.stringify(ok.body);
    expect(payload).not.toContain('@');
    expect(payload).not.toContain('"fullName"');
    expect(payload).not.toContain('"price"');
  });

  it('la recherche de client par téléphone n’existe plus', async () => {
    const res = await http().get('/api/public/client').query({ phone: '060000001' });
    // 400 : paramètre de suivi manquant, et non plus une liste de clients.
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body)).not.toContain('fullName');
  });

  it('le suivi d’un colis fonctionne sans session et ne divulgue pas les contacts', async () => {
    const tracking = DEMO_TRACKING;
    const res = await http().get(`/api/shipments/track/${encodeURIComponent(tracking)}`).expect(200);
    expect(res.body.trackingNumber).toBe(tracking);
    expect(JSON.stringify(res.body)).not.toContain('+243 810 000 02');
    // La fin du téléphone est le second facteur : jamais dans le suivi public.
    expect(JSON.stringify(res.body)).not.toMatch(/phoneEnding|contactEnding/);
  });

  it('l’aperçu public du dernier colis reste anonyme', async () => {
    const latest = await http().get('/api/public/latest').expect(200);
    expect(latest.body.shipment.trackingNumber).toContain('•');
    expect(JSON.stringify(latest.body)).not.toMatch(/phoneEnding|contactEnding/);
  });

  it('un numéro inconnu renvoie 404', async () => {
    await http().get('/api/shipments/track/MB-0000-000000').expect(404);
  });

  it('les routes de gestion refusent une requête sans jeton (401)', async () => {
    for (const path of ['/api/shipments', '/api/customers', '/api/users', '/api/audit']) {
      const res = await http().get(path);
      expect(res.status, `${path} sans jeton`).toBe(401);
    }
  });
});

describe('Espace client — comptes et demandes', () => {
  it('un jeton sans fiche équipe n’ouvre aucune route d’administration', async () => {
    // Un client possède un compte Firebase mais aucune fiche `users` : le garde
    // refuse au lieu de le provisionner comme membre du personnel.
    for (const path of ['/api/shipments', '/api/customers', '/api/delivery-requests']) {
      const res = await http()
        .get(path)
        .set({ Authorization: 'Bearer inconnu' });
      expect(res.status, `${path} sans session`).toBe(401);
    }
  });

  it('l’espace client exige une session (401)', async () => {
    for (const path of ['/api/client/me', '/api/client/shipments', '/api/client/requests']) {
      await http().get(path).expect(401);
    }
    await http().post('/api/client/requests').send({}).expect(401);
  });

  it('la file des demandes est réservée aux profils clients (403 pour un livreur)', async () => {
    const res = await http().get('/api/delivery-requests').set(auth('COURIER'));
    expect(res.status).toBe(403);
  });

  it('l’inscription en ligne valide ses entrées (400)', async () => {
    // Mot de passe trop court et absence d'e-mail : refusés par le DTO.
    await http()
      .post('/api/public/register')
      .send({ fullName: 'Court', phone: '+243810000089', email: 'court@example.com', password: 'court' })
      .expect(400);

    await http()
      .post('/api/public/register')
      .send({ fullName: 'Sans Mail', phone: '+243810000088', password: 'motdepasse' })
      .expect(400);
  });
});

describe('Session et comptes', () => {
  it('GET /api/auth/me décrit le rôle et les permissions', async () => {
    const res = await http().get('/api/auth/me').set(auth('MANAGER')).expect(200);
    expect(res.body.role).toBe('MANAGER');
    expect(Array.isArray(res.body.permissions)).toBe(true);
  });

  it('un compte désactivé est refusé (403), jamais traité comme un invité', async () => {
    await http().get('/api/shipments').set(auth('DISABLED')).expect(403);
  });

  it('un jeton inconnu est rejeté (401)', async () => {
    await http().get('/api/shipments').set({ Authorization: 'Bearer inconnu' }).expect(401);
  });
});

describe('ADMIN — accès complet', () => {
  it('lit toutes les familles de données', async () => {
    for (const path of [
      '/api/shipments',
      '/api/shipments/stats',
      '/api/customers',
      '/api/agencies',
      '/api/users',
      '/api/users/overview',
      '/api/audit',
      '/api/newsletter/audience',
      '/api/site',
      '/api/notifications/status',
    ]) {
      const res = await http().get(path).set(auth('ADMIN'));
      expect(res.status, `${path} (ADMIN)`).toBe(200);
    }
  });

  it('crée un client, le retrouve, puis le supprime', async () => {
    const unique = Date.now().toString().slice(-7);
    const created = await http()
      .post('/api/customers')
      .set(auth('ADMIN'))
      .send({ fullName: `Client Test ${unique}`, phone: `+243810${unique}` });

    expect([200, 201]).toContain(created.status);
    const id = created.body.id as string;
    expect(id).toBeTruthy();

    const fetched = await http().get(`/api/customers/${id}`).set(auth('ADMIN')).expect(200);
    expect(fetched.body.fullName).toContain('Client Test');

    await http().delete(`/api/customers/${id}`).set(auth('ADMIN')).expect(204);
  });

  it('rejette une charge invalide (400) au lieu de créer une fiche vide', async () => {
    const res = await http().post('/api/customers').set(auth('ADMIN')).send({});
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body)).toMatch(/fullName|phone/);
  });

  it('rejette un champ inconnu (400) — pas de pollution silencieuse', async () => {
    const res = await http()
      .post('/api/customers')
      .set(auth('ADMIN'))
      .send({ fullName: 'Test', phone: '+243810000099', role: 'ADMIN' });
    expect(res.status).toBe(400);
  });

  it('fait avancer un colis dans l’ordre des statuts autorisés', async () => {
    const list = await http().get('/api/shipments').set(auth('ADMIN')).expect(200);
    const pending = listOf(list.body).find((s) => s.status === 'PENDING');
    expect(pending).toBeDefined();

    const id = pending!.id as string;

    // Sauter une étape est refusé : PENDING ne mène qu'à CONFIRMED ou CANCELLED.
    const skipped = await http()
      .patch(`/api/shipments/${id}/status`)
      .set(auth('ADMIN'))
      .send({ status: 'DELIVERED' });
    expect(skipped.status).toBe(400);

    for (const status of ['CONFIRMED', 'PICKED_UP', 'IN_TRANSIT']) {
      const changed = await http()
        .patch(`/api/shipments/${id}/status`)
        .set(auth('ADMIN'))
        .send({ status });
      expect([200, 201], `transition vers ${status}`).toContain(changed.status);
    }

    const detail = await http().get(`/api/shipments/${id}`).set(auth('ADMIN')).expect(200);
    expect(detail.body.status).toBe('IN_TRANSIT');

    // L'étiquette scannée ouvre ce même colis ; sans session, rien ne répond.
    const label = `/api/shipments/scan/${detail.body.trackingNumber}`;
    const scanned = await http().get(label).set(auth('ADMIN')).expect(200);
    expect(scanned.body).toMatchObject({ id, next: ['OUT_FOR_DELIVERY'], deliverable: true });
    await http().get(label).expect(401);
    await http().get(`/api/shipments/${id}/proof`).expect(401);

    const audit = await http().get('/api/audit?limit=50').set(auth('ADMIN')).expect(200);
    expect(Array.isArray(audit.body.entries)).toBe(true);
  });
});

describe('MANAGER — responsable de pays', () => {
  it('lit expéditions, clients, équipe et historique', async () => {
    for (const path of ['/api/shipments', '/api/customers', '/api/users', '/api/audit']) {
      const res = await http().get(path).set(auth('MANAGER'));
      expect(res.status, `${path} (MANAGER)`).toBe(200);
    }
  });

  it('ne voit que les colis de ses pays (CD, CG, RW)', async () => {
    const res = await http().get('/api/shipments?pageSize=100').set(auth('MANAGER')).expect(200);
    const items = listOf(res.body);
    expect(items.length).toBeGreaterThan(0);
    for (const shipment of items) {
      const countries = [shipment.originCountry, shipment.destinationCountry];
      expect(countries.some((c) => ['CD', 'CG', 'RW'].includes(c as string))).toBe(true);
    }
  });

  it('ne modifie pas les réglages publics du site (403)', async () => {
    await http()
      .patch('/api/site')
      .set(auth('MANAGER'))
      .send({ brandName: 'Test' })
      .expect(403);
  });

  it('peut envoyer la newsletter (simulation)', async () => {
    const res = await http().post('/api/newsletter/send').set(auth('MANAGER')).send({
      subject: 'Test interne',
      body: 'Ceci est une simulation de test, aucun message ne part.',
      send: false,
    });
    expect([200, 201]).toContain(res.status);
  });
});

describe('RÉSEAU — pays, villes, sites et zones administrables', () => {
  it('liste le réseau et sa synthèse', async () => {
    const overview = await http().get('/api/network/overview').set(auth('ADMIN')).expect(200);
    expect(overview.body.countries.total).toBeGreaterThan(0);
    expect(overview.body.sites.total).toBeGreaterThan(0);

    for (const path of ['/api/network/countries', '/api/network/cities', '/api/network/sites', '/api/network/zones']) {
      const res = await http().get(path).set(auth('AGENT'));
      expect(res.status, `${path} (AGENT)`).toBe(200);
    }
  });

  it('ouvre un nouveau pays, sa ville, une zone et un bureau international', async () => {
    const created = await http()
      .post('/api/network/countries')
      .set(auth('ADMIN'))
      .send({ code: 'TG', name: 'Togo', dialCode: '+228', currency: 'xof' })
      .expect([200, 201]);

    expect(created.body.code).toBe('TG');
    expect(created.body.currency).toBe('XOF');

    const city = await http()
      .post('/api/network/cities')
      .set(auth('ADMIN'))
      .send({ country: 'TG', name: 'Lomé' })
      .expect([200, 201]);
    expect(city.body.country).toBe('TG');

    const zone = await http()
      .post('/api/network/zones')
      .set(auth('ADMIN'))
      .send({ name: 'Port de Lomé', country: 'TG', city: 'Lomé' })
      .expect([200, 201]);
    expect(zone.body.country).toBe('TG');

    const site = await http()
      .post('/api/network/sites')
      .set(auth('ADMIN'))
      .send({
        code: 'LOM',
        name: 'Bureau international de Lomé',
        type: 'OFFICE',
        country: 'TG',
        city: 'Lomé',
        address: 'Boulevard du Mono',
      })
      .expect([200, 201]);

    expect(site.body.type).toBe('OFFICE');

    // Le site apparaît dans la liste, avec son type, et la ville a été ajoutée
    // au référentiel automatiquement.
    const sites = await http().get('/api/network/sites?country=TG').set(auth('ADMIN')).expect(200);
    expect(listOf(sites.body).map((item) => item.code)).toContain('LOM');

    const cities = await http().get('/api/network/cities?country=TG').set(auth('ADMIN')).expect(200);
    expect(listOf(cities.body).map((item) => item.name)).toContain('Lomé');
  });

  it('refuse un pays non ouvert au réseau et un code pays invalide (400)', async () => {
    await http()
      .post('/api/network/sites')
      .set(auth('ADMIN'))
      .send({ code: 'XX1', name: 'Site hors réseau', type: 'OFFICE', country: 'ZZ', city: 'Nulle part' })
      .expect(400);

    await http()
      .post('/api/network/countries')
      .set(auth('ADMIN'))
      .send({ code: 'Congo', name: 'Congo' })
      .expect(400);
  });

  it('réserve l’ouverture d’un pays aux profils réseau (403 pour un agent)', async () => {
    await http()
      .post('/api/network/countries')
      .set(auth('AGENT'))
      .send({ code: 'SN', name: 'Sénégal' })
      .expect(403);
  });
});

describe('ADMIN — créer une agence avec son pays et son responsable', () => {
  it('enregistre le pays demandé et rattache le responsable à l’agence', async () => {
    const unique = Date.now().toString().slice(-7);
    const res = await http()
      .post('/api/agencies')
      .set(auth('SUPER'))
      .send({
        code: `T${unique.slice(-4)}`,
        name: `Agence Test ${unique}`,
        city: 'Goma',
        country: 'cd',
        phone: '+243 900 000 000',
        address: 'Avenue du Lac, Goma',
        admin: {
          fullName: `Responsable Test ${unique}`,
          email: `responsable.${unique}@muanabitinda.test`,
          phone: '+243 900 000 001',
          password: 'motdepasse123',
        },
      });

    expect([200, 201]).toContain(res.status);
    // Le pays est normalisé en majuscules : « cd » devient « CD ».
    expect(res.body.country).toBe('CD');
    expect(res.body.admin).toBeTruthy();
    expect(res.body.admin.email).toBe(`responsable.${unique}@muanabitinda.test`);

    // La fiche équipe existe, rattachée à la nouvelle agence.
    const team = await http().get('/api/users?pageSize=100').set(auth('SUPER')).expect(200);
    const member = listOf(team.body).find(
      (user) => user.email === `responsable.${unique}@muanabitinda.test`,
    );
    expect(member).toBeTruthy();
    expect(member!.agencyId).toBe(res.body.id);
    expect(member!.role).toBe('MANAGER');
    expect(member!.countries).toEqual(['CD']);
  });

  it('refuse une agence sans pays (400)', async () => {
    const unique = Date.now().toString().slice(-7);
    const res = await http().post('/api/agencies').set(auth('ADMIN')).send({
      code: `X${unique.slice(-4)}`,
      name: `Agence sans pays ${unique}`,
      city: 'Goma',
      country: 'Congo',
    });
    expect(res.status).toBe(400);
  });

  it('refuse un responsable sans e-mail valide (400)', async () => {
    const unique = Date.now().toString().slice(-7);
    const res = await http()
      .post('/api/agencies')
      .set(auth('ADMIN'))
      .send({
        code: `Y${unique.slice(-4)}`,
        name: `Agence test ${unique}`,
        city: 'Goma',
        country: 'CD',
        admin: { fullName: 'Sans email', email: 'pas-un-email' },
      });
    expect(res.status).toBe(400);
  });
});

describe('Personnel — ajouté par le super administrateur, et lui seul', () => {
  const recruit = (tag: string) => ({
    email: `recrue.${tag}.${Date.now()}@muanabitinda.test`,
    fullName: 'Recrue Test',
    role: 'AGENT',
    countries: ['CD'],
  });

  it('refuse l’ajout, le retrait et la remise d’accès à tous les autres rôles', async () => {
    const target = demoUsers().find((user) => user.role === 'AGENT' && user.isActive)!;
    for (const role of ['ADMIN', 'MANAGER', 'AGENT', 'COURIER'] as const) {
      await http().post('/api/users').set(auth(role)).send(recruit(role)).expect(403);
      await http().delete(`/api/users/${target.id}`).set(auth(role)).expect(403);
      await http().post(`/api/users/${target.id}/access`).set(auth(role)).expect(403);
      await http()
        .post('/api/agencies/11111111-1111-4111-8111-111111111111/manager')
        .set(auth(role))
        .send({ fullName: 'Recrue', email: 'recrue@muanabitinda.test' })
        .expect(403);
    }
    await http().post('/api/users').send(recruit('anonyme')).expect(401);
    expect(demoUsers().some((user) => user.email.startsWith('recrue.'))).toBe(false);
  });

  it('refuse un responsable glissé dans la création d’une agence', async () => {
    await http()
      .post('/api/agencies')
      .set(auth('ADMIN'))
      .send({
        code: 'NOPE1',
        name: 'Agence sans droit',
        city: 'Goma',
        country: 'CD',
        admin: { fullName: 'Recrue Test', email: 'recrue@muanabitinda.test' },
      })
      .expect(403);
  });

  it('empêche un responsable de s’attribuer un rôle', async () => {
    const manager = demoUsers().find((user) => user.role === 'MANAGER')!;
    await http()
      .patch(`/api/users/${manager.id}`)
      .set(auth('MANAGER'))
      .send({ role: 'SUPER_ADMIN' })
      .expect(403);
    expect(manager.role).toBe('MANAGER');
  });

  it('accepte l’ajout par le super administrateur et le signale à l’écran', async () => {
    const res = await http().post('/api/users').set(auth('SUPER')).send(recruit('ok'));
    expect(res.status).toBe(201);
    await http().delete(`/api/users/${res.body.id}`).set(auth('SUPER')).expect(204);

    const me = await http().get('/api/auth/me').set(auth('SUPER')).expect(200);
    expect(me.body.canManageStaff).toBe(true);
    const admin = await http().get('/api/auth/me').set(auth('ADMIN')).expect(200);
    expect(admin.body.canManageStaff).toBe(false);
  });
});

describe('AGENT — son agence', () => {
  it('lit ses colis, les clients et les agences (pour le guichet)', async () => {
    for (const path of ['/api/shipments', '/api/shipments/stats', '/api/customers', '/api/agencies']) {
      const res = await http().get(path).set(auth('AGENT'));
      expect(res.status, `${path} (AGENT)`).toBe(200);
    }
  });

  it('ne gère ni l’équipe, ni les agences, ni l’historique, ni les réglages', async () => {
    await http().get('/api/audit').set(auth('AGENT')).expect(403);
    // La lecture des réglages est publique (le site en affiche les coordonnées),
    // mais leur modification est réservée à l'administrateur.
    await http().get('/api/site').expect(200);
    await http()
      .patch('/api/site')
      .set(auth('AGENT'))
      .send({ brandName: 'Test agent' })
      .expect(403);
    await http()
      .patch('/api/agencies/11111111-1111-4111-8111-111111111111')
      .set(auth('AGENT'))
      .send({ name: 'Agence renommée par un agent' })
      .expect(403);
  });

  it('ne peut pas modifier une expédition (pas de permission shipments.update)', async () => {
    const list = await http().get('/api/shipments').set(auth('AGENT')).expect(200);
    const shipment = listOf(list.body)[0];
    await http()
      .patch(`/api/shipments/${shipment.id as string}`)
      .set(auth('AGENT'))
      .send({ description: 'modifié par un agent' })
      .expect(403);
  });

  it('ne voit pas les colis d’une autre agence : la fiche détaillée répond 404', async () => {
    const adminList = await http().get('/api/shipments?pageSize=100').set(auth('ADMIN')).expect(200);
    const agentList = await http().get('/api/shipments?pageSize=100').set(auth('AGENT')).expect(200);
    const visible = new Set(listOf(agentList.body).map((s) => s.id));

    const outside = listOf(adminList.body).find((s) => !visible.has(s.id));
    if (outside) {
      await http().get(`/api/shipments/${outside.id as string}`).set(auth('AGENT')).expect(404);
    }
  });
});

describe('Décaissements — direction financière seulement', () => {
  it('la direction lit la liste, le reste du personnel est refusé', async () => {
    await http().get('/api/shop/payouts').set(auth('ADMIN')).expect(200);
    for (const role of ['MANAGER', 'AGENT', 'COURIER'] as const) {
      await http().get('/api/shop/payouts').set(auth(role)).expect(403);
      await http().post('/api/shop/payouts/x/send').set(auth(role)).expect(403);
    }
    await http().get('/api/shop/payouts').expect(401);
  });

  it('un compte sans boutique n’a pas de portefeuille', async () => {
    await http().get('/api/shop/vendor/wallet').set(auth('AGENT')).expect(403);
    await http().get('/api/shop/vendor/wallet').expect(401);
  });
});

describe('COURIER — ses livraisons', () => {
  it('ne voit que les colis qui lui sont affectés', async () => {
    const member = memberFor(TOKENS.COURIER);
    const res = await http().get('/api/shipments?pageSize=100').set(auth('COURIER')).expect(200);
    const items = listOf(res.body);
    expect(items.length).toBeGreaterThan(0);
    for (const shipment of items) {
      const courier = shipment.courier as { id?: string } | null | undefined;
      expect(courier?.id).toBe(member.id);
    }
  });

  it('ouvre la fiche d’un de ses colis, mais pas celle d’un autre', async () => {
    const mine = await http().get('/api/shipments?pageSize=100').set(auth('COURIER')).expect(200);
    const own = listOf(mine.body)[0];
    if (own) {
      await http().get(`/api/shipments/${own.id as string}`).set(auth('COURIER')).expect(200);
    }

    const all = await http().get('/api/shipments?pageSize=100').set(auth('ADMIN')).expect(200);
    const ids = new Set(listOf(mine.body).map((s) => s.id));
    const other = listOf(all.body).find((s) => !ids.has(s.id));
    if (other) {
      await http().get(`/api/shipments/${other.id as string}`).set(auth('COURIER')).expect(404);
    }
  });

  it('ne peut ni créer un colis, ni gérer les clients (403)', async () => {
    await http().post('/api/shipments').set(auth('COURIER')).send({}).expect(403);
    await http().get('/api/audit').set(auth('COURIER')).expect(403);
    await http()
      .post('/api/customers')
      .set(auth('COURIER'))
      .send({ fullName: 'Test', phone: '+243810000001' })
      .expect(403);
  });
});

describe('Cohérence des données de démonstration', () => {
  it('le magasin de démonstration contient des colis affectés à un livreur', () => {
    const withCourier = demoDb().shipments.filter((s) => s.courierId);
    expect(withCourier.length).toBeGreaterThan(0);
    expect(withCourier.some((s) => s.courierId === '55555555-5555-4555-8555-555555555555')).toBe(
      true,
    );
  });

  it('chaque colis a un numéro de suivi unique', () => {
    const numbers = demoDb().shipments.map((s) => s.trackingNumber);
    expect(new Set(numbers).size).toBe(numbers.length);
  });
});
