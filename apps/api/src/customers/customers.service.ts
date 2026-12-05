import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { CustomerType } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { paginated, parsePagination } from '../common/utils.js';
import { isDemoMode } from '../common/demo-data.js';
import { demoDb, newId, type DemoCustomer } from '../common/demo-store.js';
import { CreateCustomerDto, ListCustomersQueryDto, UpdateCustomerDto } from './customer.dto.js';

@Injectable()
export class CustomersService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateCustomerDto) {
    if (isDemoMode()) {
      const db = demoDb();
      if (db.customers.some((c) => c.phone === dto.phone && c.isActive)) {
        throw new ConflictException(
          `Un client actif utilise déjà le numéro ${dto.phone}`,
        );
      }
      const now = new Date();
      const customer: DemoCustomer = {
        id: newId(),
        type: dto.type ?? CustomerType.INDIVIDUAL,
        fullName: dto.fullName,
        phone: dto.phone,
        email: dto.email ?? null,
        address: dto.address ?? null,
        city: dto.city ?? null,
        taxId: dto.taxId ?? null,
        notes: dto.notes ?? null,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      };
      db.customers.unshift(customer);
      return customer;
    }

    return this.prisma.customer.create({ data: dto });
  }

  async findAll(query: ListCustomersQueryDto) {
    const { page, pageSize, skip, take } = parsePagination(
      query.page?.toString(),
      query.pageSize?.toString(),
    );

    const where: Prisma.CustomerWhereInput = {
      ...(query.type ? { type: query.type } : {}),
      ...(query.search
        ? {
            OR: [
              { fullName: { contains: query.search, mode: 'insensitive' } },
              { phone: { contains: query.search } },
              { email: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    if (isDemoMode()) return this.demoFindAll(query);

    const [items, total] = await this.prisma.$transaction([
      this.prisma.customer.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
      this.prisma.customer.count({ where }),
    ]);

    return paginated(items, total, page, pageSize);
  }

  async findOne(id: string) {
    if (isDemoMode()) {
      const db = demoDb();
      const customer = db.customers.find((c) => c.id === id);
      if (!customer) throw new NotFoundException(`Client ${id} introuvable`);
      const shipments = db.shipments
        .filter((s) => s.senderId === id || s.recipientId === id)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      return {
        ...customer,
        sentShipments: shipments.filter((s) => s.senderId === id).slice(0, 10),
        receivedShipments: shipments.filter((s) => s.recipientId === id).slice(0, 10),
        counts: {
          sent: shipments.filter((s) => s.senderId === id).length,
          received: shipments.filter((s) => s.recipientId === id).length,
        },
        demo: true,
      };
    }

    const customer = await this.prisma.customer.findUnique({
      where: { id },
      include: {
        sentShipments: { take: 10, orderBy: { createdAt: 'desc' } },
        receivedShipments: { take: 10, orderBy: { createdAt: 'desc' } },
      },
    });

    if (!customer) {
      throw new NotFoundException(`Client ${id} introuvable`);
    }

    return customer;
  }

  async update(id: string, dto: UpdateCustomerDto) {
    if (isDemoMode()) {
      const customer = demoDb().customers.find((c) => c.id === id);
      if (!customer) throw new NotFoundException(`Client ${id} introuvable`);
      Object.assign(customer, dto, { updatedAt: new Date() });
      return customer;
    }

    await this.ensureExists(id);
    return this.prisma.customer.update({ where: { id }, data: dto });
  }

  async remove(id: string) {
    if (isDemoMode()) {
      const customer = demoDb().customers.find((c) => c.id === id);
      if (!customer) throw new NotFoundException(`Client ${id} introuvable`);
      customer.isActive = false;
      customer.updatedAt = new Date();
      return;
    }

    await this.ensureExists(id);
    // Suppression logique : un client garde l'historique de ses expéditions.
    return this.prisma.customer.update({ where: { id }, data: { isActive: false } });
  }

  private demoFindAll(query: ListCustomersQueryDto) {
    const { page, pageSize } = parsePagination(
      query.page?.toString(),
      query.pageSize?.toString(),
    );

    let items = [...demoDb().customers];

    if (query.type) items = items.filter((c) => c.type === query.type);
    if (query.search) {
      const needle = query.search.trim().toLowerCase();
      items = items.filter(
        (c) =>
          c.fullName.toLowerCase().includes(needle) ||
          c.phone.toLowerCase().includes(needle) ||
          (c.email ?? '').toLowerCase().includes(needle) ||
          (c.city ?? '').toLowerCase().includes(needle),
      );
    }

    const shipments = demoDb().shipments;
    const total = items.length;
    const start = (page - 1) * pageSize;

    return {
      ...paginated(
        items.slice(start, start + pageSize).map((customer) => ({
          ...customer,
          counts: {
            sent: shipments.filter((s) => s.senderId === customer.id).length,
            received: shipments.filter((s) => s.recipientId === customer.id).length,
          },
        })),
        total,
        page,
        pageSize,
      ),
      demo: true,
    };
  }

  private async ensureExists(id: string) {
    const exists = await this.prisma.customer.count({ where: { id } });
    if (exists === 0) {
      throw new NotFoundException(`Client ${id} introuvable`);
    }
  }
}
