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
