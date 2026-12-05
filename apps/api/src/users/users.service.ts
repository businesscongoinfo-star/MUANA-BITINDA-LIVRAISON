import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { Role } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { paginated, parsePagination } from '../common/utils.js';
import { isDemoMode } from '../common/demo-data.js';
import { demoDb, newId } from '../common/demo-store.js';
import { demoUsers, type DemoUser } from '../common/demo-users.js';
import { CreateUserDto, ListUsersQueryDto, UpdateUserDto } from './user.dto.js';

const USER_SELECT = {
  id: true,
  email: true,
  fullName: true,
  phone: true,
  role: true,
  isActive: true,
  countries: true,
  permissions: true,
  agencyId: true,
  lastConnectionAt: true,
  createdAt: true,
  updatedAt: true,
  agency: { select: { id: true, code: true, name: true, city: true, country: true } },
} satisfies Prisma.UserSelect;

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateUserDto) {
    const email = dto.email.trim().toLowerCase();

    if (isDemoMode()) {
      const users = demoUsers();
      if (users.some((user) => user.email === email)) {
        throw new ConflictException(`Un compte utilise déjà l'adresse ${email}`);
      }
      const now = new Date();
      const user: DemoUser = {
        id: newId(),
        email,
        fullName: dto.fullName,
        phone: dto.phone ?? null,
        role: (dto.role ?? Role.AGENT) as Role,
        agencyId: dto.agencyId ?? null,
        countries: (dto.countries ?? []).map((code) => code.toUpperCase()),
        permissions: dto.permissions ?? [],
        isActive: dto.isActive ?? true,
        lastConnectionAt: null,
        createdAt: now,
        updatedAt: now,
      };
      users.unshift(user);
      return this.demoPresent(user);
    }

    const clash = await this.prisma.user.count({ where: { email } });
    if (clash > 0) {
      throw new ConflictException(`Un compte utilise déjà l'adresse ${email}`);
    }
    await this.assertAgencyExists(dto.agencyId);

    const created = await this.prisma.user.create({
      data: {
        email,
        fullName: dto.fullName,
        phone: dto.phone ?? null,
        role: dto.role ?? Role.AGENT,
        agencyId: dto.agencyId ?? null,
        countries: (dto.countries ?? []).map((code) => code.toUpperCase()),
        permissions: dto.permissions ?? [],
        isActive: dto.isActive ?? true,
      },
      select: USER_SELECT,
    });

    return created;
  }

  async findAll(query: ListUsersQueryDto) {
    if (isDemoMode()) return this.demoFindAll(query);

    const { page, pageSize, skip, take } = parsePagination(
      query.page?.toString(),
      query.pageSize?.toString(),
    );

    const where: Prisma.UserWhereInput = {
      ...(query.role ? { role: query.role } : {}),
      ...(query.agencyId ? { agencyId: query.agencyId } : {}),
      ...(query.country ? { countries: { has: query.country.toUpperCase() } } : {}),
      ...(query.search
        ? {
            OR: [
              { fullName: { contains: query.search, mode: 'insensitive' } },
              { email: { contains: query.search, mode: 'insensitive' } },
              { phone: { contains: query.search } },
            ],
          }
        : {}),
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        select: USER_SELECT,
        orderBy: [{ role: 'asc' }, { fullName: 'asc' }],
        skip,
        take,
      }),
      this.prisma.user.count({ where }),
    ]);

    return paginated(items, total, page, pageSize);
  }

  async findOne(id: string) {
    if (isDemoMode()) {
      const user = demoUsers().find((u) => u.id === id);
      if (!user) throw new NotFoundException(`Membre ${id} introuvable`);
      return this.demoPresent(user, true);
    }

    const user = await this.prisma.user.findUnique({
      where: { id },
      select: USER_SELECT,
    });
    if (!user) throw new NotFoundException(`Membre ${id} introuvable`);

    return user;
  }

  async update(id: string, dto: UpdateUserDto) {
    if (isDemoMode()) {
      const user = demoUsers().find((u) => u.id === id);
      if (!user) throw new NotFoundException(`Membre ${id} introuvable`);
      if (dto.email) {
        const email = dto.email.trim().toLowerCase();
        if (demoUsers().some((u) => u.email === email && u.id !== id)) {
          throw new ConflictException(`Un compte utilise déjà l'adresse ${email}`);
        }
        user.email = email;
      }
      if (dto.fullName) user.fullName = dto.fullName;
      if (dto.phone !== undefined) user.phone = dto.phone ?? null;
      if (dto.role) user.role = dto.role;
      if (dto.agencyId !== undefined) user.agencyId = dto.agencyId ?? null;
      if (dto.countries) {
        user.countries = dto.countries.map((code) => code.toUpperCase());
      }
      if (dto.permissions) user.permissions = dto.permissions;
      if (dto.isActive !== undefined) user.isActive = dto.isActive;
      user.updatedAt = new Date();
      return this.demoPresent(user, true);
    }

    await this.ensureExists(id);
    await this.assertAgencyExists(dto.agencyId);

    if (dto.email) {
      const email = dto.email.trim().toLowerCase();
      const clash = await this.prisma.user.count({
        where: { email, NOT: { id } },
      });
      if (clash > 0) {
        throw new ConflictException(`Un compte utilise déjà l'adresse ${email}`);
      }
    }

    return this.prisma.user.update({
      where: { id },
      data: {
        ...(dto.email ? { email: dto.email.trim().toLowerCase() } : {}),
        ...(dto.fullName ? { fullName: dto.fullName } : {}),
        ...(dto.phone !== undefined ? { phone: dto.phone ?? null } : {}),
        ...(dto.role ? { role: dto.role } : {}),
        ...(dto.agencyId !== undefined ? { agencyId: dto.agencyId ?? null } : {}),
        ...(dto.countries
          ? { countries: dto.countries.map((code) => code.toUpperCase()) }
          : {}),
        ...(dto.permissions ? { permissions: dto.permissions } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
      select: USER_SELECT,
    });
  }

  /** Désactivation logique : un membre garde l'historique de ses colis. */
  async remove(id: string) {
    if (isDemoMode()) {
      const user = demoUsers().find((u) => u.id === id);
      if (!user) throw new NotFoundException(`Membre ${id} introuvable`);
      user.isActive = false;
      user.updatedAt = new Date();
      return;
    }

    await this.ensureExists(id);
    await this.prisma.user.update({
      where: { id },
      data: { isActive: false, countries: [] },
    });
  }

  /** Répartition de l'équipe : rôles, pays couverts, comptes inactifs. */
  async overview() {
    if (isDemoMode()) {
      const users = demoUsers();
      return this.buildOverview(
        users.map((user) => ({
          role: user.role,
          countries: user.countries,
          isActive: user.isActive,
        })),
      );
    }

    const users = await this.prisma.user.findMany({
      select: { role: true, countries: true, isActive: true },
    });

    return this.buildOverview(users);
  }

  private buildOverview(
    users: { role: Role; countries: string[]; isActive: boolean }[],
  ) {
    const byRole = Object.fromEntries(
      Object.values(Role).map((role) => [
        role,
        users.filter((user) => user.role === role).length,
      ]),
    ) as Record<Role, number>;

    const byCountry = new Map<string, number>();
    for (const user of users) {
      if (!user.isActive) continue;
      for (const code of user.countries) {
        byCountry.set(code, (byCountry.get(code) ?? 0) + 1);
      }
    }

    return {
      total: users.length,
      active: users.filter((user) => user.isActive).length,
      inactive: users.filter((user) => !user.isActive).length,
      byRole,
      byCountry: [...byCountry.entries()]
        .map(([code, count]) => ({ code, count }))
        .sort((a, b) => b.count - a.count),
    };
  }

  // ---------------------------------------------------------------------------
  // Démonstration
  // ---------------------------------------------------------------------------

  private demoPresent(user: DemoUser, withActivity = false) {
    const agency = user.agencyId
      ? demoDb().agencies.find((a) => a.id === user.agencyId)
      : undefined;

    return {
      ...user,
      agency: agency
        ? {
            id: agency.id,
            code: agency.code,
            name: agency.name,
            city: agency.city,
            country: agency.country,
          }
        : null,
      ...(withActivity
        ? {
            stats: {
              assigned: demoDb().shipments.filter((s) => s.courierId === user.id).length,
              delivered: demoDb().shipments.filter(
                (s) => s.courierId === user.id && s.status === 'DELIVERED',
              ).length,
            },
            demo: true,
          }
        : {}),
    };
  }

  private demoFindAll(query: ListUsersQueryDto) {
    const { page, pageSize } = parsePagination(
      query.page?.toString(),
      query.pageSize?.toString(),
    );

    let items = demoUsers().map((user) => this.demoPresent(user));

    if (query.role) items = items.filter((user) => user.role === query.role);
    if (query.agencyId) items = items.filter((u) => u.agencyId === query.agencyId);
    if (query.country) {
      const code = query.country.toUpperCase();
      items = items.filter((u) => u.countries.includes(code));
    }
    if (query.search) {
      const needle = query.search.trim().toLowerCase();
      items = items.filter(
        (u) =>
          u.fullName.toLowerCase().includes(needle) ||
          u.email.toLowerCase().includes(needle) ||
          (u.phone ?? '').includes(needle),
      );
    }

    const order: Role[] = [Role.ADMIN, Role.MANAGER, Role.AGENT, Role.COURIER];
    items.sort(
      (a, b) =>
        order.indexOf(a.role) - order.indexOf(b.role) ||
        a.fullName.localeCompare(b.fullName),
    );

    const total = items.length;
    const start = (page - 1) * pageSize;

    return {
      ...paginated(items.slice(start, start + pageSize), total, page, pageSize),
      demo: true,
    };
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  private async ensureExists(id: string) {
    const exists = await this.prisma.user.count({ where: { id } });
    if (exists === 0) throw new NotFoundException(`Membre ${id} introuvable`);
  }

  private async assertAgencyExists(agencyId?: string) {
    if (!agencyId) return;
    const exists = await this.prisma.agency.count({ where: { id: agencyId } });
    if (exists === 0) throw new NotFoundException(`Agence ${agencyId} introuvable`);
  }
}
