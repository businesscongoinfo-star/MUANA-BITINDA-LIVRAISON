import { BadRequestException, ConflictException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ShipmentStatus } from '../common/enums.js';
import { ShipmentsService } from './shipments.service.js';
import type { FirestoreService } from '../firebase/firestore.service.js';
import { notificationsFor } from '../test/notifications-stub.js';

/**
 * Tests du cycle de vie d'une expédition.
 *
 * Firestore est simulé : `collection(...).doc(...).get()/set()`, `get()` de
 * collection et `runTransaction` renvoient les documents en mémoire.
 */
type Doc = Record<string, unknown> & { id: string };

function createFakeFirestore(initial: Record<string, Doc[]> = {}) {
  const store = new Map<string, Map<string, Doc>>();
  for (const [name, docs] of Object.entries(initial)) {
    store.set(name, new Map(docs.map((doc) => [doc.id, { ...doc }])));
  }
  const collection = (name: string) => {
    if (!store.has(name)) store.set(name, new Map());
    const docs = store.get(name)!;
    return {
      doc: (id: string) => ({
        get: async () => ({
          exists: docs.has(id),
          id,
          data: () => docs.get(id),
        }),
        set: async (value: Record<string, unknown>, opts?: { merge?: boolean }) => {
          const previous = opts?.merge ? (docs.get(id) ?? {}) : ({} as Doc);
          const merged: Record<string, unknown> = { ...previous, id };

          for (const [key, item] of Object.entries(value)) {
            // Émule FieldValue.arrayUnion / arrayRemove / increment du SDK.
            const sentinel = item as {
              elements?: unknown[];
              methodName?: string;
            } | null;
            if (sentinel && typeof sentinel === 'object' && Array.isArray(sentinel.elements)) {
              const current = Array.isArray(merged[key]) ? (merged[key] as unknown[]) : [];
              const method = sentinel.methodName ?? '';
              if (method.includes('arrayUnion')) {
                merged[key] = [...current, ...sentinel.elements];
              } else if (method.includes('arrayRemove')) {
                merged[key] = current.filter(
                  (entry) => !sentinel.elements!.includes(entry),
                );
              } else if (method.includes('increment')) {
                merged[key] = Number(merged[key] ?? 0) + Number(sentinel.elements[0] ?? 0);
              }
              continue;
            }
            merged[key] = item;
          }

          docs.set(id, merged as Doc);
        },
      }),
      get: async () => ({
        docs: [...docs.values()].map((doc) => ({
          id: doc.id,
          data: () => doc,
        })),
      }),
    };
  };

  return {
    collection,
    runTransaction: async (
      handler: (tx: {
        get: (ref: { get: () => Promise<unknown> }) => Promise<unknown>;
        set: (ref: unknown, value: Record<string, unknown>) => void;
      }) => Promise<unknown>,
    ) => {
      const writes: { ref: { set: Function }; value: Record<string, unknown> }[] = [];
      const result = await handler({
        get: (ref) => ref.get(),
        set: (ref, value) => writes.push({ ref: ref as { set: Function }, value }),
      });
      for (const write of writes) await write.ref.set(write.value, { merge: true });
      return result;
    },
  };
}

describe('ShipmentsService — updateStatus', () => {
  let service: ShipmentsService;
  let fake: ReturnType<typeof createFakeFirestore>;

  const mount = (status: ShipmentStatus, users: Doc[] = []) => {
    fake = createFakeFirestore({
      shipments: [
        {
          id: 'ship-1',
          trackingNumber: 'MB-2026-000001',
          status,
          events: [],
          createdAt: new Date(),
        },
      ],
      users,
      customers: [],
      agencies: [],
    });
    const firestore = { client: fake } as unknown as FirestoreService;
    service = new ShipmentsService(
      firestore,
      notificationsFor(firestore),
    );
    process.env.MB_DATA_BACKEND = 'firestore';
  };

  beforeEach(() => {
    process.env.MB_DATA_BACKEND = 'firestore';
  });

  it('accepte une transition valide et enregistre un événement', async () => {
    mount(ShipmentStatus.PENDING);

    const result = await service.updateStatus('ship-1', {
      status: ShipmentStatus.CONFIRMED,
      location: 'Brazzaville',
    });

    expect(result).toMatchObject({ status: ShipmentStatus.CONFIRMED });
    if ('demo' in result) throw new Error('le mode démo ne doit pas être actif');
    const event = (
      (result as unknown as { events: { status: string; location: string }[] }).events
    ).at(-1);
    expect(event).toMatchObject({
      status: ShipmentStatus.CONFIRMED,
      location: 'Brazzaville',
    });
  });

  it('refuse une transition non autorisée', async () => {
    mount(ShipmentStatus.DELIVERED);

    await expect(
      service.updateStatus('ship-1', { status: ShipmentStatus.IN_TRANSIT }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('refuse un statut identique au statut courant', async () => {
    mount(ShipmentStatus.IN_TRANSIT);

    await expect(
      service.updateStatus('ship-1', { status: ShipmentStatus.IN_TRANSIT }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('renseigne deliveredAt lors de la livraison', async () => {
    mount(ShipmentStatus.OUT_FOR_DELIVERY);

    const result = await service.updateStatus('ship-1', {
      status: ShipmentStatus.DELIVERED,
    });

    expect(result.deliveredAt).toBeInstanceOf(Date);
  });

  it('refuse un utilisateur inconnu comme auteur', async () => {
    mount(ShipmentStatus.PENDING, []);

    await expect(
      service.updateStatus('ship-1', {
        status: ShipmentStatus.CONFIRMED,
        createdById: '00000000-0000-0000-0000-000000000000',
      }),
    ).rejects.toThrow('introuvable');
  });

  it('refuse une expédition inexistante', async () => {
    mount(ShipmentStatus.PENDING);

    await expect(
      service.updateStatus('inconnu', { status: ShipmentStatus.CONFIRMED }),
    ).rejects.toThrow('introuvable');
  });
});

describe('ShipmentsService — rattachement au service de l’agent', () => {
  /**
   * Le scénario du guichet : un agent du service de Chine enregistre un colis
   * vers le Congo.
   *
   *  - le colis doit porter l'agence de Chine même si l'agent ne l'a pas
   *    choisie (sinon ses collègues ne le voient pas) ;
   *  - l'entrepôt fournisseur (hors réseau) est ignoré : on ne plaque pas un
   *    colis « hors réseau » sur une agence choisie à la main.
   */
  function serviceWith() {
    const created: Record<string, any>[] = [];
    const client = {
      runTransaction: async (handler: (tx: any) => Promise<unknown>) =>
        handler({
          get: async () => ({ exists: false, data: () => undefined }),
          set: async () => undefined,
        }),
      collection: (name: string) => ({
        doc: (id: string) => ({
          set: async (value: Record<string, any>) => {
            if (name === 'shipments') created.push({ ...value, id });
          },
          get: async () => ({ exists: false, id, data: () => undefined }),
        }),
        get: async () =>
          name === 'agencies'
            ? {
                docs: [
                  {
                    id: 'agence-shanghai',
                    data: () => ({
                      id: 'agence-shanghai',
                      code: 'SHA',
                      name: 'Bureau Shanghai',
                      city: 'Shanghai',
                      country: 'CN',
                      type: 'OFFICE',
                    }),
                  },
                  {
                    id: 'agence-brazza',
                    data: () => ({
                      id: 'agence-brazza',
                      code: 'BZV',
                      name: 'Agence Brazzaville',
                      city: 'Brazzaville',
                      country: 'CG',
                      type: 'AGENCY',
                    }),
                  },
                ],
              }
            : { docs: [] },
      }),
    };
    // Un identifiant distinct à chaque appel : expéditeur et destinataire sont
    // deux fiches différentes, comme au guichet.
    let counter = 0;
    const fake = {
      client,
      ready: true,
      enabled: true,
      newId: () => `fiche-${(counter += 1)}`,
    } as unknown as FirestoreService;

    const service = new ShipmentsService(
      fake,
      notificationsFor(fake),
    );
    return { service, created };
  }

  beforeEach(() => {
    process.env.MB_DATA_BACKEND = 'firestore';
  });

  it('rattache le colis à l’agence de l’agent quand il n’en choisit pas', async () => {
    const { service, created } = serviceWith();

    await service.create(
      {
        sender: { fullName: 'Fournisseur Shenzhen', phone: '+86 111 222' },
        recipient: { fullName: 'Sarah Ilunga', phone: '+242 06 000 00 22' },
        destinationAgencyId: 'agence-brazza',
        originCountry: 'CN',
        destinationCountry: 'CG',
      } as never,
      { role: 'AGENT', memberId: 'agent-cn', agencyId: 'agence-shanghai' },
    );

    expect(created[0].originAgencyId).toBe('agence-shanghai');
    // Le bureau d'arrivée reste dans le trajet : c'est lui qui réceptionne.
    expect(created[0].destinationAgencyId).toBe('agence-brazza');
    expect(created[0].officeIds).toEqual([
      'agence-shanghai',
      'agence-brazza',
    ]);
  });

  it('respecte l’agence choisie explicitement par l’agent', async () => {
    const { service, created } = serviceWith();

    await service.create(
      {
        sender: { fullName: 'Fournisseur Shenzhen', phone: '+86 111 222' },
        recipient: { fullName: 'Sarah Ilunga', phone: '+242 06 000 00 22' },
        destinationAgencyId: 'agence-brazza',
        originAgencyId: 'agence-brazza',
        originCountry: 'CN',
        destinationCountry: 'CG',
      } as never,
      { role: 'AGENT', memberId: 'agent-cn', agencyId: 'agence-shanghai' },
    ).catch(() => undefined);

    // Agence de départ = agence d'arrivée : l'API refuse, comme avant.
    expect(created).toHaveLength(0);
  });

  it('n’invente pas de bureau pour un agent sans rattachement', async () => {
    const { service, created } = serviceWith();

    await service.create(
      {
        sender: { fullName: 'Fournisseur Shenzhen', phone: '+86 111 222' },
        recipient: { fullName: 'Sarah Ilunga', phone: '+242 06 000 00 22' },
        destinationAgencyId: 'agence-brazza',
        originCountry: 'CN',
        destinationCountry: 'CG',
      } as never,
      { role: 'ADMIN', memberId: 'admin-1', agencyId: null },
    );

    expect(created[0].originAgencyId).toBeNull();
    expect(created[0].officeIds).toEqual(['agence-brazza']);
  });
});

describe('ShipmentsService — enregistrement des parties', () => {
  const notifications = {
    shipmentCreated: async () => ({ email: { channel: 'email', status: 'skipped', provider: 'test' } }),
    markNotified: async () => undefined,
    shipmentStatusChanged: async () => ({}),
  };

  function serviceWith() {
    const created: Record<string, any>[] = [];
    const customerDocs: Record<string, any>[] = [];
    const client = {
      runTransaction: async (handler: (tx: any) => Promise<unknown>) =>
        handler({
          get: async () => ({ exists: false, data: () => undefined }),
          set: async () => undefined,
        }),
      collection: (name: string) => ({
        doc: (id: string) => ({
          set: async (value: Record<string, any>) => {
            if (name === 'shipments') created.push({ ...value, id });
            if (name === 'customers') customerDocs.push({ ...value, id });
          },
          get: async () => ({ exists: false, id, data: () => undefined }),
        }),
        get: async () =>
          name === 'agencies'
            ? {
                docs: [
                  {
                    id: 'agence-brazza',
                    data: () => ({
                      id: 'agence-brazza',
                      code: 'BZV',
                      name: 'Agence Brazzaville',
                      city: 'Brazzaville',
                      country: 'CG',
                      type: 'AGENCY',
                    }),
                  },
                  {
                    id: 'agence-pnr',
                    data: () => ({
                      id: 'agence-pnr',
                      code: 'PNR',
                      name: 'Agence Pointe-Noire',
                      city: 'Pointe-Noire',
                      country: 'CG',
                      type: 'AGENCY',
                    }),
                  },
                  {
                    id: 'agence-dubai',
                    data: () => ({
                      id: 'agence-dubai',
                      code: 'DXB',
                      name: 'Bureau Dubaï',
                      city: 'Dubaï',
                      country: 'AE',
                      type: 'TRANSIT_HUB',
                    }),
                  },
                ],
              }
            : { docs: [] },
      }),
    };
    const fake = {
      client,
      ready: true,
      enabled: true,
      newId: () => `fiche-${customerDocs.length + 1}`,
    } as unknown as FirestoreService;

    const service = new ShipmentsService(
      fake,
      notifications as unknown as ConstructorParameters<typeof ShipmentsService>[1],
    );
    return { service, created, customerDocs };
  }

  beforeEach(() => {
    process.env.MB_DATA_BACKEND = 'firestore';
  });

  it('crée la fiche expéditeur avec ses coordonnées complètes', async () => {
    const { service, customerDocs } = serviceWith();

    await service.create({
      sender: {
        fullName: 'Établissement Mbuyi',
        phone: '+242 06 000 00 11',
        email: 'mbuyi@exemple.com',
        address: 'Avenue de la Paix',
        city: 'Brazzaville',
      },
      recipient: {
        fullName: 'Sarah Ilunga',
        phone: '+242 06 000 00 22',
      },
      destinationAgencyId: 'agence-brazza',
      description: 'Cartons',
    } as never);

    expect(customerDocs).toHaveLength(2);
    expect(customerDocs[0]).toMatchObject({
      fullName: 'Établissement Mbuyi',
      email: 'mbuyi@exemple.com',
      address: 'Avenue de la Paix',
      city: 'Brazzaville',
    });
  });

  it('fige la copie des contacts et l’e-mail du propriétaire sur le colis', async () => {
    const { service, created } = serviceWith();

    await service.create({
      sender: { fullName: 'Établissement Mbuyi', phone: '+242 06 000 00 11' },
      recipient: { fullName: 'Sarah Ilunga', phone: '+242 06 000 00 22' },
      ownerEmail: 'proprietaire@exemple.com',
      destinationAgencyId: 'agence-brazza',
      description: 'Cartons',
    } as never);

    expect(created[0]).toMatchObject({
      ownerEmail: 'proprietaire@exemple.com',
      sender: { fullName: 'Établissement Mbuyi', phone: '+242 06 000 00 11' },
      recipient: { fullName: 'Sarah Ilunga', phone: '+242 06 000 00 22' },
    });
  });

  it('crée une fiche distincte quand le numéro est partagé mais pas la personne', async () => {
    const { service, customerDocs } = serviceWith();

    // Cas réel du guichet : le même numéro est saisi pour deux clients
    // différents (une entreprise et son gérant, par exemple).
    await service.create({
      sender: { fullName: 'Business Congo', phone: '+242 06 000 00 33' },
      recipient: { fullName: 'Pharmaflow', phone: '+242 06 000 00 33' },
      destinationAgencyId: 'agence-brazza',
      description: 'Cartons',
    } as never);

    expect(customerDocs).toHaveLength(2);
    expect(customerDocs.map((doc) => doc.fullName)).toEqual([
      'Business Congo',
      'Pharmaflow',
    ]);
  });

  it('réutilise la fiche existante pour la même personne au même numéro', async () => {
    const existing = {
      id: 'client-1',
      type: 'COMPANY',
      fullName: 'Business Congo',
      phone: '+242060000044',
      email: null,
      address: null,
      city: null,
      isActive: true,
    };
    const created: Record<string, any>[] = [];
    const client = {
      runTransaction: async (handler: (tx: any) => Promise<unknown>) =>
        handler({
          get: async () => ({ exists: false, data: () => undefined }),
          set: async () => undefined,
        }),
      collection: (name: string) => ({
        doc: (id: string) => ({
          set: async (value: Record<string, any>) => {
            if (name === 'shipments') created.push({ ...value, id });
          },
          get: async () => ({ exists: false, id, data: () => undefined }),
        }),
        get: async () =>
          name === 'agencies'
            ? {
                docs: [
                  {
                    id: 'agence-brazza',
                    data: () => ({
                      id: 'agence-brazza',
                      code: 'BZV',
                      name: 'Agence Brazzaville',
                      city: 'Brazzaville',
                      country: 'CG',
                      type: 'AGENCY',
                    }),
                  },
                ],
              }
            : { docs: [{ id: existing.id, data: () => existing }] },
      }),
    };
    const fake = {
      client,
      ready: true,
      enabled: true,
      newId: () => 'nouvelle-fiche',
    } as unknown as FirestoreService;

    const service = new ShipmentsService(
      fake,
      notifications as unknown as ConstructorParameters<typeof ShipmentsService>[1],
    );

    await service.create({
      sender: { fullName: 'business congo', phone: '060000044' },
      recipient: { fullName: 'Sarah Ilunga', phone: '+242 06 000 00 22' },
      destinationAgencyId: 'agence-brazza',
      description: 'Cartons',
    } as never);

    expect(created[0]).toMatchObject({ senderId: 'client-1' });
    expect(created[0]?.sender).toMatchObject({ fullName: 'Business Congo' });
  });

  it('refuse la même personne des deux côtés (même nom, même numéro)', async () => {
    const { service } = serviceWith();

    await expect(
      service.create({
        sender: { fullName: 'Sarah Ilunga', phone: '+242 06 000 00 22' },
        recipient: { fullName: 'sarah ilunga', phone: '06 000 00 22' },
        destinationAgencyId: 'agence-brazza',
        description: 'Cartons',
      } as never),
    ).rejects.toThrow(/à la fois expéditeur et destinataire/);
  });
});
