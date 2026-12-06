import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { FieldValue } from 'firebase-admin/firestore';
import { ShipmentStatus, TERMINAL_STATUSES } from '../common/enums.js';
import { FirestoreService } from '../firebase/firestore.service.js';
import { COLLECTIONS, searchKey, toPlain } from '../firebase/firestore.helpers.js';
import {
  matchesSearch,
  newId,
  patchOne,
  readAll,
  readOne,
} from '../firebase/firestore.utils.js';
import { paginated, parsePagination } from '../common/utils.js';
import { isDemoMode } from '../common/demo-data.js';
import {
  demoDb,
  nextTrackingNumber,
  newId as demoNewId,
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

/**
 * Liste d'événements d'une expédition, toujours sous forme de tableau triable.
 * (Un document ancien ou partiel peut ne pas avoir de tableau `events`.)
 */
function eventList(events: unknown): ShipmentEvent[] {
  return Array.isArray(events) ? (events as ShipmentEvent[]) : [];
}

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

type ShipmentEvent = {
  status: ShipmentStatus;
  location: string | null;
  note: string | null;
  createdAt: Date;
  createdById?: string | null;
};

type ShipmentDoc = {
  trackingNumber: string;
  status: ShipmentStatus;
  priority: string;
  originCountry: string;
  destinationCountry: string;
  originCity: string | null;
  destinationCity: string | null;
  description: string | null;
  quantity: number;
  weightKg: number | null;
  lengthCm: number | null;
  widthCm: number | null;
  heightCm: number | null;
  declaredValue: number | null;
  price: number | null;
  currency: string;
  paymentStatus: string;
  paymentMethod: string | null;
  notes: string | null;
  senderId: string;
  recipientId: string;
  originAgencyId: string | null;
  destinationAgencyId: string | null;
  courierId: string | null;
  expectedAt: Date | null;
  deliveredAt: Date | null;
  pickedUpAt: Date | null;
  cancelledAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  events: ShipmentEvent[];
  searchKey: string;
};

type AgencyLite = {
  id: string;
  code: string;
  name: string;
  city: string;
  country: string;
};

type CustomerLite = {
  id: string;
  fullName: string;
  phone: string;
  city: string | null;
};

type UserLite = {
  id: string;
  fullName: string;
  phone: string | null;
};

@Injectable()
export class ShipmentsService {
  constructor(private readonly firestore: FirestoreService) {}

  private get db() {
    return this.firestore.client;
  }

  async create(dto: CreateShipmentDto) {
    if (isDemoMode()) return this.demoCreate(dto);

    const db = this.db;
    const [agencies, users, customers] = await Promise.all([
      readAll<AgencyLite>(db, COLLECTIONS.agencies),
      readAll<{ fullName: string }>(db, COLLECTIONS.users),
      readAll<CustomerLite>(db, COLLECTIONS.customers),
    ]);

    const customerIds = new Set(customers.map((c) => c.id));
    if (!customerIds.has(dto.senderId)) {
      throw new NotFoundException(`Client expéditeur ${dto.senderId} introuvable`);
    }
    if (!customerIds.has(dto.recipientId)) {
      throw new NotFoundException(`Client destinataire ${dto.recipientId} introuvable`);
    }
    this.assertAgencies(agencies, dto.originAgencyId, dto.destinationAgencyId);
    if (dto.courierId && !users.some((u) => u.id === dto.courierId)) {
      throw new NotFoundException(`Livreur ${dto.courierId} introuvable`);
    }

    const trackingNumber = await this.nextTrackingNumber();
    const now = new Date();
    const origin = agencies.find((a) => a.id === dto.originAgencyId);
    const destination = agencies.find((a) => a.id === dto.destinationAgencyId);
    const record: ShipmentDoc = {
      trackingNumber,
      status: ShipmentStatus.PENDING,
      priority: dto.priority ?? 'STANDARD',
      originCountry: (dto.originCountry ?? origin?.country ?? 'CG').toUpperCase(),
      destinationCountry: (
        dto.destinationCountry ??
        destination?.country ??
        'CG'
      ).toUpperCase(),
      originCity: dto.originCity ?? origin?.city ?? null,
      destinationCity: dto.destinationCity ?? destination?.city ?? null,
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
      deliveredAt: null,
      pickedUpAt: null,
      cancelledAt: null,
      createdAt: now,
      updatedAt: now,
      events: [
        {
          status: ShipmentStatus.PENDING,
          location: origin?.city ?? null,
          note: 'Expédition enregistrée',
          createdAt: now,
          createdById: null,
        },
      ],
      searchKey: searchKey(trackingNumber),
    };

    const id = newId();
    await db
      .collection(COLLECTIONS.shipments)
      .doc(id)
      .set({ ...record, id });

    return this.present({ id, ...record });
  }

  async findAll(query: ListShipmentsQueryDto) {
    if (isDemoMode()) return this.demoFindAll(query);

    const db = this.db;
    const { page, pageSize } = parsePagination(
      query.page?.toString(),
      query.pageSize?.toString(),
    );

    const [shipments, customers, agencies, users] = await Promise.all([
      readAll<ShipmentDoc>(db, COLLECTIONS.shipments),
      readAll<CustomerLite>(db, COLLECTIONS.customers),
      readAll<AgencyLite>(db, COLLECTIONS.agencies),
      readAll<UserLite>(db, COLLECTIONS.users),
    ]);

    const customerMap = new Map(customers.map((c) => [c.id, c]));
    const agencyMap = new Map(agencies.map((a) => [a.id, a]));
    const userMap = new Map(users.map((u) => [u.id, u]));

    let items = shipments;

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
      items = items.filter(
        (s) =>
          matchesSearch(s, needle) ||
          (customerMap.get(s.senderId)?.fullName ?? '').toLowerCase().includes(needle) ||
          (customerMap.get(s.recipientId)?.fullName ?? '')
            .toLowerCase()
            .includes(needle),
      );
    }

    const asc = query.order === 'asc';
    items.sort(
      (a, b) =>
        (new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()) *
        (asc ? 1 : -1),
    );

    const total = items.length;
    const start = (page - 1) * pageSize;
    const pageItems = items.slice(start, start + pageSize);

    return paginated(
      pageItems.map((shipment) =>
        this.present(shipment, {
          customerMap,
          agencyMap,
          userMap,
        }),
      ),
      total,
      page,
      pageSize,
    );
  }

  async findOne(id: string) {
    if (isDemoMode()) {
      const demo = demoDb().shipments.find((s) => s.id === id);
      if (!demo) throw new NotFoundException(`Expédition ${id} introuvable`);
      return presentShipmentDetail(demo);
    }

    const shipment = await readOne<ShipmentDoc>(this.db, COLLECTIONS.shipments, id);
    if (!shipment) {
      throw new NotFoundException(`Expédition ${id} introuvable`);
    }

    return this.presentDetail(shipment);
  }

  /** Suivi public : renvoie uniquement les informations non sensibles. */
  async track(trackingNumber: string) {
    if (isDemoMode()) return this.demoTrack(trackingNumber);

    const db = this.db;
    const needle = trackingNumber.trim().toUpperCase();
    const shipments = await readAll<ShipmentDoc>(db, COLLECTIONS.shipments);
    const shipment = shipments.find((s) => s.trackingNumber === needle);

    if (!shipment) {
      throw new NotFoundException(`Aucune expédition avec le numéro ${trackingNumber}`);
    }

    const [customers, agencies] = await Promise.all([
      readAll<CustomerLite>(db, COLLECTIONS.customers),
      readAll<AgencyLite>(db, COLLECTIONS.agencies),
    ]);
    const recipient = customers.find((c) => c.id === shipment.recipientId);
    const origin = agencies.find((a) => a.id === shipment.originAgencyId);
    const destination = agencies.find((a) => a.id === shipment.destinationAgencyId);

    return {
      trackingNumber: shipment.trackingNumber,
      status: shipment.status,
      priority: shipment.priority,
      description: shipment.description,
      expectedAt: shipment.expectedAt,
      deliveredAt: shipment.deliveredAt,
      createdAt: shipment.createdAt,
      originCountry: shipment.originCountry,
      destinationCountry: shipment.destinationCountry,
      originCity: shipment.originCity,
      destinationCity: shipment.destinationCity,
      originAgency: origin ? { name: origin.name, city: origin.city } : null,
      destinationAgency: destination
        ? { name: destination.name, city: destination.city }
        : null,
      recipient: recipient
        ? { fullName: recipient.fullName, city: recipient.city }
        : null,
      events: [...eventList(shipment.events)]
        .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
        .map((event) => ({
          status: event.status,
          location: event.location,
          note: event.note,
          createdAt: event.createdAt,
        })),
    };
  }

  async update(id: string, dto: UpdateShipmentDto) {
    if (isDemoMode()) return this.demoUpdate(id, dto);

    const db = this.db;
    const existing = await readOne<ShipmentDoc>(db, COLLECTIONS.shipments, id);
    if (!existing) throw new NotFoundException(`Expédition ${id} introuvable`);

    const agencies = await readAll<AgencyLite>(db, COLLECTIONS.agencies);
    this.assertAgencies(agencies, dto.originAgencyId, dto.destinationAgencyId);

    if (dto.courierId) {
      const courier = await readOne<UserLite>(db, COLLECTIONS.users, dto.courierId);
      if (!courier) throw new NotFoundException(`Livreur ${dto.courierId} introuvable`);
    }

    const patch: Record<string, unknown> = {
      ...dto,
      expectedAt: dto.expectedAt ? new Date(dto.expectedAt) : undefined,
      updatedAt: new Date(),
    };
    if (dto.originCountry) patch.originCountry = dto.originCountry.toUpperCase();
    if (dto.destinationCountry) {
      patch.destinationCountry = dto.destinationCountry.toUpperCase();
    }
    if (dto.description) {
      patch.searchKey = searchKey(
        `${existing.trackingNumber} ${dto.description}`,
      );
    }

    await patchOne(db, COLLECTIONS.shipments, id, patch);
    return this.findOne(id);
  }

  async updateStatus(id: string, dto: UpdateShipmentStatusDto) {
    if (isDemoMode()) return this.demoUpdateStatus(id, dto);

    const db = this.db;
    const shipment = await readOne<ShipmentDoc>(db, COLLECTIONS.shipments, id);
    if (!shipment) throw new NotFoundException(`Expédition ${id} introuvable`);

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
      const user = await readOne<UserLite>(db, COLLECTIONS.users, dto.createdById);
      if (!user) {
        throw new NotFoundException(`Utilisateur ${dto.createdById} introuvable`);
      }
    }

    const now = new Date();
    const patch: Record<string, unknown> = {
      status: dto.status,
      updatedAt: now,
      events: FieldValue.arrayUnion({
        status: dto.status,
        location: dto.location ?? null,
        note: dto.note ?? null,
        createdAt: now,
        createdById: dto.createdById ?? null,
      }),
    };
    if (dto.status === ShipmentStatus.PICKED_UP) patch.pickedUpAt = now;
    if (dto.status === ShipmentStatus.DELIVERED) patch.deliveredAt = now;
    if (dto.status === ShipmentStatus.CANCELLED) patch.cancelledAt = now;

    await patchOne(db, COLLECTIONS.shipments, id, patch);
    return this.findOne(id);
  }

  /** Statistiques agrégées pour le tableau de bord d'administration. */
  async stats() {
    if (isDemoMode()) return this.demoStats();

    const db = this.db;
    const [shipments, customers, agencies] = await Promise.all([
      readAll<ShipmentDoc>(db, COLLECTIONS.shipments),
      readAll<CustomerLite>(db, COLLECTIONS.customers),
      readAll<AgencyLite>(db, COLLECTIONS.agencies),
    ]);

    const byStatus = Object.fromEntries(
      Object.values(ShipmentStatus).map((status) => [
        status,
        shipments.filter((s) => s.status === status).length,
      ]),
    ) as Record<ShipmentStatus, number>;

    const active = shipments.filter((s) => !TERMINAL_STATUSES.has(s.status)).length;
    const revenue = shipments
      .filter((s) => s.status !== ShipmentStatus.CANCELLED)
      .reduce((sum, s) => sum + (s.price ?? 0), 0);

    return {
      total: shipments.length,
      active,
      delivered: byStatus.DELIVERED,
      cancelled: byStatus.CANCELLED,
      revenue: Math.round(revenue * 100) / 100,
      customers: customers.length,
      agencies: agencies.length,
      byStatus,
      byCountry: this.countByCountry(shipments),
    };
  }

  /** Livreurs disponibles pour l'affectation d'une expédition. */
  async couriers() {
    if (isDemoMode()) return this.demoCouriers();

    const users = await readAll<{
      role: string;
      isActive: boolean;
      fullName: string;
      phone: string | null;
      agencyId: string | null;
    }>(this.db, COLLECTIONS.users);

    return users
      .filter((user) => user.role === 'COURIER' && user.isActive)
      .sort((a, b) => a.fullName.localeCompare(b.fullName))
      .map((user) => ({
        id: user.id,
        fullName: user.fullName,
        phone: user.phone,
        agencyId: user.agencyId,
      }));
  }

  // -------------------------------------------------------------------------
  // Sérialisation
  // -------------------------------------------------------------------------

  private present(
    shipment: ShipmentDoc & { id: string },
    lookups?: {
      customerMap: Map<string, CustomerLite>;
      agencyMap: Map<string, AgencyLite>;
      userMap: Map<string, UserLite>;
    },
  ) {
    const customer = (id: string) => {
      const found = lookups?.customerMap.get(id);
      return found
        ? {
            id: found.id,
            fullName: found.fullName,
            phone: found.phone,
            city: found.city,
          }
        : null;
    };
    const agency = (id: string | null) => {
      const found = id ? lookups?.agencyMap.get(id) : undefined;
      return found
        ? {
            id: found.id,
            code: found.code,
            name: found.name,
            city: found.city,
          }
        : null;
    };
    const courier = (id: string | null) => {
      const found = id ? lookups?.userMap.get(id) : undefined;
      return found
        ? { id: found.id, fullName: found.fullName, phone: found.phone }
        : null;
    };

    return {
      ...shipment,
      sender: customer(shipment.senderId),
      recipient: customer(shipment.recipientId),
      originAgency: agency(shipment.originAgencyId),
      destinationAgency: agency(shipment.destinationAgencyId),
      courier: courier(shipment.courierId),
    };
  }

  private async presentDetail(shipment: ShipmentDoc & { id: string }) {
    const db = this.db;
    const [customers, agencies, users] = await Promise.all([
      readAll<CustomerLite>(db, COLLECTIONS.customers),
      readAll<AgencyLite>(db, COLLECTIONS.agencies),
      readAll<UserLite>(db, COLLECTIONS.users),
    ]);

    const view = this.present(shipment, {
      customerMap: new Map(customers.map((c) => [c.id, c])),
      agencyMap: new Map(agencies.map((a) => [a.id, a])),
      userMap: new Map(users.map((u) => [u.id, u])),
    });

    return {
      ...view,
      events: [...eventList(shipment.events)]
        .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
        .map((event) => ({
          ...event,
          createdBy: event.createdById
            ? (users
                .filter((u) => u.id === event.createdById)
                .map((u) => ({ id: u.id, fullName: u.fullName }))[0] ?? null)
            : null,
        })),
    };
  }

  // -------------------------------------------------------------------------
  // Mode démonstration (aucune base configurée)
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
      id: demoNewId(),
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
      (s) => !['DELIVERED', 'RETURNED', 'CANCELLED'].includes(s.status),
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
      map.set(
        shipment.destinationCountry,
        (map.get(shipment.destinationCountry) ?? 0) + 1,
      );
    }
    return [...map.entries()]
      .map(([code, count]) => ({ code, count }))
      .sort((a, b) => b.count - a.count);
  }

  /** Liste des livreurs disponibles (mode démo). */
  demoCouriers() {
    return demoDb().users.filter((user) => user.role === 'COURIER');
  }

  // -------------------------------------------------------------------------
  // Helpers
  // -------------------------------------------------------------------------

  /**
   * Numéro de suivi MB-<année>-<séquence sur 6 chiffres>.
   * Le compteur est incrémenté atomiquement dans un document dédié.
   */
  private async nextTrackingNumber(): Promise<string> {
    const year = new Date().getFullYear();
    const ref = this.db.collection(COLLECTIONS.trackingCounters).doc(String(year));

    const value = await this.db.runTransaction(async (tx) => {
      const snapshot = await tx.get(ref);
      const current = snapshot.exists
        ? Number((snapshot.data() as { value?: number }).value ?? 0)
        : 0;
      const next = current + 1;
      tx.set(
        ref,
        toPlain({ year, value: next, updatedAt: new Date() }),
        { merge: true },
      );
      return next;
    });

    return `MB-${year}-${value.toString().padStart(6, '0')}`;
  }

  private assertAgencies(
    agencies: AgencyLite[],
    ...ids: (string | undefined)[]
  ) {
    const known = new Set(agencies.map((a) => a.id));
    for (const id of ids.filter((value): value is string => Boolean(value))) {
      if (!known.has(id)) throw new NotFoundException(`Agence ${id} introuvable`);
    }
  }
}
