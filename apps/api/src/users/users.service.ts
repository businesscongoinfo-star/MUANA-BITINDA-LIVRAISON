import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Role } from '../common/enums.js';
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
import { demoDb, newId as demoNewId } from '../common/demo-store.js';
import { demoUsers, type DemoUser } from '../common/demo-users.js';
import { CreateUserDto, ListUsersQueryDto, UpdateUserDto } from './user.dto.js';

type AgencyLite = {
  id: string;
  code: string;
  name: string;
  city: string;
  country: string;
};

type UserDoc = {
  email: string;
  fullName: string;
  phone: string | null;
  role: Role;
  agencyId: string | null;
  countries: string[];
  permissions: string[];
  isActive: boolean;
  lastConnectionAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  searchKey: string;
};

const ROLE_ORDER: Role[] = [Role.ADMIN, Role.MANAGER, Role.AGENT, Role.COURIER];

@Injectable()
export class UsersService {
  constructor(private readonly firestore: FirestoreService) {}

  private get db() {
    return this.firestore.client;
  }

  async create(dto: CreateUserDto) {
    const email = dto.email.trim().toLowerCase();

    if (isDemoMode()) {
      const users = demoUsers();
      if (users.some((user) => user.email === email)) {
        throw new ConflictException(`Un compte utilise déjà l'adresse ${email}`);
      }
      const now = new Date();
      const user: DemoUser = {
        id: demoNewId(),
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

    const existing = await readAll<UserDoc>(this.db, COLLECTIONS.users);
    if (existing.some((user) => user.email === email)) {
      throw new ConflictException(`Un compte utilise déjà l'adresse ${email}`);
    }
    await this.assertAgencyExists(dto.agencyId);

    const now = new Date();
    const record: UserDoc = {
      email,
      fullName: dto.fullName,
      phone: dto.phone ?? null,
      role: dto.role ?? Role.AGENT,
      agencyId: dto.agencyId ?? null,
      countries: (dto.countries ?? []).map((code) => code.toUpperCase()),
      permissions: dto.permissions ?? [],
      isActive: dto.isActive ?? true,
      lastConnectionAt: null,
      createdAt: now,
      updatedAt: now,
      searchKey: searchKey(`${dto.fullName} ${email} ${dto.phone ?? ''}`),
    };

    const id = newId();
    await this.db
      .collection(COLLECTIONS.users)
      .doc(id)
      .set({ ...toPlain(record), id });

    return this.present({ id, ...record });
  }

  async findAll(query: ListUsersQueryDto) {
    if (isDemoMode()) return this.demoFindAll(query);

    const db = this.db;
    const { page, pageSize } = parsePagination(
      query.page?.toString(),
      query.pageSize?.toString(),
    );

    const [users, agencies] = await Promise.all([
      readAll<UserDoc>(db, COLLECTIONS.users),
      readAll<AgencyLite>(db, COLLECTIONS.agencies),
    ]);
    const agencyMap = new Map(agencies.map((agency) => [agency.id, agency]));

    let items = users;

    if (query.role) items = items.filter((user) => user.role === query.role);
    if (query.agencyId) {
      items = items.filter((user) => user.agencyId === query.agencyId);
    }
    if (query.country) {
      const code = query.country.toUpperCase();
      items = items.filter((user) => user.countries.includes(code));
    }
    if (query.search) {
      const needle = query.search;
      items = items.filter((user) => matchesSearch(user, needle));
    }

    items.sort(
      (a, b) =>
        ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role) ||
        a.fullName.localeCompare(b.fullName),
    );

    const total = items.length;
    const start = (page - 1) * pageSize;

    return paginated(
      items
        .slice(start, start + pageSize)
        .map((user) => this.present(user, agencyMap)),
      total,
      page,
      pageSize,
    );
  }

  async findOne(id: string) {
    if (isDemoMode()) {
      const user = demoUsers().find((u) => u.id === id);
      if (!user) throw new NotFoundException(`Membre ${id} introuvable`);
      return this.demoPresent(user, true);
    }

    const user = await readOne<UserDoc>(this.db, COLLECTIONS.users, id);
    if (!user) throw new NotFoundException(`Membre ${id} introuvable`);

    return this.presentDetail(user);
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

    const existing = await readOne<UserDoc>(this.db, COLLECTIONS.users, id);
    if (!existing) throw new NotFoundException(`Membre ${id} introuvable`);
    await this.assertAgencyExists(dto.agencyId);

    let email: string | undefined;
    if (dto.email) {
      email = dto.email.trim().toLowerCase();
      const all = await readAll<UserDoc>(this.db, COLLECTIONS.users);
      if (all.some((user) => user.email === email && user.id !== id)) {
        throw new ConflictException(`Un compte utilise déjà l'adresse ${email}`);
      }
    }

    const patch: Record<string, unknown> = {
      ...(email ? { email } : {}),
      ...(dto.fullName ? { fullName: dto.fullName } : {}),
      ...(dto.phone !== undefined ? { phone: dto.phone ?? null } : {}),
      ...(dto.role ? { role: dto.role } : {}),
      ...(dto.agencyId !== undefined ? { agencyId: dto.agencyId ?? null } : {}),
      ...(dto.countries
        ? { countries: dto.countries.map((code) => code.toUpperCase()) }
        : {}),
      ...(dto.permissions ? { permissions: dto.permissions } : {}),
      ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      updatedAt: new Date(),
    };

    patch.searchKey = searchKey(
      `${dto.fullName ?? existing.fullName} ${email ?? existing.email} ${
        dto.phone !== undefined ? (dto.phone ?? '') : (existing.phone ?? '')
      }`,
    );

    await patchOne(this.db, COLLECTIONS.users, id, patch);
    return this.findOne(id);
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

    const existing = await readOne<UserDoc>(this.db, COLLECTIONS.users, id);
    if (!existing) throw new NotFoundException(`Membre ${id} introuvable`);

    await patchOne(this.db, COLLECTIONS.users, id, {
      isActive: false,
      countries: [],
      updatedAt: new Date(),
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

    const users = await readAll<UserDoc>(this.db, COLLECTIONS.users);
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
  // Sérialisation
  // ---------------------------------------------------------------------------

  private present(
    user: UserDoc & { id: string },
    agencyMap?: Map<string, AgencyLite>,
  ) {
    const agency = user.agencyId ? agencyMap?.get(user.agencyId) : undefined;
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
    };
  }

  private async presentDetail(user: UserDoc & { id: string }) {
    const db = this.db;
    const [agencies, shipments] = await Promise.all([
      readAll<AgencyLite>(db, COLLECTIONS.agencies),
      readAll<{ courierId: string | null; status: string }>(db, COLLECTIONS.shipments),
    ]);

    const view = this.present(user, new Map(agencies.map((a) => [a.id, a])));

    return {
      ...view,
      stats: {
        assigned: shipments.filter((s) => s.courierId === user.id).length,
        delivered: shipments.filter(
          (s) => s.courierId === user.id && s.status === 'DELIVERED',
        ).length,
      },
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
              assigned: demoDb().shipments.filter((s) => s.courierId === user.id)
                .length,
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

    items.sort(
      (a, b) =>
        ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role) ||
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

  private async assertAgencyExists(agencyId?: string) {
    if (!agencyId) return;
    const agency = await readOne<AgencyLite>(
      this.db,
      COLLECTIONS.agencies,
      agencyId,
    );
    if (!agency) throw new NotFoundException(`Agence ${agencyId} introuvable`);
  }
}
