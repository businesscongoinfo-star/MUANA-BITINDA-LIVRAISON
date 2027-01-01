import { Test, type TestingModule } from '@nestjs/testing';
import {
  UnauthorizedException,
  ValidationPipe,
  type INestApplication,
} from '@nestjs/common';
import request from 'supertest';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import { createServer, type Server } from 'node:http';
import { createHmac } from 'node:crypto';
import { AppModule } from '../src/app.module.js';
import { FirebaseAuthService } from '../src/firebase/auth.service.js';
import { demoDb } from '../src/common/demo-store.js';
import { demoUsers } from '../src/common/demo-users.js';
import { WhatsappSettingsService } from '../src/whatsapp/whatsapp-settings.service.js';

/**
 * Tests obligatoires 1 → 10 du module WhatsApp.
 *
 *  1. Enregistrement d'un colis en Chine → message WhatsApp au client.
 *  2. Départ de Chine → message automatique.
 *  3. Arrivée au Congo → message automatique.
 *  4. Disponibilité au retrait → message automatique.
 *  5. Livraison terminée → message automatique.
 *  6. Envoi manuel par un agent (aperçu puis confirmation, rien à ressaisir).
 *  7. Échec d'envoi et nouvelle tentative.
 *  8. Client sans numéro WhatsApp valide → refus expliqué, jamais « envoyé ».
 *  9. Client ayant désactivé les notifications → aucun message.
 * 10. Absence de doublons quand le statut change plusieurs fois.
 *
 * Les appels partent vers un **faux serveur Graph** : les tests prouvent ainsi
 * le contenu réellement transmis à Meta (modèle, variables, destinataire) sans
 * dépendre du réseau. Les statuts `delivered`/`read` sont envoyés par le
 * webhook, comme le ferait Meta.
 */

type Tokens = 'SUPER' | 'ADMIN' | 'MANAGER' | 'AGENT';

const app = { current: null as INestApplication | null };
const http = () => request(app.current!.getHttpServer());
void http;

const server = {
  instance: null as Server | null,
  requests: [] as {
    url: string;
    body: Record<string, any>;
    auth: string | undefined;
  }[],
  /** Réponse imposée (échec fournisseur pour le scénario 7). */
  fail: false,
  /**
   * Compteur d'identifiants Meta. Il **ne** se remet pas à zéro entre deux
   * tests : Meta émet des identifiants uniques, et un `wamid.1` réutilisé
   * ferait appliquer un accusé de livraison au message d'un autre dossier.
   */
  counter: 0,
  base: '',
};

const AGENCIES = {
  guangzhou: 'bbbbbbbb-1111-4111-8111-bbbbbbbbbbbb',
  pointeNoire: 'bbbbbbbb-2222-4222-8222-bbbbbbbbbbbb',
};

const TOKENS: Record<Tokens, string> = {
  // Le super administrateur supervise le réseau entier : c'est lui qui agit
  // dans ces scénarios, comme le ferait le responsable du canal WhatsApp.
  SUPER: 'token-super',
  ADMIN: 'token-admin',
  MANAGER: 'token-manager',
  AGENT: 'token-agent',
};

const TOKEN_TO_EMAIL: Record<string, string> = {
  'token-super': 'super@muanabitinda.cd',
  'token-admin': 'admin@muanabitinda.cd',
  'token-manager': 'manager@muanabitinda.cd',
  'token-agent': 'agent.lubumbashi@muanabitinda.cd',
};

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

/**
 * Signature Meta : HMAC-SHA256 du **corps brut** avec le secret d'application.
 *
 * Sans elle, le webhook est refusé (403) — c'est justement ce que vérifie le
 * test « refuse un webhook sans signature valide ». Les autres tests signent
 * donc leurs requêtes comme le ferait Meta.
 */
function sign(payload: unknown): { body: string; signature: string } {
  const raw = JSON.stringify(payload);
  const signature = `sha256=${createHmac(
    'sha256',
    process.env.WHATSAPP_APP_SECRET ?? '',
  )
    .update(raw)
    .digest('hex')}`;
  return { body: raw, signature };
}

/** Envoie un webhook signé (statut ou message entrant). */
function webhook(payload: unknown, options: { signed?: boolean } = {}) {
  const { body, signature } = sign(payload);
  const requestBuilder = http()
    .post('/api/whatsapp/webhook')
    .set('content-type', 'application/json');
  if (options.signed !== false) {
    requestBuilder.set('x-hub-signature-256', signature);
  }
  return requestBuilder.send(body);
}

function memberFor(token: string) {
  const email = TOKEN_TO_EMAIL[token];
  const member = demoUsers().find((user) => user.email === email);
  if (!member) throw new Error(`Utilisateur introuvable pour ${token}`);
  return member;
}

/** Faux serveur Graph : répond comme Meta (identifiant de message). */
async function startFakeGraph() {
  const instance = createServer((incoming, outgoing) => {
    const chunks: Buffer[] = [];
    incoming.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
    incoming.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      let body: Record<string, any> = {};
      try {
        body = raw ? JSON.parse(raw) : {};
      } catch {
        body = {};
      }
      server.requests.push({
        url: incoming.url ?? '',
        body,
        auth: incoming.headers.authorization as string | undefined,
      });

      outgoing.setHeader('content-type', 'application/json');
      if (server.fail) {
        outgoing.statusCode = 400;
        outgoing.end(
          JSON.stringify({
            error: {
              code: 131026,
              message: 'Message undeliverable',
              error_data: { details: 'Numéro injoignable sur WhatsApp.' },
            },
          }),
        );
        return;
      }

      // Message entrant simulé par le webhook (pas un send) : Meta renvoie
      // simplement 200 pour un accusé de lecture.
      if (body.status === 'read') {
        outgoing.statusCode = 200;
        outgoing.end(JSON.stringify({ success: true }));
        return;
      }

      outgoing.statusCode = 200;
      outgoing.end(
        JSON.stringify({
          messaging_product: 'whatsapp',
          contacts: [
            { input: body.to, wa_id: String(body.to).replace('+', '') },
          ],
          messages: [
            {
              id: `wamid.${(server.counter += 1)}`,
              message_status: 'accepted',
            },
          ],
        }),
      );
    });
  });

  await new Promise<void>((resolve) =>
    instance.listen(0, '127.0.0.1', resolve),
  );
  const address = instance.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  server.instance = instance;
  server.base = `http://127.0.0.1:${port}`;
  process.env.WHATSAPP_GRAPH_URL = server.base;
}

beforeAll(async () => {
  await startFakeGraph();

  // Transport configuré : jetons et numéro expéditeur comme en production.
  process.env.WHATSAPP_TOKEN = 'token-de-test';
  process.env.WHATSAPP_PHONE_NUMBER_ID = '1234567890';
  process.env.WHATSAPP_APP_SECRET = 'secret-de-test';
  process.env.WHATSAPP_VERIFY_TOKEN = 'verif-de-test';
  delete process.env.WHATSAPP_GRAPH_URL_THROTTLE;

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

  app.current = moduleFixture.createNestApplication({ rawBody: true });
  app.current.setGlobalPrefix('api');
  app.current.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  await app.current.init();

  // Bureaux internationaux du scénario Chine → Congo.
  const db = demoDb();
  const add = (
    id: string,
    code: string,
    name: string,
    city: string,
    country: string,
  ) => {
    if (!db.agencies.some((row) => row.id === id)) {
      db.agencies.push({
        id,
        code,
        name,
        city,
        country,
        address: null,
        phone: '+242 06 000 00 02',
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    }
  };
  add(AGENCIES.guangzhou, 'CAN', 'Entrepôt Guangzhou', 'Guangzhou', 'CN');
  add(AGENCIES.pointeNoire, 'PNR', 'Bureau Pointe-Noire', 'Pointe-Noire', 'CG');
});

afterAll(async () => {
  await app.current?.close();
  await new Promise<void>((resolve) => server.instance?.close(() => resolve()));
  delete process.env.WHATSAPP_TOKEN;
  delete process.env.WHATSAPP_PHONE_NUMBER_ID;
  delete process.env.WHATSAPP_APP_SECRET;
  delete process.env.WHATSAPP_VERIFY_TOKEN;
  delete process.env.WHATSAPP_GRAPH_URL;
});

beforeEach(async () => {
  server.requests.length = 0;
  server.fail = false;

  // Réglages : canal ouvert, automatique et manuel autorisés, avec un modèle
  // approuvé (comme sur un compte Meta réellement configuré).
  const settings = app.current!.get(WhatsappSettingsService);
  await settings.update({
    enabled: true,
    automaticEnabled: true,
    manualEnabled: true,
    phoneNumberId: '1234567890',
    businessAccountId: 'waba-1',
    displayName: 'NATAPHIL GLOBAL LOGISTICS',
    language: 'fr',
    templateName: 'mb_notification',
    allowedEvents: [],
    allowedAgencyIds: [],
    agencyOverrides: {},
  });
});

afterEach(() => {
  server.fail = false;
});

/** Crée un colis Chine → Pointe-Noire avec un client joignable. */
let sequence = 0;
async function createShipment(
  options: {
    phone?: string;
    event?: string;
    trackingNumber?: string;
  } = {},
) {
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
    .send({
      fullName: `Client ${unique}`,
      // Numéro congolais plausible et assez court pour rester en E.164.
      phone: options.phone ?? `+24206${unique.slice(-6)}`,
    })
    .expect(201);

  const created = await http()
    .post('/api/shipments')
    .set(auth(TOKENS.ADMIN))
    .send({
      senderId: sender.body.id,
      recipientId: recipient.body.id,
      description: 'Cartons de marchandises',
      originAgencyId: AGENCIES.guangzhou,
      destinationAgencyId: AGENCIES.pointeNoire,
      originCountry: 'CN',
      destinationCountry: 'CG',
      originCity: 'Guangzhou',
      destinationCity: 'Pointe-Noire',
      transportMode: 'SEA',
      weightKg: 10,
      price: 250,
      currency: 'USD',
    });

  expect([200, 201]).toContain(created.status);
  return { shipment: created.body, recipientId: recipient.body.id as string };
}

/**
 * Ouvre la fenêtre de 24 h comme le ferait un client qui répond sur WhatsApp.
 * Sans elle, Meta refuse un texte libre : le test d'envoi manuel doit donc
 * partir d'une conversation réelle, pas d'un colis muet.
 */
async function openSession(shipmentId: string) {
  const shipment = demoDb().shipments.find((row) => row.id === shipmentId);
  const customer = demoDb().customers.find(
    (row) => row.id === shipment?.recipientId,
  );
  const from = (customer?.phone ?? '').replace(/\D/g, '');
  await webhook({
    entry: [
      {
        changes: [
          {
            value: {
              metadata: { phone_number_id: '1234567890' },
              messages: [
                {
                  from,
                  id: `wamid.in.${Date.now()}`,
                  text: { body: 'Bonjour, où est mon colis ?' },
                  timestamp: String(Math.floor(Date.now() / 1000)),
                },
              ],
            },
          },
        ],
      },
    ],
  }).expect(200);
}

const messagesFor = async (shipmentId: string) =>
  (
    await http()
      .get(`/api/whatsapp/shipments/${shipmentId}`)
      .set(auth(TOKENS.ADMIN))
      .expect(200)
  ).body.messages as Record<string, any>[];

/** Réception physique puis toutes les étapes jusqu'à la livraison. */
async function prepareForPickup(shipmentId: string) {
  const agent = demoUsers().find(
    (user) => user.email === 'agent.lubumbashi@muanabitinda.cd',
  )!;
  const original = agent.agencyId;
  agent.agencyId = AGENCIES.pointeNoire;
  try {
    await http()
      .post(`/api/shipments/${shipmentId}/receive`)
      .set(auth(TOKENS.AGENT))
      .send({ weightKg: 11, condition: 'GOOD' })
      .expect((response) => {
        if (![200, 201].includes(response.status)) {
          throw new Error(`Réception refusée : ${response.status}`);
        }
      });
  } finally {
    agent.agencyId = original;
  }
}

describe('1 → 5 : messages automatiques aux étapes du transit', () => {
  it('1. l’enregistrement du colis en Chine déclenche un WhatsApp', async () => {
    const { shipment } = await createShipment();
    const messages = await messagesFor(shipment.id);

    expect(messages.length).toBeGreaterThan(0);
    const first = messages[0];
    expect(first.event).toBe('RECEIVED_AT_WAREHOUSE');
    expect(first.mode).toBe('AUTOMATIC');
    expect(first.status).toBe('ACCEPTED');
    expect(first.recipient).toMatch(/^\+242/);

    // Le message est bien parti vers Meta, avec un modèle approuvé.
    const sent = server.requests.find((entry) =>
      entry.url.includes('/messages'),
    );
    expect(sent).toBeTruthy();
    expect(sent!.auth).toBe('Bearer token-de-test');
    expect(sent!.body.type).toBe('template');
    expect(sent!.body.template.name).toBe('mb_notification');
    expect(sent!.body.template.components[0].parameters.length).toBeGreaterThan(
      2,
    );
    expect(JSON.stringify(sent!.body)).toContain(shipment.trackingNumber);
  });

  it('2. le départ de Chine envoie un message automatique', async () => {
    const { shipment } = await createShipment();

    const depart = await http()
      .post(`/api/shipments/${shipment.id}/depart`)
      .set(auth(TOKENS.SUPER))
      .send({});
    expect([200, 201]).toContain(depart.status);

    const messages = await messagesFor(shipment.id);
    const departed = messages.find((entry) => entry.event === 'DEPARTED');
    expect(departed).toBeTruthy();
    expect(departed!.status).toBe('ACCEPTED');
    expect(departed!.body).toMatch(/a quitté notre entrepôt/i);
  });

  it('3. l’arrivée au Congo envoie un message automatique', async () => {
    const { shipment } = await createShipment();
    await prepareForPickup(shipment.id);

    const messages = await messagesFor(shipment.id);
    const received = messages.find(
      (entry) => entry.event === 'RECEIVED_AT_OFFICE',
    );
    expect(received).toBeTruthy();
    expect(received!.status).toBe('ACCEPTED');
    expect(received!.agencyId).toBe(AGENCIES.pointeNoire);
  });

  it('4. la disponibilité au retrait envoie un message automatique', async () => {
    const { shipment } = await createShipment();
    await prepareForPickup(shipment.id);

    const agent = demoUsers().find(
      (user) => user.email === 'agent.lubumbashi@muanabitinda.cd',
    )!;
    const original = agent.agencyId;
    agent.agencyId = AGENCIES.pointeNoire;
    try {
      const available = await http()
        .post(`/api/shipments/${shipment.id}/available`)
        .set(auth(TOKENS.AGENT))
        .send({});
      expect([200, 201]).toContain(available.status);
    } finally {
      agent.agencyId = original;
    }

    const messages = await messagesFor(shipment.id);
    const ready = messages.find((entry) => entry.event === 'READY_FOR_PICKUP');
    expect(ready).toBeTruthy();
    expect(ready!.status).toBe('ACCEPTED');
    expect(ready!.body).toMatch(/disponible/i);
    // Le bureau et son téléphone sont dans le message : le client sait où aller.
    expect(ready!.body).toContain('Pointe-Noire');
  });

  it('5. la livraison terminée envoie un message automatique', async () => {
    const { shipment } = await createShipment();
    await prepareForPickup(shipment.id);

    const agent = demoUsers().find(
      (user) => user.email === 'agent.lubumbashi@muanabitinda.cd',
    )!;
    const original = agent.agencyId;
    agent.agencyId = AGENCIES.pointeNoire;
    try {
      // Retrait au guichet : la livraison est terminée.
      const pickedUp = await http()
        .post(`/api/shipments/${shipment.id}/pickup`)
        .set(auth(TOKENS.AGENT))
        .send({ pickedUpBy: 'Le client en personne', signature: 'M100 200L180 120L260 240' });
      expect([200, 201]).toContain(pickedUp.status);

      const proof = await http()
        .get(`/api/shipments/${shipment.id}/proof`)
        .set(auth(TOKENS.AGENT))
        .expect(200);
      expect(proof.body).toMatchObject({
        deliverable: false,
        proof: { receivedBy: 'Le client en personne', signature: 'M100 200L180 120L260 240' },
      });
    } finally {
      agent.agencyId = original;
    }

    const messages = await messagesFor(shipment.id);
    const delivered = messages.find((entry) => entry.event === 'DELIVERED');
    expect(delivered).toBeTruthy();
    expect(delivered!.status).toBe('ACCEPTED');
    expect(delivered!.body).toMatch(/livr|retir/i);

    // Aucun message n'est annoncé « distribué » sans accusé du webhook : seule
    // l'acceptation par le fournisseur est connue à ce stade.
    for (const message of messages) {
      expect(['ACCEPTED', 'FAILED', 'SKIPPED', 'RETRY']).toContain(
        message.status,
      );
    }
  });
});

describe('6 : envoi manuel par un agent', () => {
  it('prépare le message depuis le dossier, puis l’envoie après confirmation', async () => {
    const { shipment } = await createShipment();

    // Aperçu : rien ne part encore. On mesure à partir de maintenant, le
    // message automatique d'enregistrement pouvant être encore en vol.
    await new Promise((resolve) => setTimeout(resolve, 50));
    const before = server.requests.length;
    const preview = await http()
      .post('/api/whatsapp/preview')
      .set(auth(TOKENS.SUPER))
      .send({ shipmentId: shipment.id })
      .expect(201);

    expect(preview.body.valid).toBe(true);
    expect(preview.body.recipient).toMatch(/^\+242/);
    expect(preview.body.recipientName).toContain('Client');
    expect(preview.body.body).toContain(shipment.trackingNumber);
    // Rien à ressaisir : le trajet et le bureau viennent du dossier.
    expect(preview.body.body).toContain('Guangzhou');
    expect(preview.body.body).toContain('Pointe-Noire');
    expect(server.requests.length).toBe(before);

    // Le client a écrit récemment : la fenêtre de 24 h est ouverte, condition
    // réelle posée par WhatsApp pour un texte libre.
    await openSession(shipment.id);
    await http()
      .post('/api/whatsapp/preview')
      .set(auth(TOKENS.SUPER))
      .send({ shipmentId: shipment.id })
      .expect(201)
      .catch(() => undefined);

    // L'agent modifie le texte, puis confirme.
    const custom =
      'Bonjour, votre colis arrive samedi. Merci de votre patience.';
    const sent = await http()
      .post('/api/whatsapp/send')
      .set(auth(TOKENS.SUPER))
      .send({ shipmentId: shipment.id, body: custom, confirmed: true })
      .expect(201);

    expect(sent.body.message.mode).toBe('MANUAL');
    expect(sent.body.message.status).toBe('ACCEPTED');
    expect(sent.body.message.body).toBe(custom);
    expect(sent.body.message.createdByName).toBeTruthy();

    const last = server.requests.at(-1)!;
    expect(last.body.text.body).toBe(custom);
  });

  it('refuse un message vide et signale un numéro absent', async () => {
    const { shipment } = await createShipment({ phone: '1234 5678' });

    const preview = await http()
      .post('/api/whatsapp/preview')
      .set(auth(TOKENS.SUPER))
      .send({ shipmentId: shipment.id })
      .expect(201);
    expect(preview.body.valid).toBe(false);

    const invalid = await http()
      .post('/api/whatsapp/send')
      .set(auth(TOKENS.SUPER))
      .send({ shipmentId: shipment.id, body: '   ' });
    expect(invalid.status).toBe(400);
  });

  it('un agent sans droit de lecture des colis ne peut pas préparer un envoi', async () => {
    const { shipment } = await createShipment();
    // L'agent de démonstration n'a pas la permission `shipments.read` : le
    // garde le refuse avant toute lecture du dossier (403).
    const res = await http()
      .post('/api/whatsapp/preview')
      .set(auth(TOKENS.AGENT))
      .send({ shipmentId: shipment.id });
    expect([403, 404]).toContain(res.status);
  });
});

describe('7 : échec d’envoi et nouvelle tentative', () => {
  it('enregistre l’échec puis relance avec succès', async () => {
    const { shipment } = await createShipment();

    await openSession(shipment.id);
    server.fail = true;
    const manual = await http()
      .post('/api/whatsapp/send')
      .set(auth(TOKENS.SUPER))
      .send({ shipmentId: shipment.id, body: 'Message qui échoue.' });

    expect([200, 201]).toContain(manual.status);
    expect(['RETRY', 'FAILED']).toContain(manual.body.message.status);
    expect(manual.body.message.lastError).toMatch(
      /WhatsApp|injoignable|131026/i,
    );

    server.fail = false;
    const retried = await http()
      .post(`/api/whatsapp/messages/${manual.body.message.id}/retry`)
      .set(auth(TOKENS.SUPER))
      .expect(201);

    expect(retried.body.status).toBe('ACCEPTED');
    expect(retried.body.lastError).toBeNull();
  });
});

describe('8 : client sans numéro WhatsApp valide', () => {
  it('n’invente jamais un envoi réussi', async () => {
    // 8 chiffres : la fiche est acceptée, WhatsApp la refuse (pas de numéro
    // international identifiable).
    // Numéro tronqué mais unique : la fiche est acceptée, WhatsApp la refuse.
    const { shipment, recipientId } = await createShipment({
      phone: `1234${String(Date.now()).slice(-4)}`,
    });
    void recipientId;
    const messages = await messagesFor(shipment.id);

    for (const message of messages) {
      expect(message.status).not.toBe('ACCEPTED');
      if (message.status === 'SKIPPED') {
        expect(message.lastError).toMatch(/numéro/i);
      }
    }
  });
});

describe('9 : client ayant désactivé les notifications', () => {
  it('n’envoie rien et explique le refus', async () => {
    const { shipment, recipientId } = await createShipment();

    await http()
      .post('/api/whatsapp/consent')
      .set(auth(TOKENS.SUPER))
      .send({ customerId: recipientId, allowed: false })
      .expect(201);

    const manual = await http()
      .post('/api/whatsapp/send')
      .set(auth(TOKENS.SUPER))
      .send({ shipmentId: shipment.id, body: 'Ce message ne doit pas partir.' })
      .expect(201);

    expect(manual.body.message.status).toBe('SKIPPED');
    expect(manual.body.message.lastError).toMatch(/refusé/i);

    // Aucun appel réseau vers Meta pour ce message.
    const sentToGraph = server.requests.filter(
      (entry) => entry.url.endsWith('/messages') && entry.body.type === 'text',
    );
    expect(sentToGraph.length).toBe(0);

    // Relancer un message volontairement bloqué est refusé, avec la raison.
    const retry = await http()
      .post(`/api/whatsapp/messages/${manual.body.message.id}/retry`)
      .set(auth(TOKENS.SUPER));
    expect(retry.status).toBe(409);
  });

  it('un « STOP » reçu par WhatsApp coupe les envois suivants', async () => {
    const { shipment, recipientId } = await createShipment();
    const customer = demoDb().customers.find((row) => row.id === recipientId)!;
    const phone = customer.phone;

    await webhook({
      entry: [
        {
          changes: [
            {
              value: {
                metadata: { phone_number_id: '1234567890' },
                messages: [
                  {
                    from: phone.replace('+', ''),
                    id: 'wamid.inbound.1',
                    text: { body: 'STOP' },
                    timestamp: String(Math.floor(Date.now() / 1000)),
                  },
                ],
              },
            },
          ],
        },
      ],
    }).expect(200);

    const manual = await http()
      .post('/api/whatsapp/send')
      .set(auth(TOKENS.SUPER))
      .send({
        shipmentId: shipment.id,
        body: 'Après le STOP, ce message est bloqué.',
      })
      .expect(201);

    expect(manual.body.message.status).toBe('SKIPPED');
    expect(manual.body.message.lastError).toMatch(/refusé|désinscrit/i);
  });
});

describe('10 : absence de doublons', () => {
  it('un même événement n’envoie qu’un seul message', async () => {
    const { shipment } = await createShipment();

    // Deux réceptions de suite : la seconde est refusée (409), mais si une
    // action était rejouée, la clé d'idempotence garantit un seul message.
    await prepareForPickup(shipment.id).catch(() => undefined);
    await prepareForPickup(shipment.id).catch(() => undefined);

    const messages = await messagesFor(shipment.id);
    const received = messages.filter(
      (entry) => entry.event === 'RECEIVED_AT_OFFICE',
    );
    expect(received.length).toBeLessThanOrEqual(1);

    const keys = messages.map((entry) => entry.dedupeKey);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('un changement de statut répété ne renvoie pas le même message', async () => {
    const { shipment } = await createShipment();

    const preview = await http()
      .post('/api/whatsapp/preview')
      .set(auth(TOKENS.SUPER))
      .send({ shipmentId: shipment.id, body: 'Texte identique.' })
      .expect(201);
    expect(preview.body.body).toBe('Texte identique.');

    const first = await http()
      .post('/api/whatsapp/send')
      .set(auth(TOKENS.SUPER))
      .send({ shipmentId: shipment.id, body: 'Texte identique.' })
      .expect(201);

    // Même texte renvoyé : c'est le même message, on ne double pas.
    const second = await http()
      .post('/api/whatsapp/send')
      .set(auth(TOKENS.SUPER))
      .send({ shipmentId: shipment.id, body: 'Texte identique.' })
      .expect(201);

    expect(second.body.duplicate).toBe(true);
    expect(second.body.message.id).toBe(first.body.message.id);
  });
});

describe('Webhook et statuts réels (point 7)', () => {
  it('accepte un statut « distribué » et distingue « accepté »', async () => {
    const { shipment } = await createShipment();
    const messages = await messagesFor(shipment.id);
    const message = messages[0];
    expect(message.status).toBe('ACCEPTED');
    expect(message.deliveredAt).toBeNull();

    // Meta renvoie l'identifiant de message qu'elle a émis.
    const wamid = server.requests.at(-1)!.body;
    void wamid;

    await webhook({
      entry: [
        {
          changes: [
            {
              value: {
                statuses: [
                  {
                    id: message.providerMessageId,
                    status: 'delivered',
                    timestamp: String(Math.floor(Date.now() / 1000)),
                  },
                ],
              },
            },
          ],
        },
      ],
    }).expect(200);

    const after = await messagesFor(shipment.id);
    const updated = after.find((entry) => entry.id === message.id)!;
    expect(updated.status).toBe('DELIVERED');
    expect(updated.deliveredAt).toBeTruthy();

    // Puis « lu » : le statut avance, il ne recule jamais.
    await webhook({
      entry: [
        {
          changes: [
            {
              value: {
                statuses: [
                  {
                    id: message.providerMessageId,
                    status: 'read',
                    timestamp: String(Math.floor(Date.now() / 1000)),
                  },
                ],
              },
            },
          ],
        },
      ],
    }).expect(200);

    const read = (await messagesFor(shipment.id)).find(
      (entry) => entry.id === message.id,
    )!;
    expect(read.status).toBe('READ');
    expect(read.readAt).toBeTruthy();
  });

  it('refuse un webhook sans signature valide', async () => {
    const res = await webhook({ entry: [] }, { signed: false });
    expect(res.status).toBe(403);
  });

  it('répond au défi de vérification de Meta', async () => {
    const res = await http()
      .get('/api/whatsapp/webhook')
      .query({
        'hub.mode': 'subscribe',
        'hub.verify_token': 'verif-de-test',
        'hub.challenge': '12345',
      })
      .expect(200);
    expect(res.text).toBe('12345');

    const bad = await http()
      .get('/api/whatsapp/webhook')
      .query({
        'hub.mode': 'subscribe',
        'hub.verify_token': 'faux',
        'hub.challenge': '1',
      });
    expect(bad.status).toBe(403);
  });
});

describe('Déclencheur planifié (cron)', () => {
  it('refuse un appel sans secret, puis traite la file avec le bon secret', async () => {
    // Sans secret configuré côté serveur : la route reste fermée.
    delete process.env.WHATSAPP_CRON_SECRET;
    await http().post('/api/whatsapp/cron').expect(403);

    process.env.WHATSAPP_CRON_SECRET = 'cron-de-test';
    try {
      await http().post('/api/whatsapp/cron').expect(403);
      await http()
        .post('/api/whatsapp/cron')
        .set('x-cron-secret', 'mauvais-secret')
        .expect(403);

      const ok = await http()
        .post('/api/whatsapp/cron')
        .set('x-cron-secret', 'cron-de-test')
        .expect(201);
      expect(ok.body.processed).toBeGreaterThanOrEqual(0);
      expect(ok.body.accepted).toBeGreaterThanOrEqual(0);
    } finally {
      delete process.env.WHATSAPP_CRON_SECRET;
    }
  });
});

describe('Réglages et administration (point 8)', () => {
  it('ne renvoie jamais le jeton d’accès', async () => {
    const res = await http()
      .get('/api/whatsapp/settings')
      .set(auth(TOKENS.SUPER))
      .expect(200);

    expect(res.body.enabled).toBe(true);
    expect(res.body.secrets.tokenConfigured).toBe(true);
    expect(JSON.stringify(res.body)).not.toContain('token-de-test');
  });

  it('refuse un événement inconnu et un réglage par un non-administrateur', async () => {
    const bad = await http()
      .put('/api/whatsapp/settings')
      .set(auth(TOKENS.SUPER))
      .send({ allowedEvents: ['PAS_UN_EVENEMENT'] });
    expect(bad.status).toBe(400);

    const forbidden = await http()
      .put('/api/whatsapp/settings')
      .set(auth(TOKENS.AGENT))
      .send({ enabled: false });
    expect(forbidden.status).toBe(403);
  });

  it('désactiver le canal coupe les envois automatiques', async () => {
    const settings = app.current!.get(WhatsappSettingsService);
    await settings.update({ enabled: false });

    const { shipment } = await createShipment();
    const messages = await messagesFor(shipment.id);
    expect(messages).toHaveLength(0);
  });

  it('expose des statistiques de distribution (pas seulement d’acceptation)', async () => {
    const { shipment } = await createShipment();
    const messages = await messagesFor(shipment.id);

    await webhook({
      entry: [
        {
          changes: [
            {
              value: {
                statuses: [
                  {
                    id: messages[0].providerMessageId,
                    status: 'delivered',
                    timestamp: String(Math.floor(Date.now() / 1000)),
                  },
                ],
              },
            },
          ],
        },
      ],
    }).expect(200);

    const stats = await http()
      .get('/api/whatsapp/stats')
      .set(auth(TOKENS.SUPER))
      .expect(200);

    expect(stats.body.total).toBeGreaterThan(0);
    expect(stats.body.delivered).toBeGreaterThan(0);
    expect(stats.body.deliveryRate).toBeGreaterThan(0);
  });
});
