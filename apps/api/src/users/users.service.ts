import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Role } from '../common/enums.js';
import { FirestoreService } from '../firebase/firestore.service.js';
import { COLLECTIONS, searchKey, toPlain } from '../firebase/firestore.helpers.js';
import {
  deleteOne,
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
import { FirebaseAccountsService } from '../firebase/firebase-accounts.service.js';
import { MailerService } from '../notifications/mailer.service.js';
import { teamCredentialsEmail } from '../notifications/notification-templates.js';
import { CreateUserDto, ListUsersQueryDto, UpdateUserDto } from './user.dto.js';

type AgencyLite = {
  id: string;
  code: string;
  name: string;
  city: string;
  country: string;
};

/**
 * Fiche équipe telle qu'elle est **lue** dans Firestore.
 *
 * Tous les champs sont facultatifs : selon le chemin qui l'a écrite (amorçage,
 * garde d'authentification, formulaire d'équipe, import manuel), un document
 * peut n'en porter qu'une partie. Le type reflète cette réalité plutôt que de
 * mentir au compilateur, et `normalizeMember()` rétablit la forme complète.
 */
type UserRecord = {
  email?: string | null;
  fullName?: string | null;
  phone?: string | null;
  role?: string | null;
  agencyId?: string | null;
  countries?: string[] | null;
  permissions?: string[] | null;
  isActive?: boolean | null;
  uid?: string | null;
  lastConnectionAt?: Date | null;
  createdAt?: Date | null;
  updatedAt?: Date | null;
  searchKey?: string | null;
  avatarUrl?: string | null;
};

/** Fiche normalisée : tous les champs sont présents et du bon type. */
type UserDoc = {
  email: string;
  fullName: string;
  phone: string | null;
  role: Role;
  agencyId: string | null;
  countries: string[];
  permissions: string[];
  isActive: boolean;
  uid?: string | null;
  lastConnectionAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  searchKey: string;
};

/**
 * Ordre d'affichage de l'équipe : direction d'abord, puis les métiers
 * d'exploitation, puis les externes (partenaires, clients).
 */
const ROLE_ORDER: Role[] = [
  Role.SUPER_ADMIN,
  Role.ADMIN,
  Role.COUNTRY_ADMIN,
  Role.MANAGER,
  Role.LOGISTICS_MANAGER,
  Role.IMPORT_EXPORT_MANAGER,
  Role.WAREHOUSE_MANAGER,
  Role.DELIVERY_MANAGER,
  Role.FINANCE_MANAGER,
  Role.SALES_MANAGER,
  Role.AGENT,
  Role.TRACKING_AGENT,
  Role.CUSTOMER_SERVICE,
  Role.STOCK_KEEPER,
  Role.DRIVER,
  Role.COURIER,
  Role.PARTNER,
  Role.CUSTOMER_COMPANY,
  Role.CUSTOMER_INDIVIDUAL,
];

/** Rang de tri : un rôle inconnu passe après tous les autres (jamais avant). */
function roleRank(role: string): number {
  const index = ROLE_ORDER.indexOf(role as Role);
  return index === -1 ? ROLE_ORDER.length : index;
}

/** Liste de chaînes, quel que soit ce que contient le document. */
function listOfStrings(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}

@Injectable()
export class UsersService {
  private readonly logger = new Logger('UsersService');

  constructor(
    private readonly firestore: FirestoreService,
    private readonly accounts: FirebaseAccountsService,
    // `@Optional` : les tests unitaires construisent le service sans transport.
    @Optional() private readonly mailer?: MailerService,
  ) {}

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
    await this.assertAgencyExists(dto.agencyId ?? undefined);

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

    // Un membre ajouté sans compte Firebase ne pouvait pas se connecter : le
    // formulaire d'équipe créait la fiche, jamais l'accès. On crée donc le
    // compte avec un mot de passe initial, transmis à l'administrateur.
    let initialPassword: string | undefined;
    let uid: string | null = null;

    if (this.accounts.ready) {
      const password = dto.password?.trim() || generatePassword();
      try {
        const created = await this.accounts.createAccount({
          email,
          password,
          displayName: dto.fullName,
        });
        if (created.created) {
          uid = created.uid;
          initialPassword = password;
        }
      } catch (error) {
        this.logger.warn(
          `Compte Firebase non créé pour ${email} : ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }

    await this.db
      .collection(COLLECTIONS.users)
      .doc(id)
      .set({ ...toPlain(record), id, ...(uid ? { uid } : {}) });

    // Le nouveau membre reçoit ses identifiants par e-mail : sans ce message,
    // il devait attendre que l'administrateur lui relise le mot de passe.
    if (initialPassword && this.mailer) {
      const mail = teamCredentialsEmail({
        fullName: dto.fullName,
        email,
        password: initialPassword,
      });
      void this.mailer.send({ to: email, ...mail });
    }

    return {
      ...this.present({ id, ...record }),
      ...(initialPassword ? { initialPassword } : {}),
      accountCreated: Boolean(initialPassword),
    };
  }

  async findAll(query: ListUsersQueryDto) {
    if (isDemoMode()) return this.demoFindAll(query);

    const { page, pageSize } = parsePagination(
      query.page?.toString(),
      query.pageSize?.toString(),
    );

    const [rawUsers, agencies] = await Promise.all([
      this.readCollectionSafely<UserRecord>(COLLECTIONS.users, 'équipe'),
      this.readCollectionSafely<AgencyLite>(COLLECTIONS.agencies, 'agences'),
    ]);
    const agencyMap = new Map(agencies.map((agency) => [agency.id, agency]));

    let items = this.sanitize(rawUsers);

    if (query.role) items = items.filter((user) => user.role === query.role);
    if (query.agencyId) {
      items = items.filter((user) => user.agencyId === query.agencyId);
    }
    if (query.country) {
      const code = query.country.toUpperCase();
      items = items.filter((user) => user.countries.includes(code));
    }
    // `active=true` : la fiche existe toujours (l'historique y renvoie), mais
    // elle ne doit plus apparaître là où l'on choisit quelqu'un.
    if (query.active === true) items = items.filter((user) => user.isActive);
    if (query.search) {
      const needle = query.search;
      items = items.filter((user) => matchesSearch(user, needle));
    }

    items.sort(
      (a, b) =>
        roleRank(a.role) - roleRank(b.role) ||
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

  /**
   * Lecture de collection « au mieux » : une erreur Firestore (index manquant,
   * droits insuffisants, document illisible) renvoie un diagnostic lisible au
   * lieu d'un 500 anonyme. Le journal porte la trace complète.
   */
  private async readCollectionSafely<T>(
    collection: string,
    label: string,
  ): Promise<(T & { id: string })[]> {
    try {
      return await readAll<T>(this.db, collection);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      this.logger.error(`Lecture de « ${collection} » impossible : ${detail}`);
      throw new ServiceUnavailableException(
        `Lecture de la collection « ${collection} » impossible (${label}) : ${detail}`,
      );
    }
  }

  async findOne(id: string) {
    if (isDemoMode()) {
      const user = demoUsers().find((u) => u.id === id);
      if (!user) throw new NotFoundException(`Membre ${id} introuvable`);
      return this.demoPresent(user, true);
    }

    const raw = await readOne<UserRecord>(this.db, COLLECTIONS.users, id);
    if (!raw) throw new NotFoundException(`Membre ${id} introuvable`);

    // Une fiche isolée n'a pas d'ambiguïté d'e-mail : on ne la vide jamais.
    return this.presentDetail(this.normalize(raw, false, raw.id));
  }

  /**
   * Fiche de l'utilisateur connecté, créée si elle manque.
   *
   * Utilisée par l'écran « Réglages » : plutôt qu'un 404 quand la fiche n'a pas
   * encore été écrite, on la crée pour ce compte (même règles que le garde
   * d'authentification : le premier compte réel devient administrateur).
   */
  async ensureSelf(identity: {
    uid: string;
    email?: string | null;
    name?: string | null;
  }) {
    if (isDemoMode()) {
      const existing = demoUsers().find(
        (user) => user.email === identity.email?.trim().toLowerCase(),
      );
      if (existing) return this.demoPresent(existing, true);
      throw new NotFoundException(`Membre ${identity.email} introuvable`);
    }

    const all = await readAll<UserRecord>(this.db, COLLECTIONS.users);
    const member = all.find((user) => user.uid === identity.uid);

    if (member) {
      return this.presentDetail(this.normalize(member, false, member.id));
    }

    const id = this.firestore.newId();
    const now = new Date();
    // Comme dans le garde d'authentification : l'amorçage ne vaut que tant
    // qu'aucun membre **réel** n'existe. Les fiches de démonstration (sans
    // `uid`) ne comptent pas.
    const isFirstAccount = !all.some(
      (user) => Boolean(user.uid) && !(user.email ?? '').endsWith('@muanabitinda.cd'),
    );

    await this.db
      .collection(COLLECTIONS.users)
      .doc(id)
      .set({
        email: (identity.email ?? '').trim() || null,
        fullName: identity.name?.trim() || identity.email?.split('@')[0] || 'Nouveau membre',
        phone: null,
        role: isFirstAccount ? Role.ADMIN : Role.AGENT,
        agencyId: null,
        countries: [],
        permissions: [],
        isActive: true,
        uid: identity.uid,
        lastConnectionAt: now,
        createdAt: now,
        updatedAt: now,
        searchKey: `${identity.name ?? ''} ${identity.email ?? ''}`.toLowerCase(),
      });

    return this.presentDetail(
      this.normalize(
        {
          email: identity.email,
          fullName: identity.name,
          role: isFirstAccount ? Role.ADMIN : Role.AGENT,
          isActive: true,
          uid: identity.uid,
          createdAt: now,
          updatedAt: now,
        },
        false,
        id,
      ),
    );
  }

  // ---------------------------------------------------------------------------
  // Normalisation des fiches
  // ---------------------------------------------------------------------------

  /**
   * Ramène une liste de documents hétérogènes à des fiches complètes.
   *
   * Le premier document qui porte une adresse e-mail la conserve ; les suivants
   * sont vidés. Sans cela, deux fiches partageraient la même adresse et la
   * garde d'authentification (`where('email', '==', …)`) rattacherait la session
   * au hasard — un risque d'attribution de rôle.
   */
  private sanitize(raw: (UserRecord & { id: string })[]): (UserDoc & { id: string })[] {
    const seen = new Set<string>();

    return raw.map((user) => {
      const email = (user.email ?? '').trim();
      const key = email.toLowerCase();
      const duplicate = key.length > 0 && seen.has(key);
      if (key.length > 0) seen.add(key);

      return this.normalize(user, duplicate, user.id);
    });
  }

  /** Complète les champs absents d'une fiche (jamais d'invention de données). */
  private normalize(
    user: UserRecord,
    blankEmail: boolean,
    id: string,
  ): UserDoc & { id: string } {
    const role = this.knownRole(user.role);
    const email = blankEmail ? '' : (user.email ?? '').trim();
    const fullName = (user.fullName ?? '').trim() || 'Membre sans nom';

    return {
      id,
      email,
      fullName,
      phone: user.phone ?? null,
      role,
      agencyId: user.agencyId ?? null,
      countries: listOfStrings(user.countries).map((code) => code.toUpperCase()),
      permissions: listOfStrings(user.permissions),
      isActive: user.isActive !== false,
      uid: user.uid ?? null,
      lastConnectionAt: user.lastConnectionAt ?? null,
      createdAt: user.createdAt ?? new Date(0),
      updatedAt: user.updatedAt ?? user.createdAt ?? new Date(0),
      searchKey:
        user.searchKey ?? `${fullName} ${email} ${user.phone ?? ''}`.toLowerCase(),
    };
  }

  /** Rôle valide ; une valeur héritée inconnue retombe sur AGENT. */
  private knownRole(value: unknown): Role {
    const roles = Object.values(Role) as string[];
    if (typeof value === 'string' && roles.includes(value)) return value as Role;

    if (value !== undefined && value !== null && value !== '') {
      this.logger.warn(
        `Rôle « ${String(value)} » inconnu dans la collection users : traité comme AGENT.`,
      );
    }
    return Role.AGENT;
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
    await this.assertAgencyExists(dto.agencyId ?? undefined);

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

  /**
   * Supprime définitivement un membre de l'équipe.
   *
   * Un compte qui n'a jamais rien traité est effacé : une fiche créée par
   * erreur ne doit pas rester dans la liste. Un compte qui a des colis à son nom
   * (enregistrés, affectés comme livreur) est refusé : ses expéditions le citent
   * dans leur chronologie, et l'effacer rendrait ces lignes anonymes. Dans ce
   * cas, l'API renvoie un conflit et l'interface propose la suspension, qui
   * coupe l'accès sans casser l'historique.
   */
  async remove(id: string) {
    if (isDemoMode()) {
      const users = demoUsers();
      const user = users.find((u) => u.id === id);
      if (!user) throw new NotFoundException(`Membre ${id} introuvable`);

      const linked = demoDb().shipments.filter(
        (shipment) =>
          shipment.createdById === id || shipment.courierId === id,
      ).length;
      if (linked > 0) {
        throw new ConflictException(
          `${user.fullName} a traité ${linked} colis : son compte ne peut pas être effacé. ` +
            "Suspendez son accès : la connexion est coupée, l'historique des colis reste lisible.",
        );
      }

      users.splice(users.indexOf(user), 1);
      return;
    }

    const existing = await readOne<UserDoc>(this.db, COLLECTIONS.users, id);
    if (!existing) throw new NotFoundException(`Membre ${id} introuvable`);

    const shipments = await readAll<
      { createdById?: string | null; courierId?: string | null }
    >(this.db, COLLECTIONS.shipments).catch(() => []);
    const linked = shipments.filter(
      (shipment) => shipment.createdById === id || shipment.courierId === id,
    ).length;

    if (linked > 0) {
      throw new ConflictException(
        `${existing.fullName} a traité ${linked} colis : son compte ne peut pas être effacé. ` +
          "Suspendez son accès : la connexion est coupée, l'historique des colis reste lisible.",
      );
    }

    await deleteOne(this.db, COLLECTIONS.users, id);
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

    const users = await this.readCollectionSafely<UserRecord>(
      COLLECTIONS.users,
      'équipe',
    );
    return this.buildOverview(this.sanitize(users));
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
    if (query.active === true) items = items.filter((u) => u.isActive);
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
        roleRank(a.role) - roleRank(b.role) ||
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

/**
 * Mot de passe initial lisible et solide.
 *
 * Il est affiché une seule fois à l'administrateur, qui le transmet au membre.
 * Pas de caractères ambigus (0/O, 1/l) : il se dicte au téléphone.
 */
export function generatePassword(): string {
  const letters = 'abcdefghjkmnpqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%';
  const pick = (alphabet: string) =>
    alphabet[Math.floor(Math.random() * alphabet.length)];

  const body = Array.from({ length: 8 }, () => pick(letters)).join('');
  const tail = Array.from({ length: 3 }, () => pick(digits)).join('');
  return `${body[0].toUpperCase()}${body.slice(1)}${tail}${pick(symbols)}`;
}
