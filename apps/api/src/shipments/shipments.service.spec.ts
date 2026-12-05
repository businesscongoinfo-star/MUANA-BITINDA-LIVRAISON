import { BadRequestException, ConflictException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ShipmentStatus } from '../generated/prisma/enums.js';
import { ShipmentsService } from './shipments.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';

describe('ShipmentsService — updateStatus', () => {
  let prisma: {
    shipment: { findUnique: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn> };
    user: { count: ReturnType<typeof vi.fn> };
  };
  let service: ShipmentsService;

  beforeEach(() => {
    prisma = {
      shipment: {
        findUnique: vi.fn(),
        update: vi.fn(),
      },
      user: { count: vi.fn().mockResolvedValue(1) },
    };
    service = new ShipmentsService(prisma as unknown as PrismaService);
  });

  const givenStatus = (status: ShipmentStatus) => {
    prisma.shipment.findUnique.mockResolvedValue({ id: 'ship-1', status });
  };

  it('accepte une transition valide et enregistre un événement', async () => {
    givenStatus(ShipmentStatus.PENDING);
    prisma.shipment.update.mockResolvedValue({
      id: 'ship-1',
      status: ShipmentStatus.CONFIRMED,
      weightKg: null,
      declaredValue: null,
      price: null,
    });

    const result = await service.updateStatus('ship-1', {
      status: ShipmentStatus.CONFIRMED,
      location: 'Kinshasa',
    });

    expect(result.status).toBe(ShipmentStatus.CONFIRMED);

    const args = prisma.shipment.update.mock.calls[0][0];
    expect(args.data.events.create).toMatchObject({
      status: ShipmentStatus.CONFIRMED,
      location: 'Kinshasa',
    });
  });

  it('refuse une transition non autorisée', async () => {
    givenStatus(ShipmentStatus.DELIVERED);

    await expect(
      service.updateStatus('ship-1', { status: ShipmentStatus.IN_TRANSIT }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.shipment.update).not.toHaveBeenCalled();
  });

  it('refuse un statut identique au statut courant', async () => {
    givenStatus(ShipmentStatus.IN_TRANSIT);

    await expect(
      service.updateStatus('ship-1', { status: ShipmentStatus.IN_TRANSIT }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('renseigne deliveredAt lors de la livraison', async () => {
    givenStatus(ShipmentStatus.OUT_FOR_DELIVERY);
    prisma.shipment.update.mockResolvedValue({
      id: 'ship-1',
      status: ShipmentStatus.DELIVERED,
      weightKg: null,
      declaredValue: null,
      price: null,
    });

    await service.updateStatus('ship-1', { status: ShipmentStatus.DELIVERED });

    const args = prisma.shipment.update.mock.calls[0][0];
    expect(args.data.deliveredAt).toBeInstanceOf(Date);
  });

  it('refuse un utilisateur inconnu comme auteur', async () => {
    givenStatus(ShipmentStatus.PENDING);
    prisma.user.count.mockResolvedValue(0);

    await expect(
      service.updateStatus('ship-1', {
        status: ShipmentStatus.CONFIRMED,
        createdById: '00000000-0000-0000-0000-000000000000',
      }),
    ).rejects.toThrow('introuvable');
  });
});
