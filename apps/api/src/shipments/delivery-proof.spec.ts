import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { beforeEach, describe, expect, it } from 'vitest';
import type { FirestoreService } from '../firebase/firestore.service.js';
import type { NotificationQueueService } from '../notifications/notification-queue.service.js';
import { asFirestoreService, createFakeFirestore } from '../test/fake-firestore.js';
import { notificationsFor } from '../test/notifications-stub.js';
import { deliveryObstacle, isRealSignature } from './delivery-proof.js';
import { ConfirmPickupDto } from './interoffice.dto.js';
import { ShipmentsService, type ShipmentActor } from './shipments.service.js';
import { TransitService } from './transit.service.js';

const SIGNATURE = 'M100 200L180 120L260 240L340 140M400 200L401 200';
const agent: ShipmentActor = {
  role: 'SUPER_ADMIN',
  memberId: 'm1',
  fullName: 'Agent Test',
  countries: [],
};
const parcel = (over: Record<string, unknown> = {}) => ({
  id: 's1',
  trackingNumber: 'MB-2026-000001',
  status: 'OUT_FOR_DELIVERY',
  senderId: 'c1',
  recipientId: 'c2',
  recipient: { fullName: 'Awa', phone: '+242060000000' },
  destinationCity: 'Brazzaville',
  destinationCountry: 'CG',
  originCountry: 'CN',
  quantity: 2,
  events: [],
  createdAt: new Date(),
  ...over,
});

function mount(...parcels: Record<string, unknown>[]) {
  const fake = createFakeFirestore({ shipments: parcels as never });
  const sent: { event: string }[] = [];
  const queue = {
    enqueue: async (entry: { event: string }) => {
      sent.push(entry);
      return { created: [] };
    },
  } as unknown as NotificationQueueService;
  const firestore = asFirestoreService(fake) as FirestoreService;
  return {
    fake,
    sent,
    transit: new TransitService(firestore, queue),
    shipments: new ShipmentsService(firestore, notificationsFor(firestore)),
  };
}

// Hors démonstration : c'est l'écriture réelle en base qui est vérifiée.
beforeEach(() => {
  process.env.MB_DATA_BACKEND = 'firestore';
});

describe('preuve de livraison', () => {
  it('écrit la preuve à part, clôt le colis et prévient le client', async () => {
    const { fake, sent, transit } = mount(parcel());
    await transit.confirmPickup(
      's1',
      { pickedUpBy: 'Awa Mbemba', relation: 'FAMILY', signature: SIGNATURE, note: 'étage 3' },
      agent,
    );

    const [row] = fake._dump('shipments');
    expect(row).toMatchObject({ status: 'DELIVERED', availableForPickup: false });
    expect(row.deliveredAt).toBeInstanceOf(Date);
    // La fiche est relue par le suivi public : ni nom, ni note, ni signature.
    expect(JSON.stringify(row)).not.toMatch(/Mbemba|étage|M100 200/);
    expect((row.events as unknown[]).length).toBe(1);

    expect(fake._dump('delivery_proofs')).toMatchObject([
      { id: 's1', receivedBy: 'Awa Mbemba', signature: SIGNATURE, handedByName: 'Agent Test' },
    ]);
    expect(sent.map((entry) => entry.event)).toEqual(['DELIVERED']);
    expect(fake._dump('audit')).toMatchObject([
      { action: 'shipment.deliver', actorId: 'm1' },
    ]);
  });

  it('refuse une remise sans preuve suffisante', async () => {
    const { fake, transit } = mount(parcel());
    for (const dto of [
      { pickedUpBy: 'Awa' },
      { pickedUpBy: 'Awa', signature: 'M10 10L11 10' },
      { pickedUpBy: 'Awa', noSignatureReason: 'UNABLE' as const },
    ]) {
      await expect(transit.confirmPickup('s1', dto, agent)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    }
    expect(fake._dump('shipments')[0].status).toBe('OUT_FOR_DELIVERY');
    expect(fake._dump('delivery_proofs')).toEqual([]);
  });

  it('accepte une photo quand la personne ne signe pas', async () => {
    const { fake, transit } = mount(parcel());
    await transit.confirmPickup(
      's1',
      { pickedUpBy: 'Awa', noSignatureReason: 'UNABLE', photoUrl: 'https://photos.test/a.jpg' },
      agent,
    );
    expect(fake._dump('delivery_proofs')).toMatchObject([
      { signature: null, noSignatureReason: 'UNABLE', photoUrl: 'https://photos.test/a.jpg' },
    ]);
  });

  it('deux validations simultanées : une seule remise, la première preuve reste', async () => {
    const { fake, sent, transit } = mount(parcel());
    const results = await Promise.allSettled(
      ['Awa', 'Brice'].map((pickedUpBy) =>
        transit.confirmPickup('s1', { pickedUpBy, signature: SIGNATURE }, agent),
      ),
    );
    expect(results.map((item) => item.status)).toEqual(['fulfilled', 'rejected']);
    expect((results[1] as PromiseRejectedResult).reason).toBeInstanceOf(ConflictException);
    expect(fake._dump('delivery_proofs')).toMatchObject([{ receivedBy: 'Awa' }]);
    expect(sent).toHaveLength(1);
  });

  it('dit pourquoi un colis ne peut pas être remis', () => {
    expect(deliveryObstacle({ status: 'DELIVERED' })).toMatch(/déjà/);
    expect(deliveryObstacle({ status: 'CANCELLED' })).toMatch(/annulé/);
    expect(deliveryObstacle({ status: 'PENDING' })).toMatch(/pris en charge/);
    expect(deliveryObstacle({ status: 'PENDING', receivedAt: new Date() })).toBeNull();
    expect(deliveryObstacle({ status: 'IN_TRANSIT' })).toBeNull();
  });

  it('ne montre la preuve qu’à l’expéditeur et au destinataire, sans pièce ni note', async () => {
    const { transit } = mount(parcel());
    await transit.confirmPickup(
      's1',
      { pickedUpBy: 'Awa', signature: SIGNATURE, pieceId: 'CNI-77', note: 'chien' },
      agent,
    );
    const seen = await transit.proofForCustomer('s1', 'c2');
    expect(seen).toMatchObject({ receivedBy: 'Awa', signature: SIGNATURE });
    expect(JSON.stringify(seen)).not.toMatch(/CNI|chien|Agent/);
    await expect(transit.proofForCustomer('s1', 'autre')).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      transit.proofOf('s1', { role: 'COURIER', memberId: 'x', countries: [] }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('n’accepte comme signature qu’un tracé', () => {
    const errors = (over: Record<string, unknown>) =>
      validateSync(plainToInstance(ConfirmPickupDto, { pickedUpBy: 'Awa', ...over })).map(
        (item) => item.property,
      );
    expect(errors({ signature: SIGNATURE })).toEqual([]);
    expect(errors({ signature: 'M1 1"/><script>' })).toEqual(['signature']);
    expect(errors({ signature: `M1 1${'L2 2'.repeat(5000)}` })).toEqual(['signature']);
    expect(errors({ photoUrl: 'javascript:alert(1)' })).toEqual(['photoUrl']);
    expect(errors({ pickedUpBy: '  ' })).toEqual(['pickedUpBy']);
    expect(isRealSignature('M10 10L11 10')).toBe(false);
  });
});

describe('scan d’une étiquette', () => {
  it('rend la fiche courte et les étapes possibles', async () => {
    const { shipments } = mount(parcel({ status: 'PICKED_UP' }));
    expect(await shipments.scan(' mb-2026-000001 ', agent)).toEqual({
      id: 's1',
      trackingNumber: 'MB-2026-000001',
      status: 'PICKED_UP',
      quantity: 2,
      originCity: null,
      destinationCity: 'Brazzaville',
      recipientName: 'Awa',
      next: ['IN_TRANSIT'],
      deliverable: true,
    });
  });

  it('répond la même chose pour un colis inconnu ou hors périmètre', async () => {
    const { shipments } = mount(parcel());
    const courier: ShipmentActor = { role: 'COURIER', memberId: 'x', countries: [] };
    await expect(shipments.scan('MB-2026-999999', agent)).rejects.toBeInstanceOf(NotFoundException);
    await expect(shipments.scan('MB-2026-000001', courier)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
