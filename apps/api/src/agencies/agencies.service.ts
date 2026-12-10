import {
  BadRequestException,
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
import { NominateManagerDto } from './agency-manager.dto.js';

type AgencyDoc = {
  code: string;
  name: string;
  country: string;
  city: string;
  address: string | null;
  phone: string | null;
  isActive: boolean;
  /**
   * Fiche du responsable du dépôt, si elle est connue.
   *
   * Une agence sans responsable restait une coquille et rien ne permettait
   * d'en nommer un après coup. On conserve donc l'identifiant ici, en plus du
   * `agencyId` porté par la fiche équipe : les deux se répondent.
   */
  managerId?: string | null;
  createdAt: Date;
  updatedAt: Date;
  searchKey: string;
};

type ShipmentLite = {
  originAgencyId: string | null;
  destinationAgencyId: string | null;
};

/**
 * Champs d'un colis qui citent une agence.
 *
 * `originAgencyName` / `destinationAgencyName` sont les **copies de nom** :
 * écrites au moment où une agence disparaît, elles permettent au suivi, au reçu
 * et à la liste des expéditions de continuer à nommer le bureau sans sa fiche.
 * (Lues par `shipments.service.ts`, présentées sous `originAgency.name`.)
 */
type ShipmentAgencyRefs = {
  originAgencyId: string | null;
  destinationAgencyId: string | null;
  originAgencyName?: string | null;
  destinationAgencyName?: string | null;
  originCity: string | null;
  destinationCity: string | null;
  officeIds?: string[] | null;
  itinerary?: string[] | null;
  events?: { agencyId?: string | null }[] | null;
};

/**
 * Journal des actions sensibles, en mémoire (mode démonstration).
 *
 * La collection `audit` n'existe pas dans le magasin de démonstration ; sans
 * ce tableau, une suppression d'agence ne laisserait aucune trace alors que le
 * mode démonstration sert précisément à montrer le comportement réel.
 */
const demoAuditEntries: Record<string, unknown>[] = [];
export const demoAudit = () => demoAuditEntries;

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
        id: string;
        agencyId: string | null;
        fullName: string;
        email?: string | null;
        phone?: string | null;
        role: string;
        isActive?: boolean;
      }>(db, COLLECTIONS.users),
      readAll<ShipmentLite>(db, COLLECTIONS.shipments),
    ]);

    const staff = users.filter((user) => user.agencyId === id && user.isActive !== false);
    // Le responsable est la fiche désignée ; à défaut, le premier rôle de
    // gestion rattaché au dépôt (comportement historique, conservé pour les
    // agences créées avant cette évolution).
    const manager =
      staff.find((user) => user.id === agency.managerId) ??
      staff.find((user) => user.role === Role.MANAGER) ??
      null;

    return {
      ...agency,
      manager: manager
        ? {
            id: manager.id,
            fullName: manager.fullName,
            email: manager.email ?? null,
            phone: manager.phone ?? null,
          }
        : null,
      users: staff.map((user) => ({ fullName: user.fullName, role: user.role })),
      _count: {
        originShipments: shipments.filter((s) => s.originAgencyId === id).length,
        targetShipments: shipments.filter((s) => s.destinationAgencyId === id).length,
      },
    };
  }

  /**
   * Nomme un responsable — ou retire cette fonction — sur une agence existante.
   *
   * Trois cas, une seule route :
   *
   *  1. `userId` : un agent **déjà enregistré** est rattaché au dépôt et reçoit
   *     les droits de gestion. On ne crée pas un second compte pour quelqu'un
   *     qui travaille déjà dans l'entreprise : c'est la source des doublons et
   *     des accès perdus.
   *  2. `fullName` + `email` : une nouvelle fiche est créée, avec un mot de
   *     passe initial s'il n'est pas fourni — il n'est renvoyé qu'une fois.
   *  3. `revoke` : la personne garde son compte, elle perd seulement la
   *     fonction sur ce dépôt (retour au rôle AGENT et sortie de l'agence).
   *
   * Le mot de passe initial n'est jamais relisible ensuite : l'appelant doit
   * le transmettre à la personne, ou laisser l'intéressée le réinitialiser.
   */
  async nominateManager(id: string, dto: NominateManagerDto) {
    const agency = await this.findOne(id);
    const target = dto.userId?.trim();

    if (dto.revoke) {
      if (target) {
        await this.users.update(target, {
          agencyId: null,
          role: Role.AGENT,
          permissions: [],
        });
      }
      await patchOne(this.db, COLLECTIONS.agencies, id, {
        managerId: null,
        updatedAt: new Date(),
      });
      return {
        agency: await this.findOne(id),
        message: `Aucun responsable n’est plus désigné pour ${agency.name ?? 'cette agence'}.`,
      };
    }

    if (target) {
      if (target === (agency as { manager?: { id: string } | null }).manager?.id) {
        return { agency, message: 'Cette personne est déjà responsable du dépôt.' };
      }
      // Rattachement : la fiche existante devient responsable du dépôt.
      await this.users.update(target, {
        agencyId: id,
        role: Role.MANAGER,
        // Le responsable gère son dépôt : agences, équipe, colis et clients —
        // exactement ce que reçoit un responsable créé avec l'agence.
        permissions: ['agencies.manage', 'users.manage'],
      });
      await patchOne(this.db, COLLECTIONS.agencies, id, {
        managerId: target,
        updatedAt: new Date(),
      });
      return {
        agency: await this.findOne(id),
        message: `Responsable nommé pour ${agency.name ?? 'cette agence'}.`,
      };
    }

    const email = dto.email?.trim().toLowerCase();
    if (!dto.fullName?.trim() || !email) {
      throw new BadRequestException(
        'Choisissez un membre déjà enregistré, ou indiquez le nom et l’adresse e-mail de la nouvelle personne.',
      );
    }

    const created = await this.users.create({
      email,
      fullName: dto.fullName.trim(),
      phone: dto.phone,
      password: dto.password,
      role: Role.MANAGER,
      agencyId: id,
      countries: [agency.country],
      permissions: ['agencies.manage', 'users.manage'],
    });

    await patchOne(this.db, COLLECTIONS.agencies, id, {
      managerId: created.id,
      updatedAt: new Date(),
    });

    const extra = created as { initialPassword?: string; accountCreated?: boolean };
    return {
      agency: await this.findOne(id),
      message: `Responsable créé pour ${agency.name ?? 'cette agence'}.`,
      manager: {
        id: created.id,
        email: created.email,
        fullName: created.fullName,
        ...(extra.initialPassword ? { initialPassword: extra.initialPassword } : {}),
        accountCreated: Boolean(extra.accountCreated),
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
   * Supprime une agence : **elle disparaît, son historique reste**.
   *
   * Trois gestes, dans cet ordre, pour que rien ne devienne anonyme :
   *
   * 1. les colis qui la citent reçoivent une **copie du nom** (`originAgencyName`
   *    / `destinationAgencyName`, ou `originCity` quand le nom manque). Le suivi
   *    et le reçu continuent d'afficher « Agence de Goma », même quand la fiche
   *    n'existe plus ;
   * 2. les autres références par identifiant sont nettoyées (membres détachés,
   *    étapes d'itinéraire, bureaux autorisés) : plus aucun écran ne pointe vers
   *    une fiche morte ;
   * 3. la suppression est **tracée** dans `audit` — qui, quand, quel code, quel
   *    nom et combien de colis portaient ce nom — puis la fiche est effacée.
   *
   * Le nom du champ de copie est lu à deux endroits (`shipments.service.ts`
   * pour l'affichage, ici pour l'écriture) : c'est le prix d'un historique
   * lisible sans fiche d'agence, et il est verrouillé par un test.
   */
  async remove(id: string, actor?: AgencyActor & { memberId?: string | null }) {
    if (isDemoMode()) {
      await this.removeDemo(id, actor);
      return;
    }

    const existing = await readOne<AgencyDoc>(this.db, COLLECTIONS.agencies, id);
    if (!existing) throw new NotFoundException(`Agence ${id} introuvable`);

    const shipments = await readAll<ShipmentAgencyRefs>(
      this.db,
      COLLECTIONS.shipments,
    ).catch(() => []);

    const linked = shipments.filter(
      (s) => s.originAgencyId === id || s.destinationAgencyId === id,
    );

    // 1. Copie du nom sur chaque colis concerné : c'est elle qui garde
    //    l'historique lisible après la disparition de la fiche.
    const snapshot = cleanName(existing.name) ?? existing.code;
    await Promise.all(
      linked.map((shipment) => {
        const patch: Record<string, unknown> = { updatedAt: new Date() };
        if (shipment.originAgencyId === id) {
          patch.originAgencyName = shippedName(
            shipment,
            'origin',
            snapshot,
            existing.city,
          );
        }
        if (shipment.destinationAgencyId === id) {
          patch.destinationAgencyName = shippedName(
            shipment,
            'destination',
            snapshot,
            existing.city,
          );
        }
        return patchOne(this.db, COLLECTIONS.shipments, shipment.id, patch);
      }),
    );

    // 2. Références résiduelles.
    await this.detachReferences(id, shipments);

    // 3. Trace, avant l'effacement : après, il ne reste plus rien à décrire.
    await this.traceRemoval(existing, linked.length, actor);

    await deleteOne(this.db, COLLECTIONS.agencies, id);
  }

  /**
   * Efface l'agence du magasin de démonstration, avec les mêmes conséquences :
   * copies de nom sur les colis, références nettoyées, trace conservée.
   */
  private async removeDemo(
    id: string,
    actor?: AgencyActor & { memberId?: string | null },
  ) {
    const db = demoDb();
    const index = db.agencies.findIndex((a) => a.id === id);
    if (index === -1) throw new NotFoundException(`Agence ${id} introuvable`);

    const agency = db.agencies[index];
    const snapshot = cleanName(agency.name) ?? agency.code;
    const linked = db.shipments.filter(
      (s) => s.originAgencyId === id || s.destinationAgencyId === id,
    );

    for (const shipment of linked) {
      if (shipment.originAgencyId === id) {
        (shipment as Record<string, unknown>).originAgencyName = shippedName(
          shipment as unknown as ShipmentAgencyRefs,
          'origin',
          snapshot,
          agency.city,
        );
      }
      if (shipment.destinationAgencyId === id) {
        (shipment as Record<string, unknown>).destinationAgencyName =
          shippedName(
            shipment as unknown as ShipmentAgencyRefs,
            'destination',
            snapshot,
            agency.city,
          );
      }
      shipment.updatedAt = new Date();
    }

    db.agencies.splice(index, 1);

    for (const member of demoUsers()) {
      if (member.agencyId === id) member.agencyId = null;
    }
    for (const zone of db.zones) {
      if (zone.agencyId === id) zone.agencyId = null;
    }
    for (const shipment of db.shipments) {
      shipment.officeIds = (shipment.officeIds ?? []).filter(
        (officeId) => officeId !== id,
      );
      shipment.itinerary = (shipment.itinerary ?? []).filter(
        (stop) => stop !== id,
      );
      shipment.events = (shipment.events ?? []).map((event) =>
        event.agencyId === id ? { ...event, agencyId: null } : event,
      );
    }

    await this.traceRemoval(agency, linked.length, actor);
  }

  /**
   * Nettoie les références par identifiant à une agence qui disparaît.
   *
   * Sans cela, une étape d'itinéraire ou un bureau autorisé pointerait vers un
   * document inexistant : l'écran afficherait « — » là où il attend un nom.
   */
  private async detachReferences(
    id: string,
    shipments: (ShipmentAgencyRefs & { id: string })[],
  ) {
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

    const zones = await readAll<{ agencyId: string | null }>(
      this.db,
      COLLECTIONS.zones,
    ).catch(() => []);
    await Promise.all(
      zones
        .filter((zone) => zone.agencyId === id)
        .map((zone) =>
          patchOne(this.db, COLLECTIONS.zones, zone.id, { agencyId: null }),
        ),
    );

    // Colis concernés : bureaux autorisés et itinéraire. Les étapes de suivi
    // gardent leur texte, elles perdent seulement le lien vers la fiche.
    await Promise.all(
      shipments
        .filter(
          (shipment) =>
            (shipment.officeIds ?? []).includes(id) ||
            (shipment.itinerary ?? []).includes(id),
        )
        .map((shipment) =>
          patchOne(this.db, COLLECTIONS.shipments, shipment.id, {
            officeIds: (shipment.officeIds ?? []).filter((o) => o !== id),
            itinerary: (shipment.itinerary ?? []).filter((stop) => stop !== id),
          }),
        ),
    );
  }

  /**
   * Trace la suppression dans `audit`.
   *
   * L'entrée porte le code, le nom et le nombre de colis : c'est la seule
   * chose qui reste à consulter sur une agence effacée, et elle répond à
   * « qui a supprimé quoi, et qu'est-ce qui s'est passé ensuite ? ».
   */
  private async traceRemoval(
    agency: { code: string; name: string; city: string; country: string },
    shipments: number,
    actor?: AgencyActor & { memberId?: string | null },
  ) {
    const entry = {
      id: newId(),
      action: 'agency.delete',
      target: `${agency.code} ${agency.name}`.trim(),
      fields: ['code', 'name', 'city', 'country', 'shipments'],
      detail:
        `${shipments} colis conservent le nom « ${agency.name} » ` +
        `(${agency.city}, ${agency.country}).`,
      actorId: actor?.memberId ?? null,
      // Le nom est ce qui rend la trace lisible six mois plus tard : sans lui,
      // l'écran n'affiche qu'un tiret et la question « qui a supprimé ? »
      // reste sans réponse.
      actorName: (actor as { fullName?: string | null } | undefined)?.fullName ?? null,
      actorRole: actor?.role ?? null,
      createdAt: new Date(),
    };

    try {
      if (!this.firestore.ready) {
        demoAudit().unshift(entry);
        return;
      }
      await this.db.collection(COLLECTIONS.audit).doc(entry.id).set(entry);
    } catch (error) {
      // Une trace manquante ne doit pas annuler la suppression demandée.
      this.logger.warn(
        `Suppression de l'agence ${agency.code} non tracée : ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }
}

/**
 * Nom à graver dans les colis quand une agence disparaît.
 *
 * On ne garde pas une chaîne vide : un colis « sans agence d'origine » serait
 * plus difficile à expliquer qu'un colis « Agence de Goma », nom que le client
 * a vu sur son reçu.
 */
function cleanName(name: string | null | undefined): string | null {
  const trimmed = (name ?? '').trim();
  return trimmed === '' ? null : trimmed;
}

function shippedName(
  shipment: ShipmentAgencyRefs,
  side: 'origin' | 'destination',
  snapshot: string,
  city: string,
): string {
  const already =
    side === 'origin' ? shipment.originAgencyName : shipment.destinationAgencyName;
  // Une copie déjà écrite fait foi (une seconde suppression ne la réécrit pas).
  if (cleanName(already)) return already as string;
  // Ensuite le nom de l'agence, plus parlant qu'une ville seule : « Agence de
  // Goma » plutôt que « Goma ». La ville ne sert que de dernier recours.
  if (cleanName(snapshot)) return snapshot;
  const stored = side === 'origin' ? shipment.originCity : shipment.destinationCity;
  return cleanName(stored) ?? city;
}
