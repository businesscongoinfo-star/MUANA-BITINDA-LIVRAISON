import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { paginated, parsePagination } from '../common/utils.js';
import { DEMO_AGENCIES, isDemoMode } from '../common/demo-data.js';
import { CreateAgencyDto, ListAgenciesQueryDto, UpdateAgencyDto } from './agency.dto.js';

@Injectable()
export class AgenciesService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateAgencyDto) {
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
      const items = DEMO_AGENCIES.filter(
        (a) => !query.city || a.city.toLowerCase() === query.city.toLowerCase(),
      );
      return { ...paginated(items, items.length, page, pageSize), demo: true };
    }

    const { page, pageSize, skip, take } = parsePagination(
      query.page?.toString(),
      query.pageSize?.toString(),
    );

    const where: Prisma.AgencyWhereInput = query.city
      ? { city: { equals: query.city, mode: 'insensitive' } }
      : {};

    const [items, total] = await this.prisma.$transaction([
      this.prisma.agency.findMany({ where, orderBy: { name: 'asc' }, skip, take }),
      this.prisma.agency.count({ where }),
    ]);

    return paginated(items, total, page, pageSize);
  }

  async findOne(id: string) {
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
