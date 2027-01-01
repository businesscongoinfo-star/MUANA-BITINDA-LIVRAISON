import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NotificationQueueService } from './notification-queue.service.js';
import {
  ShipmentsService,
  type ShipmentActor,
} from '../shipments/shipments.service.js';
import { TransitService } from '../shipments/transit.service.js';
import { ShopService } from '../shop/shop.service.js';
import {
  asFirestoreService,
  createFakeFirestore,
} from '../test/fake-firestore.js';
import { notificationsFor } from '../test/notifications-stub.js';
import { phone, RecordedPush } from '../test/push-stub.js';
import { accountReadyAlert } from './push-texts.js';

/** Ce qui fait réellement sonner un téléphone, depuis l'action de l'équipe. */

const NUMBER = 'MB-2027-000001';
const boss: ShipmentActor = {
  role: 'SUPER_ADMIN',
  memberId: 'm1',
  fullName: 'Direction',
  countries: [],
};

async function mount() {
  const firestore = asFirestoreService(
    createFakeFirestore({
      users: [
        { id: 'm1', role: 'SUPER_ADMIN', isActive: true },
        { id: 'livreur', role: 'COURIER', isActive: true },
      ],
      customers: [
        {
          id: 'c1',
          uid: 'marie',
          email: 'marie@exemple.cg',
          phone: '+242060000001',
        },
      ],
      shipments: [
        {
          id: 's1',
          trackingNumber: NUMBER,
          status: 'IN_TRANSIT',
          senderId: 'c2',
          recipientId: 'c1',
          // Sans téléphone : ni SMS ni WhatsApp, mais l'alerte doit partir.
          recipient: { fullName: 'Marie' },
          originCountry: 'CN',
          destinationCountry: 'CG',
          events: [],
          createdAt: new Date(),
        },
      ],
    } as never),
  );
  const push = new RecordedPush(firestore);
  const queue = {
    enqueue: async () => ({ created: [] }),
  } as unknown as NotificationQueueService;
  const link = (uid: string, memberId: string | null = null) =>
    push.linkAccount(
      phone(uid).subscription,
      'fr',
      { uid, memberId },
      accountReadyAlert('/'),
    );
  await link('marie');
  await link('u-boss', 'm1');
  await link('u-livreur', 'livreur');
  await link('u-boutique');
  push.take();
  return {
    firestore,
    push,
    transit: new TransitService(firestore, queue, undefined, push),
    shipments: new ShipmentsService(
      firestore,
      notificationsFor(firestore),
      undefined,
      undefined,
      undefined,
      push,
    ),
    /** Qui a sonné, et pour quoi. */
    rung: async (count: number) => {
      await vi.waitFor(() =>
        expect(push.sent.length).toBeGreaterThanOrEqual(count),
      );
      return push
        .take()
        .map(
          ({ endpoint, payload }) =>
            `${endpoint.split('/').pop()} : ${payload.title} — ${payload.body}`,
        )
        .sort();
    },
  };
}

beforeEach(() => {
  process.env.MB_DATA_BACKEND = 'firestore';
});

describe('ce qui fait sonner un téléphone', () => {
  it('un changement de statut, pour le client concerné seulement', async () => {
    const { shipments, rung } = await mount();
    await shipments.updateStatus(
      's1',
      { status: 'OUT_FOR_DELIVERY' } as never,
      boss,
    );
    expect(await rung(1)).toEqual([
      `marie : Colis ${NUMBER} — Votre colis est en cours de livraison. Gardez votre téléphone près de vous.`,
    ]);
  });

  it('un colis confié, pour le livreur, une seule fois', async () => {
    const { shipments, push, rung } = await mount();
    await shipments.update('s1', { courierId: 'livreur' } as never, boss);
    expect(await rung(1)).toEqual([
      `u-livreur : Colis à livrer — ${NUMBER} vous est confié.`,
    ]);
    await shipments.update(
      's1',
      { courierId: 'livreur', description: 'Livres' } as never,
      boss,
    );
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(push.take()).toEqual([]);
  });

  it('une remise signée, même sans téléphone dans le dossier', async () => {
    const { transit, rung } = await mount();
    await transit.confirmPickup(
      's1',
      {
        pickedUpBy: 'Marie M.',
        relation: 'RECIPIENT',
        signature: 'M100 200L180 120L260 240L340 140M400 200L401 200',
      } as never,
      boss,
    );
    expect(await rung(1)).toEqual([
      `marie : Colis ${NUMBER} — Votre colis est livré. Merci de votre confiance.`,
    ]);
  });

  it('une commande : le client, la boutique et la direction, puis chaque étape', async () => {
    const { firestore, push, rung } = await mount();
    const shop = new ShopService(
      firestore,
      {
        list: async () => [
          {
            id: 'cafe',
            name: 'Café',
            slug: 'cafe',
            status: 'ACTIVE',
            open: true,
          },
        ],
        visibleVendorIds: async () => new Set(['cafe']),
        teamUids: async () => ['u-boutique'],
      } as never,
      undefined,
      undefined,
      undefined,
      undefined,
      push,
    );
    const product = await shop.createProduct({
      name: 'Café',
      vendorId: 'cafe',
      stock: 9,
      priceCents: 500_000,
      currency: 'XAF',
      published: true,
    } as never);
    const { id, reference } = await shop.createOrder({
      fullName: 'Marie M.',
      phone: '+242060000001',
      email: 'Marie@exemple.cg',
      lines: [{ productId: product.id, quantity: 1 }],
    } as never);
    expect(await rung(3)).toEqual([
      `marie : Commande ${reference} — Commande enregistrée. La boutique la prépare.`,
      `u-boss : Nouvelle commande — ${reference} attend d’être préparée.`,
      `u-boutique : Nouvelle commande — ${reference} attend d’être préparée.`,
    ]);

    await shop.updateOrder(id!, { status: 'CANCELLED' } as never);
    expect(await rung(2)).toEqual([
      `marie : Commande ${reference} — Votre commande est annulée.`,
      `u-boutique : Commande ${reference} — Commande annulée : ne la préparez plus.`,
    ]);
  });
});
