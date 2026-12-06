import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { FirestoreService } from '../firebase/firestore.service.js';
import { COLLECTIONS, searchKey, toPlain } from '../firebase/firestore.helpers.js';
import {
  newId,
  patchOne,
  readAll,
  readOne,
} from '../firebase/firestore.utils.js';
import { paginated, parsePagination } from '../common/utils.js';
import { isDemoMode } from '../common/demo-data.js';
import { demoDb, newId as demoNewId, type DemoAgency } from '../common/demo-store.js';
import { CreateAgencyDto, ListAgenciesQueryDto, UpdateAgencyDto } from './agency.dto.js';

type AgencyDoc = {
  code: string;
  name: string;
  country: string;
  city: string;
  address: string | null;
  phone: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  searchKey: string;
};

type ShipmentLite = {
  originAgencyId: string | null;
  destinationAgencyId: string | null;
};

@Injectable()
export class AgenciesService {
  private readonly logger = new Logger('AgenciesService');

  constructor(private readonly firestore: FirestoreService) {}

  /**
   * Lecture des agences avec diagnostic explicite.
   *
   * L'écran « Équipe » charge aussi cette liste (menu de rattachement) : sans ce
   * garde, une erreur Firestore y produisait un 500 sans explication.
   */
  private async readAgenciesSafely<T>(): Promise<(T & { id: string })[]> {
    try {
      return await readAll<T>(this.firestore.client, COLLECTIONS.agencies);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      this.logger.error(`Lecture des agences impossible : ${detail}`);
      throw new ServiceUnavailableException(
        `Lecture des agences impossible : ${detail}`,
      );
    }
  }

  private get db() {
    return this.firestore.client;
  }

  async create(dto: CreateAgencyDto) {
    if (isDemoMode()) {
      const db = demoDb();
      if (db.agencies.some((a) => a.code.toUpperCase() === dto.code.toUpperCase())) {
        throw new ConflictException(`Le code agence « ${dto.code} » est déjà utilisé`);
      }
      const now = new Date();
      const agency: DemoAgency = {
        id: demoNewId(),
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

    const code = dto.code.toUpperCase();
    const existing = await readAll<AgencyDoc>(this.db, COLLECTIONS.agencies);
    if (existing.some((agency) => agency.code === code)) {
      throw new ConflictException(`Le code agence « ${dto.code} » est déjà utilisé`);
    }

    const now = new Date();
    const record: AgencyDoc = {
      code,
      name: dto.name,
      country: (dto.country ?? 'CG').toUpperCase(),
      city: dto.city,
      address: dto.address ?? null,
      phone: dto.phone ?? null,
      isActive: true,
      createdAt: now,
      updatedAt: now,
      searchKey: searchKey(`${dto.code} ${dto.name} ${dto.city}`),
    };

    const id = newId();
    await this.db
      .collection(COLLECTIONS.agencies)
      .doc(id)
      .set({ ...toPlain(record), id });

    return { id, ...record };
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

    const db = this.db;
    const { page, pageSize } = parsePagination(
      query.page?.toString(),
      query.pageSize?.toString(),
    );

    const [agencies, shipments] = await Promise.all([
      this.readAgenciesSafely<AgencyDoc>(),
      readAll<ShipmentLite>(db, COLLECTIONS.shipments).catch(() => []),
    ]);

    let items = agencies;

    if (query.city) {
      const city = query.city.toLowerCase();
      items = items.filter((agency) => agency.city.toLowerCase() === city);
    }
    if (query.country) {
      const code = query.country.toUpperCase();
      items = items.filter((agency) => agency.country.toUpperCase() === code);
    }

    items.sort((a, b) => a.name.localeCompare(b.name));

    const total = items.length;
    const start = (page - 1) * pageSize;

    return paginated(
      items.slice(start, start + pageSize).map((agency) => ({
        ...agency,
        counts: {
          shipments: shipments.filter(
            (s) =>
              s.originAgencyId === agency.id || s.destinationAgencyId === agency.id,
          ).length,
        },
      })),
      total,
      page,
      pageSize,
    );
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

    const db = this.db;
    const agency = await readOne<AgencyDoc>(db, COLLECTIONS.agencies, id);
    if (!agency) throw new NotFoundException(`Agence ${id} introuvable`);

    const [users, shipments] = await Promise.all([
      readAll<{ agencyId: string | null; fullName: string; role: string }>(
        db,
        COLLECTIONS.users,
      ),
      readAll<ShipmentLite>(db, COLLECTIONS.shipments),
    ]);

    return {
      ...agency,
      users: users
        .filter((user) => user.agencyId === id)
        .map((user) => ({ fullName: user.fullName, role: user.role })),
      _count: {
        originShipments: shipments.filter((s) => s.originAgencyId === id).length,
        targetShipments: shipments.filter((s) => s.destinationAgencyId === id).length,
      },
    };
  }

  async update(id: string, dto: UpdateAgencyDto) {
    if (isDemoMode()) {
      const db = demoDb();
      const agency = db.agencies.find((a) => a.id === id);
      if (!agency) throw new NotFoundException(`Agence ${id} introuvable`);
      Object.assign(agency, dto, { updatedAt: new Date() });
      return agency;
    }

    const existing = await readOne<AgencyDoc>(this.db, COLLECTIONS.agencies, id);
    if (!existing) throw new NotFoundException(`Agence ${id} introuvable`);

    if (dto.code) {
      const code = dto.code.toUpperCase();
      const all = await readAll<AgencyDoc>(this.db, COLLECTIONS.agencies);
      if (all.some((agency) => agency.code === code && agency.id !== id)) {
        throw new ConflictException(`Le code agence « ${dto.code} » est déjà utilisé`);
      }
    }

    const patch: Record<string, unknown> = {
      ...dto,
      ...(dto.country ? { country: dto.country.toUpperCase() } : {}),
      updatedAt: new Date(),
    };
    patch.searchKey = searchKey(
      `${dto.code ?? existing.code} ${dto.name ?? existing.name} ${
        dto.city ?? existing.city
      }`,
    );

    await patchOne(this.db, COLLECTIONS.agencies, id, patch);
    return this.findOne(id);
  }

  async remove(id: string) {
    if (isDemoMode()) {
      const agency = demoDb().agencies.find((a) => a.id === id);
      if (!agency) throw new NotFoundException(`Agence ${id} introuvable`);
      agency.isActive = false;
      agency.updatedAt = new Date();
      return;
    }

    const existing = await readOne<AgencyDoc>(this.db, COLLECTIONS.agencies, id);
    if (!existing) throw new NotFoundException(`Agence ${id} introuvable`);

    await patchOne(this.db, COLLECTIONS.agencies, id, {
      isActive: false,
      updatedAt: new Date(),
    });
  }
}
