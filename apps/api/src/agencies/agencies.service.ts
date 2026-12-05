import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { paginated, parsePagination } from '../common/utils.js';
import { DEMO_AGENCIES, isDemoMode } from '../common/demo-data.js';
import { demoDb, newId, type DemoAgency } from '../common/demo-store.js';
import { CreateAgencyDto, ListAgenciesQueryDto, UpdateAgencyDto } from './agency.dto.js';

@Injectable()
export class AgenciesService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateAgencyDto) {
    if (isDemoMode()) {
      const db = demoDb();
      if (db.agencies.some((a) => a.code.toUpperCase() === dto.code.toUpperCase())) {
        throw new ConflictException(`Le code agence « ${dto.code} » est déjà utilisé`);
      }
      const now = new Date();
      const agency: DemoAgency = {
        id: newId(),
        code: dto.code.toUpperCase(),
        name: dto.name,
        country: (dto.country ?? 'CD').toUpperCase(),
        city: dto.city,
        address: dto.address ?? null,
        phone: dto.phone ?? null,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      };
      db.agencies.push(agency);
      return agency;
    }

    const existing = await this.prisma.agency.count({ where: { code: dto.code } });
    if (existing > 0) {
      throw new ConflictException(`Le code agence « ${dto.code} » est déjà utilisé`);
    }
    return this.prisma.agency.create({ data: dto });
  }

  async findAll(query: ListAgenciesQueryDto) {
    if (isDemoMode()) {
      const { page, pageSize } = parsePagination(
        query.page?.toString(),
        query.pageSize?.toString(),
      );
      const db = demoDb();
      const items = db.agencies
        .filter((a) => !query.city || a.city.toLowerCase() === query.city.toLowerCase())
        .filter(
          (a) => !query.country || a.country.toUpperCase() === query.country.toUpperCase(),
        )
        .map((a) => ({
          ...a,
          counts: {
            shipments: db.shipments.filter(
              (s) => s.originAgencyId === a.id || s.destinationAgencyId === a.id,
            ).length,
          },
        }));
      return { ...paginated(items, items.length, page, pageSize), demo: true };
    }

    const { page, pageSize, skip, take } = parsePagination(
      query.page?.toString(),
      query.pageSize?.toString(),
    );

    const where: Prisma.AgencyWhereInput = {
      ...(query.city ? { city: { equals: query.city, mode: 'insensitive' } } : {}),
      ...(query.country
        ? { country: { equals: query.country.toUpperCase() } }
        : {}),
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.agency.findMany({ where, orderBy: { name: 'asc' }, skip, take }),
      this.prisma.agency.count({ where }),
    ]);

    return paginated(items, total, page, pageSize);
  }

  async findOne(id: string) {
    if (isDemoMode()) {
      const db = demoDb();
      const agency = db.agencies.find((a) => a.id === id);
      if (!agency) throw new NotFoundException(`Agence ${id} introuvable`);
      return {
        ...agency,
        users: db.users.filter((u) => u.agencyId === id),
        _count: {
          originShipments: db.shipments.filter((s) => s.originAgencyId === id).length,
          targetShipments: db.shipments.filter((s) => s.destinationAgencyId === id)
            .length,
        },
        demo: true,
      };
    }

    const agency = await this.prisma.agency.findUnique({
      where: { id },
      include: {
        users: { select: { id: true, fullName: true, role: true } },
        _count: { select: { originShipments: true, targetShipments: true } },
      },
    });

    if (!agency) {
      throw new NotFoundException(`Agence ${id} introuvable`);
    }

    return agency;
  }

  async update(id: string, dto: UpdateAgencyDto) {
    if (isDemoMode()) {
      const db = demoDb();
      const agency = db.agencies.find((a) => a.id === id);
      if (!agency) throw new NotFoundException(`Agence ${id} introuvable`);
      Object.assign(agency, dto, { updatedAt: new Date() });
      return agency;
    }

    await this.ensureExists(id);

    if (dto.code) {
      const clash = await this.prisma.agency.count({
        where: { code: dto.code, NOT: { id } },
      });
      if (clash > 0) {
        throw new ConflictException(`Le code agence « ${dto.code} » est déjà utilisé`);
      }
    }

    return this.prisma.agency.update({ where: { id }, data: dto });
  }

  async remove(id: string) {
    if (isDemoMode()) {
      const agency = demoDb().agencies.find((a) => a.id === id);
      if (!agency) throw new NotFoundException(`Agence ${id} introuvable`);
      agency.isActive = false;
      agency.updatedAt = new Date();
      return;
    }

    await this.ensureExists(id);
    return this.prisma.agency.update({ where: { id }, data: { isActive: false } });
  }

  private async ensureExists(id: string) {
    const exists = await this.prisma.agency.count({ where: { id } });
    if (exists === 0) {
      throw new NotFoundException(`Agence ${id} introuvable`);
    }
  }
}
