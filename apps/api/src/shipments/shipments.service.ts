import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { ShipmentStatus } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { decimal, paginated, parsePagination } from '../common/utils.js';
import {
  DEMO_SHIPMENTS,
  DEMO_AGENCIES,
  DEMO_EVENTS,
  isDemoMode,
  type DemoShipment,
} from '../common/demo-data.js';
import {
  CreateShipmentDto,
  ListShipmentsQueryDto,
  UpdateShipmentDto,
  UpdateShipmentStatusDto,
} from './shipment.dto.js';

/** Transitions autorisées du cycle de vie d'une expédition. */
const ALLOWED_TRANSITIONS: Record<ShipmentStatus, ShipmentStatus[]> = {
  PENDING: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['PICKED_UP', 'CANCELLED'],
  PICKED_UP: ['IN_TRANSIT', 'RETURNED', 'CANCELLED'],
  IN_TRANSIT: ['OUT_FOR_DELIVERY', 'RETURNED'],
  OUT_FOR_DELIVERY: ['DELIVERED', 'RETURNED'],
  DELIVERED: ['RETURNED'],
  RETURNED: [],
  CANCELLED: [],
};

const SHIPMENT_INCLUDE = {
  sender: { select: { id: true, fullName: true, phone: true, city: true } },
  recipient: { select: { id: true, fullName: true, phone: true, city: true } },
  originAgency: { select: { id: true, code: true, name: true, city: true } },
  destinationAgency: { select: { id: true, code: true, name: true, city: true } },
  courier: { select: { id: true, fullName: true, phone: true } },
} satisfies Prisma.ShipmentInclude;

@Injectable()
export class ShipmentsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateShipmentDto) {
    await this.assertCustomersExist(dto.senderId, dto.recipientId);
    if (dto.courierId) await this.assertCourierExists(dto.courierId);
    await this.assertAgenciesExist(dto.originAgencyId, dto.destinationAgencyId);

    const trackingNumber = await this.nextTrackingNumber();

    const shipment = await this.prisma.shipment.create({
      data: {
        trackingNumber,
        senderId: dto.senderId,
        recipientId: dto.recipientId,
        originAgencyId: dto.originAgencyId ?? null,
        destinationAgencyId: dto.destinationAgencyId ?? null,
        courierId: dto.courierId ?? null,
        priority: dto.priority ?? undefined,
        description: dto.description ?? null,
        quantity: dto.quantity ?? 1,
        weightKg: dto.weightKg ?? null,
        lengthCm: dto.lengthCm ?? null,
        widthCm: dto.widthCm ?? null,
        heightCm: dto.heightCm ?? null,
        declaredValue: dto.declaredValue ?? null,
        price: dto.price ?? null,
        currency: dto.currency ?? undefined,
        paymentStatus: dto.paymentStatus ?? undefined,
        paymentMethod: dto.paymentMethod ?? null,
        expectedAt: dto.expectedAt ? new Date(dto.expectedAt) : null,
        notes: dto.notes ?? null,
        status: ShipmentStatus.PENDING,
        events: {
          create: {
            status: ShipmentStatus.PENDING,
            location: dto.originAgencyId ? undefined : null,
            note: 'Expédition enregistrée',
          },
        },
      },
      include: SHIPMENT_INCLUDE,
    });

    return this.serialize(shipment);
  }

  async findAll(query: ListShipmentsQueryDto) {
    if (isDemoMode()) return this.demoFindAll(query);

    const { page, pageSize, skip, take } = parsePagination(
      query.page?.toString(),
      query.pageSize?.toString(),
    );

    const where: Prisma.ShipmentWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.priority ? { priority: query.priority } : {}),
      ...(query.senderId ? { senderId: query.senderId } : {}),
      ...(query.recipientId ? { recipientId: query.recipientId } : {}),
      ...(query.courierId ? { courierId: query.courierId } : {}),
      ...(query.agencyId
        ? {
            OR: [
              { originAgencyId: query.agencyId },
              { destinationAgencyId: query.agencyId },
            ],
          }
        : {}),
      ...(query.search
        ? {
            OR: [
              { trackingNumber: { contains: query.search, mode: 'insensitive' } },
              { description: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.shipment.findMany({
        where,
        include: SHIPMENT_INCLUDE,
        orderBy: { createdAt: query.order ?? 'desc' },
        skip,
        take,
      }),
      this.prisma.shipment.count({ where }),
    ]);

    return paginated(items.map((s) => this.serialize(s)), total, page, pageSize);
  }

  async findOne(id: string) {
    if (isDemoMode()) {
      const demo = DEMO_SHIPMENTS.find((s) => s.id === id);
      if (!demo) throw new NotFoundException(`Expédition ${id} introuvable`);
      return { ...demo, events: DEMO_EVENTS[id] ?? [] };
    }

    const shipment = await this.prisma.shipment.findUnique({
      where: { id },
      include: {
        ...SHIPMENT_INCLUDE,
        events: {
          orderBy: { createdAt: 'asc' },
          include: { createdBy: { select: { id: true, fullName: true } } },
        },
      },
    });

    if (!shipment) {
      throw new NotFoundException(`Expédition ${id} introuvable`);
    }

    return this.serialize(shipment);
  }

  /**
   * Suivi public : renvoie uniquement les informations non sensibles.
   * Aucun prix, aucun détail client complet.
   */
  async track(trackingNumber: string) {
    if (isDemoMode()) return this.demoTrack(trackingNumber);

    const shipment = await this.prisma.shipment.findUnique({
      where: { trackingNumber: trackingNumber.trim().toUpperCase() },
      select: {
        trackingNumber: true,
        status: true,
        priority: true,
        description: true,
        expectedAt: true,
        deliveredAt: true,
        createdAt: true,
        originAgency: { select: { name: true, city: true } },
        destinationAgency: { select: { name: true, city: true } },
        recipient: { select: { fullName: true, city: true } },
        events: {
          orderBy: { createdAt: 'asc' },
          select: { status: true, location: true, note: true, createdAt: true },
        },
      },
    });

    if (!shipment) {
      throw new NotFoundException(`Aucune expédition avec le numéro ${trackingNumber}`);
    }

    return shipment;
  }

  async update(id: string, dto: UpdateShipmentDto) {
    await this.ensureExists(id);
    if (dto.courierId) await this.assertCourierExists(dto.courierId);
    await this.assertAgenciesExist(dto.originAgencyId, dto.destinationAgencyId);

    const updated = await this.prisma.shipment.update({
      where: { id },
      data: {
        ...dto,
        expectedAt: dto.expectedAt ? new Date(dto.expectedAt) : undefined,
      },
      include: SHIPMENT_INCLUDE,
    });

    return this.serialize(updated);
  }

  async updateStatus(id: string, dto: UpdateShipmentStatusDto) {
    const shipment = await this.prisma.shipment.findUnique({
      where: { id },
      select: { id: true, status: true },
    });

    if (!shipment) {
      throw new NotFoundException(`Expédition ${id} introuvable`);
    }

    if (shipment.status === dto.status) {
      throw new ConflictException(`L'expédition est déjà au statut ${dto.status}`);
    }

    const allowed = ALLOWED_TRANSITIONS[shipment.status];
    if (!allowed.includes(dto.status)) {
      throw new BadRequestException(
        `Transition ${shipment.status} → ${dto.status} impossible. ` +
          `Statuts autorisés : ${allowed.join(', ') || 'aucun'}`,
      );
    }

    if (dto.createdById) {
      const user = await this.prisma.user.count({ where: { id: dto.createdById } });
      if (user === 0) {
        throw new NotFoundException(`Utilisateur ${dto.createdById} introuvable`);
      }
    }

    const timestamps: Prisma.ShipmentUpdateInput = {};
    if (dto.status === ShipmentStatus.PICKED_UP) timestamps.pickedUpAt = new Date();
    if (dto.status === ShipmentStatus.DELIVERED) timestamps.deliveredAt = new Date();
    if (dto.status === ShipmentStatus.CANCELLED) timestamps.cancelledAt = new Date();

    const updated = await this.prisma.shipment.update({
      where: { id },
      data: {
        status: dto.status,
        ...timestamps,
        events: {
          create: {
            status: dto.status,
            location: dto.location ?? null,
            note: dto.note ?? null,
            createdById: dto.createdById ?? null,
          },
        },
      },
      include: SHIPMENT_INCLUDE,
    });

    return this.serialize(updated);
  }

  // -------------------------------------------------------------------------
  // Mode démonstration (aucune DATABASE_URL configurée)
  // -------------------------------------------------------------------------

  private demoFindAll(query: ListShipmentsQueryDto) {
    const { page, pageSize } = parsePagination(
      query.page?.toString(),
      query.pageSize?.toString(),
    );

    let items: DemoShipment[] = [...DEMO_SHIPMENTS];

    if (query.status) items = items.filter((s) => s.status === query.status);
    if (query.priority) items = items.filter((s) => s.priority === query.priority);
    if (query.senderId) items = items.filter((s) => s.sender.id === query.senderId);
    if (query.recipientId) {
      items = items.filter((s) => s.recipient.id === query.recipientId);
    }
    if (query.agencyId) {
      items = items.filter(
        (s) =>
          s.originAgency?.id === query.agencyId ||
          s.destinationAgency?.id === query.agencyId,
      );
    }
    if (query.search) {
      const needle = query.search.toLowerCase();
      items = items.filter(
        (s) =>
          s.trackingNumber.toLowerCase().includes(needle) ||
          (s.description ?? '').toLowerCase().includes(needle),
      );
    }

    items.sort((a, b) =>
      query.order === 'asc'
        ? a.createdAt.getTime() - b.createdAt.getTime()
        : b.createdAt.getTime() - a.createdAt.getTime(),
    );

    const total = items.length;
    const start = (page - 1) * pageSize;

    return {
      ...paginated(items.slice(start, start + pageSize), total, page, pageSize),
      demo: true,
    };
  }

  private demoTrack(trackingNumber: string) {
    const needle = trackingNumber.trim().toUpperCase();
    const match = DEMO_SHIPMENTS.find((s) => s.trackingNumber === needle);
    if (!match) {
      throw new NotFoundException(`Aucune expédition avec le numéro ${trackingNumber}`);
    }

    return {
      trackingNumber: match.trackingNumber,
      status: match.status,
      priority: match.priority,
      description: match.description,
      expectedAt: match.expectedAt,
      deliveredAt: match.deliveredAt,
      createdAt: match.createdAt,
      originAgency: match.originAgency,
      destinationAgency: match.destinationAgency,
      recipient: { fullName: match.recipient.fullName, city: match.recipient.city },
      events: DEMO_EVENTS[match.id] ?? [],
      demo: true,
    };
  }

  /** Liste des agences (utilisée en mode démo par le module agences). */
  demoAgencies() {
    return DEMO_AGENCIES;
  }

  // -------------------------------------------------------------------------
  // Helpers
  // -------------------------------------------------------------------------

  /**
   * Numéro de suivi MB-<année>-<séquence sur 6 chiffres>.
   * Le compteur est incrémenté de façon atomique dans une transaction.
   */
  private async nextTrackingNumber(): Promise<string> {
    const year = new Date().getFullYear();

    const counter = await this.prisma.trackingCounter.upsert({
      where: { year },
      create: { year, value: 1 },
      update: { value: { increment: 1 } },
    });

    return `MB-${year}-${counter.value.toString().padStart(6, '0')}`;
  }

  private async ensureExists(id: string) {
    const exists = await this.prisma.shipment.count({ where: { id } });
    if (exists === 0) {
      throw new NotFoundException(`Expédition ${id} introuvable`);
    }
  }

  private async assertCustomersExist(senderId: string, recipientId: string) {
    const found = await this.prisma.customer.findMany({
      where: { id: { in: [senderId, recipientId] } },
      select: { id: true },
    });
    const ids = new Set(found.map((c) => c.id));
    if (!ids.has(senderId)) throw new NotFoundException(`Client expéditeur ${senderId} introuvable`);
    if (!ids.has(recipientId)) throw new NotFoundException(`Client destinataire ${recipientId} introuvable`);
  }

  private async assertCourierExists(courierId: string) {
    const exists = await this.prisma.user.count({ where: { id: courierId } });
    if (exists === 0) throw new NotFoundException(`Livreur ${courierId} introuvable`);
  }

  private async assertAgenciesExist(...agencyIds: (string | undefined)[]) {
    const ids = agencyIds.filter((id): id is string => Boolean(id));
    if (ids.length === 0) return;

    const found = await this.prisma.agency.findMany({
      where: { id: { in: ids } },
      select: { id: true },
    });
    const known = new Set(found.map((a) => a.id));
    for (const id of ids) {
      if (!known.has(id)) throw new NotFoundException(`Agence ${id} introuvable`);
    }
  }

  /** Convertit les Decimal en number pour un JSON propre. */
  private serialize<T extends { weightKg?: unknown; declaredValue?: unknown; price?: unknown }>(
    shipment: T,
  ) {
    return {
      ...shipment,
      weightKg: decimal(shipment.weightKg as Prisma.Decimal | null),
      declaredValue: decimal(shipment.declaredValue as Prisma.Decimal | null),
      price: decimal(shipment.price as Prisma.Decimal | null),
    };
  }
}
