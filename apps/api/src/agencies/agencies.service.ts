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
  deleteOne,
  newId,
  patchOne,
  readAll,
  readOne,
} from '../firebase/firestore.utils.js';
import { paginated, parsePagination } from '../common/utils.js';
import { UsersService } from '../users/users.service.js';
import { isDemoMode } from '../common/demo-data.js';
import { demoDb, newId as demoNewId, type DemoAgency } from '../common/demo-store.js';
import { demoUsers } from '../common/demo-users.js';
import { Role } from '../common/enums.js';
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

/**
 * Périmètre d'accès aux agences/sites.
 *
 * - direction : tout le réseau ;
 * - **agent : son service** — son agence et les sites de son pays, de quoi
 *   choisir le bureau de départ d'un colis qu'il enregistre sans découvrir les
 *   autres dépôts du réseau ;
 * - `MANAGER` rattaché : sa seule agence ;
 * - `COUNTRY_ADMIN` / responsables : les sites de leur pays.
 *
 * `agencyType` (lu sur la fiche) élargit un site de tête à tout son pays.
 */
export type AgencyActor = {
  role: string | null;
  agencyId?: string | null;
  countries?: string[];
  adminCountry?: string | null;
  /** `SiteType` de l'agence de rattachement (siège, bureau international…). */
  agencyType?: string | null;
};

type AgencyScopeFields = { id: string; country: string };

const AGENCY_SCOPE_OPEN = new Set(['ADMIN', 'SUPER_ADMIN']);

/** Rôles de guichet : ils ont besoin de leur pays pour choisir un bureau. */
const AGENCY_SCOPE_BY_COUNTRY = new Set([
  'AGENT',
  'TRACKING_AGENT',
  'CUSTOMER_SERVICE',
  'COURIER',
  'DRIVER',
  'STOCK_KEEPER',
]);

export function inAgencyScope(
  agency: AgencyScopeFields & { id: string },
  actor?: AgencyActor | null,
  options: { country?: string | null } = {},
): boolean {
  if (!actor || !actor.role) return true;
  if (AGENCY_SCOPE_OPEN.has(actor.role)) return true;

  if (AGENCY_SCOPE_BY_COUNTRY.has(actor.role)) {
    // Son agence, et les sites de son pays : le sélecteur d'agence de départ
    // d'un colis enregistré en Chine ne liste donc pas les dépôts du Congo.
    if (actor.agencyId && agency.id === actor.agencyId) return true;
    const country = (options.country ?? actor.adminCountry ?? '').toUpperCase();
    if (!country) return false;
    return agency.country?.toUpperCase() === country;
  }

  // Un responsable rattaché à une agence ne voit que la sienne.
  if (actor.agencyId) return agency.id === actor.agencyId;

  if (actor.adminCountry) {
    return agency.country?.toUpperCase() === actor.adminCountry.toUpperCase();
  }

  const countries = (actor.countries ?? []).map((code) => code.toUpperCase());
  if (countries.length > 0) {
    return countries.includes(agency.country?.toUpperCase() ?? '');
  }

  // Sans rattachement ni pays, on n'ouvre rien : mieux vaut une liste vide
  // qu'une fuite de coordonnées d'agences.
  return false;
}

/**
 * Pays de l'agence de rattachement de l'appelant.
 *
 * Sert de borne au sélecteur d'agence : un agent voit son dépôt et les autres
 * sites du même pays, rien de plus.
 */
function ownCountryOf(
  agencies: { id: string; country: string }[],
  actor?: AgencyActor | null,
): string | null {
  if (!actor) return null;
  if (actor.agencyId) {
    const own = agencies.find((agency) => agency.id === actor.agencyId);
    if (own?.country) return own.country.toUpperCase();
  }
  try {
    const first = actor.countries?.[0];
    return first ? first.toUpperCase() : null;
  } catch {
    return null;
  }
}

@Injectable()
export class AgenciesService {
  private readonly logger = new Logger('AgenciesService');

  constructor(
    private readonly firestore: FirestoreService,
    private readonly users: UsersService,
  ) {}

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
      const admin = await this.createAgencyAdmin(agency.id, agency, dto);
      return { ...agency, ...(admin ? { admin } : {}) };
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

    const admin = await this.createAgencyAdmin(id, record, dto);

    return { id, ...record, ...(admin ? { admin } : {}) };
  }

  /**
   * Crée le responsable de l'agence et le rattache au dépôt.
   *
   * Un échec ici ne doit pas annuler l'agence (elle existe déjà dans
   * Firestore) : on renvoie l'erreur dans la réponse pour que l'écran puisse
   * l'afficher, et l'administrateur peut réessayer depuis Équipe.
   */
  private async createAgencyAdmin(
    agencyId: string,
    agency: Pick<AgencyDoc, 'code' | 'name' | 'country'>,
    dto: CreateAgencyDto,
  ) {
    if (!dto.admin) return undefined;

    const admin = dto.admin;
    try {
      const created = await this.users.create({
        email: admin.email,
        fullName: admin.fullName,
        phone: admin.phone,
        password: admin.password,
        role: Role.MANAGER,
        agencyId,
        countries: [agency.country],
        // Le responsable gère son dépôt : agences, équipe, colis et clients.
        permissions: ['agencies.manage', 'users.manage'],
      });

      // `create()` ajoute le mot de passe initial hors du type de la fiche.
      const extra = created as { initialPassword?: string; accountCreated?: boolean };
      return {
        id: created.id,
        email: created.email,
        fullName: created.fullName,
        ...(extra.initialPassword ? { initialPassword: extra.initialPassword } : {}),
        accountCreated: Boolean(extra.accountCreated),
      };
    } catch (error) {
      this.logger.warn(
        `Responsable non créé pour l'agence ${agency.code} : ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return {
        error:
          error instanceof Error
            ? error.message
            : `Le responsable de ${agency.name} n'a pas pu être créé.`,
      };
    }
  }

  /**
   * Liste des agences (sites).
   *
   * Un responsable rattaché à une agence ne voit que la sienne : sans cette
   * borne, il pourrait lire les adresses et numéros de tous les dépôts du
   * continent. Les autres rôles de pilotage voient leur pays s'il est
   * renseigné ; la direction et les agents voient tout (un agent doit pouvoir
   * choisir l'agence de départ d'un colis).
   */
  async findAll(query: ListAgenciesQueryDto, actor?: AgencyActor | null) {
    if (isDemoMode()) {
      const { page, pageSize } = parsePagination(
        query.page?.toString(),
        query.pageSize?.toString(),
      );
      const db = demoDb();
      const ownCountry = ownCountryOf(db.agencies, actor);
      const items = db.agencies
        .filter((a) => inAgencyScope(a, actor, { country: ownCountry }))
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

    const ownCountry = ownCountryOf(agencies, actor);
    let items = agencies.filter((agency) =>
      inAgencyScope(agency, actor, { country: ownCountry }),
    );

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
        // Seuls les membres actifs : une personne retirée de l'équipe ne doit
        // pas figurer dans l'effectif de l'agence.
        users: db.users.filter((u) => u.agencyId === id && u.isActive),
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
      readAll<{
        agencyId: string | null;
        fullName: string;
        role: string;
        isActive?: boolean;
      }>(db, COLLECTIONS.users),
      readAll<ShipmentLite>(db, COLLECTIONS.shipments),
    ]);

    return {
      ...agency,
      users: users
        .filter((user) => user.agencyId === id && user.isActive !== false)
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

  /**
   * Supprime définitivement une agence.
   *
   * Une agence qui n'a **jamais** traité de colis disparaît de la base : c'est
   * ce que l'administrateur attend d'une suppression (une erreur de saisie ne
   * doit pas laisser une coquille dans le réseau).
   *
   * Une agence qui a un historique n'est pas effacée : ses colis, ses reçus et
   * ses e-mails la citent par son code. L'API refuse alors la suppression et
   * explique quoi faire — la fermer (`PATCH isActive: false`), ce qui la retire
   * du réseau actif sans rendre l'historique illisible.
   */
  async remove(id: string) {
    if (isDemoMode()) {
      const db = demoDb();
      const index = db.agencies.findIndex((a) => a.id === id);
      if (index === -1) throw new NotFoundException(`Agence ${id} introuvable`);

      const linked = db.shipments.filter(
        (s) => s.originAgencyId === id || s.destinationAgencyId === id,
      ).length;
      if (linked > 0) {
        throw new ConflictException(
          `Cette agence a traité ${linked} colis : elle ne peut pas être effacée. ` +
            "Fermez-la pour la retirer du réseau actif ; son historique reste lisible.",
        );
      }

      db.agencies.splice(index, 1);
      const members = demoUsers();
      for (const member of members) {
        if (member.agencyId === id) member.agencyId = null;
      }
      return;
    }

    const existing = await readOne<AgencyDoc>(this.db, COLLECTIONS.agencies, id);
    if (!existing) throw new NotFoundException(`Agence ${id} introuvable`);

    const shipments = await readAll<ShipmentLite>(
      this.db,
      COLLECTIONS.shipments,
    ).catch(() => []);
    const linked = shipments.filter(
      (s) => s.originAgencyId === id || s.destinationAgencyId === id,
    ).length;

    if (linked > 0) {
      throw new ConflictException(
        `Cette agence a traité ${linked} colis : elle ne peut pas être effacée. ` +
          "Fermez-la pour la retirer du réseau actif ; son historique reste lisible.",
      );
    }

    // Les membres rattachés ne doivent pas pointer vers une agence disparue :
    // ils perdent leur affectation, pas leur compte.
    const users = await readAll<{ agencyId: string | null }>(
      this.db,
      COLLECTIONS.users,
    ).catch(() => []);
    await Promise.all(
      users
        .filter((user) => user.agencyId === id)
        .map((user) =>
          patchOne(this.db, COLLECTIONS.users, user.id, {
            agencyId: null,
            updatedAt: new Date(),
          }),
        ),
    );

    await deleteOne(this.db, COLLECTIONS.agencies, id);
  }
}
