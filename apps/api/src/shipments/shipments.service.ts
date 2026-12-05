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
  demoDb,
  nextTrackingNumber,
  newId,
  presentShipment,
  presentShipmentDetail,
  sortDemoShipments,
  type DemoRecord,
} from '../common/demo-store.js';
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
    if (isDemoMode()) return this.demoCreate(dto);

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
        originCountry: (dto.originCountry ?? 'CD').toUpperCase(),
        destinationCountry: (dto.destinationCountry ?? 'CD').toUpperCase(),
        originCity: dto.originCity ?? null,
        destinationCity: dto.destinationCity ?? null,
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
      ...(query.destinationCountry
        ? { destinationCountry: query.destinationCountry.toUpperCase() }
        : {}),
      ...(query.originCountry
        ? { originCountry: query.originCountry.toUpperCase() }
        : {}),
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
      const demo = demoDb().shipments.find((s) => s.id === id);
      if (!demo) throw new NotFoundException(`Expédition ${id} introuvable`);
      return presentShipmentDetail(demo);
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
        originCountry: true,
        destinationCountry: true,
        originCity: true,
        destinationCity: true,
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
    if (isDemoMode()) return this.demoUpdate(id, dto);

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
    if (isDemoMode()) return this.demoUpdateStatus(id, dto);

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

  /** Statistiques agrégées pour le tableau de bord d'administration. */
  async stats() {
    if (isDemoMode()) return this.demoStats();

    const [total, grouped, delivered, cancelled, customers, agencies, revenue] =
      await this.prisma.$transaction([
        this.prisma.shipment.count(),
        this.prisma.shipment.groupBy({
          by: ['status'],
          _count: { _all: true },
        }),
        this.prisma.shipment.count({ where: { status: ShipmentStatus.DELIVERED } }),
        this.prisma.shipment.count({ where: { status: ShipmentStatus.CANCELLED } }),
        this.prisma.customer.count(),
        this.prisma.agency.count(),
        this.prisma.shipment.aggregate({
          _sum: { price: true },
          where: { status: { not: ShipmentStatus.CANCELLED } },
        }),
      ]);

    const terminal = new Set<ShipmentStatus>([
      ShipmentStatus.DELIVERED,
      ShipmentStatus.RETURNED,
      ShipmentStatus.CANCELLED,
    ]);

    const byStatus = Object.fromEntries(
      Object.values(ShipmentStatus).map((status) => [status, 0]),
    ) as Record<ShipmentStatus, number>;

    let active = 0;
    for (const group of grouped) {
      byStatus[group.status] = group._count._all;
      if (!terminal.has(group.status)) active += group._count._all;
    }

    const byCountryRaw = await this.prisma.shipment.groupBy({
      by: ['destinationCountry'],
      _count: { _all: true },
    });

    return {
      total,
      active,
      delivered,
      cancelled,
      revenue: decimal(revenue._sum.price),
      customers,
      agencies,
      byStatus,
      byCountry: byCountryRaw
        .map((row) => ({ code: row.destinationCountry, count: row._count._all }))
        .sort((a, b) => b.count - a.count),
    };
  }

  /** Livreurs disponibles pour l'affectation d'une expédition. */
  async couriers() {
    if (isDemoMode()) return this.demoCouriers();

    return this.prisma.user.findMany({
      where: { role: 'COURIER', isActive: true },
      select: { id: true, fullName: true, phone: true, agencyId: true },
      orderBy: { fullName: 'asc' },
    });
  }

  // -------------------------------------------------------------------------
  // Mode démonstration (aucune DATABASE_URL configurée)
  // -------------------------------------------------------------------------

  private demoFindAll(query: ListShipmentsQueryDto) {
    const { page, pageSize } = parsePagination(
      query.page?.toString(),
      query.pageSize?.toString(),
    );

    let items: DemoRecord[] = [...demoDb().shipments];

    if (query.status) items = items.filter((s) => s.status === query.status);
    if (query.priority) items = items.filter((s) => s.priority === query.priority);
    if (query.destinationCountry) {
      const code = query.destinationCountry.toUpperCase();
      items = items.filter((s) => s.destinationCountry === code);
    }
    if (query.originCountry) {
      const code = query.originCountry.toUpperCase();
      items = items.filter((s) => s.originCountry === code);
    }
    if (query.senderId) items = items.filter((s) => s.senderId === query.senderId);
    if (query.recipientId) {
      items = items.filter((s) => s.recipientId === query.recipientId);
    }
    if (query.customerId) {
      items = items.filter(
        (s) => s.senderId === query.customerId || s.recipientId === query.customerId,
      );
    }
    if (query.courierId) items = items.filter((s) => s.courierId === query.courierId);
    if (query.agencyId) {
      items = items.filter(
        (s) =>
          s.originAgencyId === query.agencyId ||
          s.destinationAgencyId === query.agencyId,
      );
    }
    if (query.search) {
      const needle = query.search.trim().toLowerCase();
      const customers = demoDb().customers;
      items = items.filter((s) => {
        const sender = customers.find((c) => c.id === s.senderId)?.fullName ?? '';
        const recipient = customers.find((c) => c.id === s.recipientId)?.fullName ?? '';
        return (
          s.trackingNumber.toLowerCase().includes(needle) ||
          (s.description ?? '').toLowerCase().includes(needle) ||
          sender.toLowerCase().includes(needle) ||
          recipient.toLowerCase().includes(needle)
        );
      });
    }

    const total = items.length;
    const start = (page - 1) * pageSize;
    const pageItems = sortDemoShipments(items, query.order).slice(
      start,
      start + pageSize,
    );

    return {
      ...paginated(pageItems.map(presentShipment), total, page, pageSize),
      demo: true,
    };
  }

  private demoTrack(trackingNumber: string) {
    const needle = trackingNumber.trim().toUpperCase();
    const match = demoDb().shipments.find((s) => s.trackingNumber === needle);
    if (!match) {
      throw new NotFoundException(`Aucune expédition avec le numéro ${trackingNumber}`);
    }

    const detail = presentShipmentDetail(match);

    return {
      trackingNumber: detail.trackingNumber,
      status: detail.status,
      priority: detail.priority,
      description: detail.description,
      expectedAt: detail.expectedAt,
      deliveredAt: detail.deliveredAt,
      createdAt: detail.createdAt,
      originCountry: detail.originCountry,
      destinationCountry: detail.destinationCountry,
      originCity: detail.originCity,
      destinationCity: detail.destinationCity,
      originAgency: detail.originAgency,
      destinationAgency: detail.destinationAgency,
      recipient: {
        fullName: detail.recipient.fullName,
        city: detail.recipient.city,
      },
      events: detail.events,
      demo: true,
    };
  }

  // -------------------------------------------------------------------------
  // Écritures en mode démonstration
  // -------------------------------------------------------------------------

  private demoCreate(dto: CreateShipmentDto) {
    const db = demoDb();
    const sender = db.customers.find((c) => c.id === dto.senderId);
    const recipient = db.customers.find((c) => c.id === dto.recipientId);
    if (!sender) {
      throw new NotFoundException(`Client expéditeur ${dto.senderId} introuvable`);
    }
    if (!recipient) {
      throw new NotFoundException(`Client destinataire ${dto.recipientId} introuvable`);
    }
    if (dto.originAgencyId && !db.agencies.some((a) => a.id === dto.originAgencyId)) {
      throw new NotFoundException(`Agence ${dto.originAgencyId} introuvable`);
    }
    if (
      dto.destinationAgencyId &&
      !db.agencies.some((a) => a.id === dto.destinationAgencyId)
    ) {
      throw new NotFoundException(`Agence ${dto.destinationAgencyId} introuvable`);
    }
    if (dto.courierId && !db.users.some((u) => u.id === dto.courierId)) {
      throw new NotFoundException(`Livreur ${dto.courierId} introuvable`);
    }

    const now = new Date();
    const origin = db.agencies.find((a) => a.id === dto.originAgencyId);

    const record: DemoRecord = {
      id: newId(),
      trackingNumber: nextTrackingNumber(),
      status: ShipmentStatus.PENDING,
      priority: dto.priority ?? 'STANDARD',
      originCountry: (dto.originCountry ?? 'CD').toUpperCase(),
      destinationCountry: (dto.destinationCountry ?? 'CD').toUpperCase(),
      originCity: dto.originCity ?? origin?.city ?? null,
      destinationCity:
        dto.destinationCity ??
        db.agencies.find((a) => a.id === dto.destinationAgencyId)?.city ??
        null,
      description: dto.description ?? null,
      quantity: dto.quantity ?? 1,
      weightKg: dto.weightKg ?? null,
      lengthCm: dto.lengthCm ?? null,
      widthCm: dto.widthCm ?? null,
      heightCm: dto.heightCm ?? null,
      declaredValue: dto.declaredValue ?? null,
      price: dto.price ?? null,
      currency: dto.currency ?? 'USD',
      paymentStatus: dto.paymentStatus ?? 'UNPAID',
      paymentMethod: dto.paymentMethod ?? null,
      notes: dto.notes ?? null,
      senderId: dto.senderId,
      recipientId: dto.recipientId,
      originAgencyId: dto.originAgencyId ?? null,
      destinationAgencyId: dto.destinationAgencyId ?? null,
      courierId: dto.courierId ?? null,
      expectedAt: dto.expectedAt ? new Date(dto.expectedAt) : null,
      createdAt: now,
      updatedAt: now,
      deliveredAt: null,
      pickedUpAt: null,
      cancelledAt: null,
      events: [
        {
          status: ShipmentStatus.PENDING,
          location: origin?.city ?? null,
          note: 'Expédition enregistrée',
          createdAt: now,
        },
      ],
    };

    db.shipments.unshift(record);
    return presentShipment(record);
  }

  private demoUpdate(id: string, dto: UpdateShipmentDto) {
    const db = demoDb();
    const record = db.shipments.find((s) => s.id === id);
    if (!record) throw new NotFoundException(`Expédition ${id} introuvable`);

    Object.assign(record, {
      ...dto,
      expectedAt: dto.expectedAt ? new Date(dto.expectedAt) : record.expectedAt,
      updatedAt: new Date(),
    });

    return presentShipment(record);
  }

  private demoUpdateStatus(id: string, dto: UpdateShipmentStatusDto) {
    const db = demoDb();
    const record = db.shipments.find((s) => s.id === id);
    if (!record) throw new NotFoundException(`Expédition ${id} introuvable`);

    if (record.status === dto.status) {
      throw new ConflictException(`L'expédition est déjà au statut ${dto.status}`);
    }

    const allowed = ALLOWED_TRANSITIONS[record.status];
    if (!allowed.includes(dto.status)) {
      throw new BadRequestException(
        `Transition ${record.status} → ${dto.status} impossible. ` +
          `Statuts autorisés : ${allowed.join(', ') || 'aucun'}`,
      );
    }

    const now = new Date();
    record.status = dto.status;
    record.updatedAt = now;
    if (dto.status === ShipmentStatus.PICKED_UP) record.pickedUpAt = now;
    if (dto.status === ShipmentStatus.DELIVERED) record.deliveredAt = now;
    if (dto.status === ShipmentStatus.CANCELLED) record.cancelledAt = now;

    record.events.push({
      status: dto.status,
      location: dto.location ?? null,
      note: dto.note ?? null,
      createdAt: now,
    });

    return presentShipment(record);
  }

  /** Statistiques du tableau de bord (mode démo uniquement). */
  demoStats() {
    const db = demoDb();
    const byStatus = Object.fromEntries(
      Object.values(ShipmentStatus).map((status) => [
        status,
        db.shipments.filter((s) => s.status === status).length,
      ]),
    ) as Record<ShipmentStatus, number>;

    const active = db.shipments.filter(
      (s) =>
        !['DELIVERED', 'RETURNED', 'CANCELLED'].includes(s.status),
    ).length;

    const revenue = db.shipments
      .filter((s) => s.status !== 'CANCELLED')
      .reduce((sum, s) => sum + (s.price ?? 0), 0);

    return {
      total: db.shipments.length,
      active,
      delivered: byStatus.DELIVERED,
      cancelled: byStatus.CANCELLED,
      revenue: Math.round(revenue * 100) / 100,
      customers: db.customers.length,
      agencies: db.agencies.length,
      byStatus,
      byCountry: this.countByCountry(demoDb().shipments),
      demo: true,
    };
  }

  /** Répartition des expéditions par pays d'arrivée. */
  private countByCountry(
    shipments: { destinationCountry: string }[],
  ): { code: string; count: number }[] {
    const map = new Map<string, number>();
    for (const shipment of shipments) {
      map.set(shipment.destinationCountry, (map.get(shipment.destinationCountry) ?? 0) + 1);
    }
    return [...map.entries()]
      .map(([code, count]) => ({ code, count }))
      .sort((a, b) => b.count - a.count);
  }

  /** Liste des livreurs disponibles (mode démo). */
  demoCouriers() {
    return demoDb().users.filter((user) => user.role === 'COURIER');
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
