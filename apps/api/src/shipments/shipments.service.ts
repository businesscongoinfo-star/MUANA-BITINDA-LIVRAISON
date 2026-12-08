import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { FieldValue } from 'firebase-admin/firestore';
import { phoneDigits } from '../common/phone.js';
import { ShipmentStatus, TERMINAL_STATUSES } from '../common/enums.js';
import { FirestoreService } from '../firebase/firestore.service.js';
import {
  COLLECTIONS,
  searchKey,
  toPlain,
} from '../firebase/firestore.helpers.js';
import {
  matchesSearch,
  newId,
  patchOne,
  readAll,
  readOne,
} from '../firebase/firestore.utils.js';
import { paginated, parsePagination } from '../common/utils.js';
import { isDemoMode } from '../common/demo-data.js';
import { NotificationsService } from '../notifications/notifications.service.js';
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

/** Copie immuable des coordonnées d'une partie, stockée sur le colis. */
function contactCopy(customer: CustomerLite & { id: string }) {
  return {
    fullName: customer.fullName,
    phone: customer.phone,
    email: customer.email ?? null,
    address: customer.address ?? null,
    city: customer.city ?? null,
  };
}

/** Retire les champs indéfinis d'une saisie (pour ne pas écraser par `undefined`). */
function stripEmpty<T extends Record<string, unknown>>(value: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(value).filter(
      ([, item]) => item !== undefined && item !== '',
    ),
  ) as Partial<T>;
}

/**
 * Liste d'événements d'une expédition, toujours sous forme de tableau triable.
 * (Un document ancien ou partiel peut ne pas avoir de tableau `events`.)
 */
function eventList(events: unknown): ShipmentEvent[] {
  return Array.isArray(events) ? (events as ShipmentEvent[]) : [];
}

/**
 * Identité de l'appelant, telle que vérifiée par `FirebaseAuthGuard`.
 *
 * Elle décide de ce que l'on a le droit de voir : un livreur ne voit que ses
 * colis, un agent ceux de son agence, un responsable ceux de ses pays. Sans
 * identité (suivi public, tests), aucune restriction n'est appliquée — les
 * contrôleurs concernés sont déjà protégés par le garde d'authentification.
 */
/** Quatre derniers chiffres d'un téléphone (vérification du suivi public). */
export function last4(phone: string | null | undefined): string | null {
  const digits = (phone ?? '').replace(/\D/g, '');
  return digits.length >= 4 ? digits.slice(-4) : null;
}

export type ShipmentActor = {
  role: string | null;
  memberId?: string | null;
  agencyId?: string | null;
  /** Pays assignés sur la fiche : borne haute du périmètre. */
  countries?: string[];
  /**
   * Pays que la personne administre (champ `country` de sa fiche).
   *
   * Il vient de la fiche elle-même, pas d'une saisie de l'utilisateur : un
   * administrateur pays ne peut pas élargir son propre périmètre. Quand il est
   * renseigné, il prime sur `countries` (plus fin, un seul pays).
   */
  adminCountry?: string | null;
  /** Nom affiché, repris dans l'historique (audit). */
  fullName?: string | null;
};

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
  /** Fiche du membre qui a enregistré le colis (périmètre de l'agent). */
  createdById?: string | null;
  expectedAt: Date | null;
  deliveredAt: Date | null;
  pickedUpAt: Date | null;
  cancelledAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  events: ShipmentEvent[];
  searchKey: string;
  /** Copie des coordonnées du client (voir `ContactCopy`). */
  sender?: ContactCopy | null;
  recipient?: ContactCopy | null;
  /**
   * Propriétaire du colis à notifier (e-mail du reçu). `null` : le
   * destinataire fait foi.
   */
  ownerEmail?: string | null;
  /** Date du dernier message client envoyé (e-mail ou SMS). */
  clientNotifiedAt?: Date | null;
  /**
   * Adresse e-mail qui a réellement reçu le message automatique.
   *
   * `ownerEmail` est saisi au guichet ; l'adresse utilisée est ensuite
   * `ownerEmail` → e-mail expéditeur → e-mail destinataire. L'agent doit voir
   * laquelle a servi, sinon il ne peut pas répondre au « le client dit qu'il
   * n'a rien reçu ».
   */
  notifyEmail?: string | null;
};

/** Ce dont le périmètre a besoin — commun aux documents réels et de démo. */
export type ScopeFields = {
  status?: string;
  originCountry: string;
  destinationCountry: string;
  originAgencyId?: string | null;
  destinationAgencyId?: string | null;
  courierId?: string | null;
  createdById?: string | null;
};

/**
 * Restreint les expéditions au périmètre du rôle.
 *
 * - ADMIN / MANAGER : tout (le responsable reste limité aux pays assignés
 *   quand il en a) ;
 * - AGENT : les colis de son agence, plus ceux qu'il a enregistrés ;
 * - COURIER : les colis qui lui sont affectés.
 *
 * Le filtrage est fait côté serveur, jamais dans l'interface : masquer une
 * ligne ne protège rien si l'API la renvoie.
 */
export function scopeShipments<T extends ScopeFields>(
  shipments: T[],
  actor?: ShipmentActor | null,
): T[] {
  if (!actor || !actor.role) return shipments;

  // Direction générale : aucun cloisonnement.
  if (actor.role === 'ADMIN' || actor.role === 'SUPER_ADMIN') return shipments;

  // Administrateur pays : seulement son pays, sauf s'il n'en a pas (alors il
  // se comporte comme un responsable multi-pays).
  if (actor.role === 'COUNTRY_ADMIN' && actor.adminCountry) {
    const code = actor.adminCountry.toUpperCase();
    return shipments.filter(
      (shipment) =>
        shipment.originCountry?.toUpperCase() === code ||
        shipment.destinationCountry?.toUpperCase() === code,
    );
  }

  if (
    actor.role === 'MANAGER' ||
    actor.role === 'COUNTRY_ADMIN' ||
    actor.role === 'LOGISTICS_MANAGER' ||
    actor.role === 'IMPORT_EXPORT_MANAGER' ||
    actor.role === 'DELIVERY_MANAGER' ||
    actor.role === 'FINANCE_MANAGER' ||
    actor.role === 'SALES_MANAGER' ||
    actor.role === 'WAREHOUSE_MANAGER'
  ) {
    // Un responsable rattaché à une agence (créé avec elle depuis « Agences »)
    // pilote son dépôt, pas ceux des autres : sans cette borne, il verrait
    // l'activité de tout le pays.
    if (actor.agencyId) {
      return shipments.filter(
        (shipment) =>
          shipment.originAgencyId === actor.agencyId ||
          shipment.destinationAgencyId === actor.agencyId ||
          (actor.memberId ? shipment.createdById === actor.memberId : false),
      );
    }

    const countries = actor.countries ?? [];
    if (countries.length === 0) return shipments;
    const allowed = new Set(countries.map((code) => code.toUpperCase()));
    return shipments.filter(
      (shipment) =>
        allowed.has(shipment.originCountry) ||
        allowed.has(shipment.destinationCountry),
    );
  }

  if (actor.role === 'COURIER' || actor.role === 'DRIVER') {
    if (!actor.memberId) return [];
    return shipments.filter((shipment) => shipment.courierId === actor.memberId);
  }

  // AGENT (et tout rôle opérationnel non listé) : son agence et ses saisies.
  return shipments.filter(
    (shipment) =>
      (actor.agencyId
        ? shipment.originAgencyId === actor.agencyId ||
          shipment.destinationAgencyId === actor.agencyId
        : false) ||
      (actor.memberId ? shipment.createdById === actor.memberId : false),
  );
}

/**
 * Vérifie qu'une expédition appartient au périmètre de l'appelant.
 * Lève 404 (et non 403) pour ne pas confirmer l'existence d'un colis d'autrui.
 */
export function assertShipmentInScope(
  shipment: ScopeFields & { id: string },
  actor?: ShipmentActor | null,
): void {
  if (scopeShipments([shipment], actor).length === 1) return;
  throw new NotFoundException(`Expédition ${shipment.id} introuvable`);
}

type AgencyLite = {
  id: string;
  code: string;
  name: string;
  city: string;
  country: string;
};

type CustomerLite = {
  id: string;
  type?: string;
  fullName: string;
  phone: string;
  city: string | null;
  address?: string | null;
  email?: string | null;
  isActive?: boolean;
  createdAt?: Date;
  updatedAt?: Date;
};

/** Coordonnées recopiées sur le colis au moment du dépôt. */
type ContactCopy = {
  fullName?: string;
  phone?: string;
  email?: string | null;
  address?: string | null;
  city?: string | null;
};

type UserLite = {
  id: string;
  fullName: string;
  phone: string | null;
};

@Injectable()
export class ShipmentsService {
  constructor(
    private readonly firestore: FirestoreService,
    private readonly notifications: NotificationsService,
  ) {}

  private get db() {
    return this.firestore.client;
  }

  async create(dto: CreateShipmentDto, actor?: ShipmentActor | null) {
    if (isDemoMode()) {
      const created = this.demoCreate(dto, actor?.memberId ?? null);
      // En mode démonstration, l'e-mail/SMS part réellement s'il est configuré :
      // c'est le seul moyen de tester le parcours avant la mise en production.
      if (dto.notifyClient !== false) void this.notifyDemo(created);
      return created;
    }

    const db = this.db;
    const [agencies, users, customers] = await Promise.all([
      readAll<AgencyLite>(db, COLLECTIONS.agencies),
      readAll<{ fullName: string }>(db, COLLECTIONS.users),
      readAll<CustomerLite>(db, COLLECTIONS.customers),
    ]);

    // Expéditeur et destinataire : fiche existante, ou client créé au vol à
    // partir des coordonnées saisies au dépôt. Une fiche existante n'est
    // complétée que si le champ était vide (jamais écrasée silencieusement).
    const sender = await this.resolveParty(
      dto.senderId,
      dto.sender,
      customers,
      'expéditeur',
    );
    const recipient = await this.resolveParty(
      dto.recipientId,
      dto.recipient,
      customers,
      'destinataire',
    );

    // Deux fiches distinctes peuvent porter le même numéro (doublon créé au
    // guichet) : on compare aussi les téléphones pour ne pas enregistrer un
    // colis où l'expéditeur est son propre destinataire.
    const senderDigits = phoneDigits(sender.phone);
    const recipientDigits = phoneDigits(recipient.phone);

    if (sender.id === recipient.id) {
      throw new BadRequestException(
        `L'expéditeur et le destinataire désignent la même fiche client ` +
          `(${sender.fullName}). Choisissez deux fiches différentes, ou ` +
          `saisissez le destinataire en « Nouveau client ».`,
      );
    }
    if (
      senderDigits.length === 9 &&
      senderDigits === recipientDigits &&
      nameKey(sender.fullName) === nameKey(recipient.fullName)
    ) {
      // Même numéro **et** même nom : c'est bien la même personne (numéro
      // ressaisi faute d'avoir trouvé la fiche). Un numéro partagé avec un nom
      // différent reste autorisé : une famille, un bureau ou un point de vente
      // n'ont souvent qu'une seule ligne, et bloquer ce cas empêchait
      // d'enregistrer des expéditions parfaitement valides.
      throw new BadRequestException(
        `« ${sender.fullName} » (${sender.phone}) est à la fois expéditeur et ` +
          `destinataire. Choisissez une autre personne pour le destinataire.`,
      );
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
      originCountry: (
        dto.originCountry ??
        origin?.country ??
        'CG'
      ).toUpperCase(),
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
      senderId: sender.id,
      recipientId: recipient.id,
      originAgencyId: dto.originAgencyId ?? null,
      destinationAgencyId: dto.destinationAgencyId ?? null,
      // Copie figée des contacts au moment de l'enregistrement : le colis
      // conserve l'e-mail et le téléphone utilisés pour les notifications et
      // le reçu, même si la fiche client change ensuite.
      sender: contactCopy(sender),
      recipient: contactCopy(recipient),
      ownerEmail: dto.ownerEmail ?? null,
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
          createdById: actor?.memberId ?? null,
        },
      ],
      searchKey: searchKey(trackingNumber),
      // Traçabilité : qui a enregistré ce colis, pour le périmètre de l'agent.
      createdById: actor?.memberId ?? null,
    };

    const id = newId();
    await db
      .collection(COLLECTIONS.shipments)
      .doc(id)
      .set({ ...record, id });

    const view = this.present({ id, ...record });

    // Le client est prévenu **après** l'enregistrement : une panne d'e-mail ou
    // de SMS ne doit jamais empêcher la création du colis.
    if (dto.notifyClient !== false) {
      void this.notifyCreated(id, record, customers, agencies);
    }

    return view;
  }

  async findAll(query: ListShipmentsQueryDto, actor?: ShipmentActor | null) {
    if (isDemoMode()) return this.demoFindAll(query, actor);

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
    if (query.priority)
      items = items.filter((s) => s.priority === query.priority);
    if (query.destinationCountry) {
      const code = query.destinationCountry.toUpperCase();
      items = items.filter((s) => s.destinationCountry === code);
    }
    if (query.originCountry) {
      const code = query.originCountry.toUpperCase();
      items = items.filter((s) => s.originCountry === code);
    }
    if (query.senderId)
      items = items.filter((s) => s.senderId === query.senderId);
    if (query.recipientId) {
      items = items.filter((s) => s.recipientId === query.recipientId);
    }
    if (query.customerId) {
      items = items.filter(
        (s) =>
          s.senderId === query.customerId || s.recipientId === query.customerId,
      );
    }
    if (query.courierId)
      items = items.filter((s) => s.courierId === query.courierId);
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
          (customerMap.get(s.senderId)?.fullName ?? '')
            .toLowerCase()
            .includes(needle) ||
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

    // Périmètre du rôle : appliqué avant la pagination, sinon le total et le
    // nombre de pages seraient faux.
    items = scopeShipments(items, actor);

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

  async findOne(id: string, actor?: ShipmentActor | null) {
    if (isDemoMode()) {
      const demo = demoDb().shipments.find((s) => s.id === id);
      if (!demo) throw new NotFoundException(`Expédition ${id} introuvable`);
      // Même règle qu'avec Firestore : un colis hors périmètre répond 404, on
      // ne révèle pas son existence. Sans ce contrôle, la mode
      // démonstration contournait `scopeShipments` sur la fiche détaillée.
      assertShipmentInScope({ ...demo, id }, actor);
      return presentShipmentDetail(demo);
    }

    const shipment = await readOne<ShipmentDoc>(
      this.db,
      COLLECTIONS.shipments,
      id,
    );
    if (!shipment) {
      throw new NotFoundException(`Expédition ${id} introuvable`);
    }

    // Un colis hors périmètre est « introuvable » : on ne révèle pas son
    // existence à un membre qui n'y a pas accès.
    assertShipmentInScope({ ...shipment, id }, actor);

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
      throw new NotFoundException(
        `Aucune expédition avec le numéro ${trackingNumber}`,
      );
    }

    const [customers, agencies] = await Promise.all([
      readAll<CustomerLite>(db, COLLECTIONS.customers),
      readAll<AgencyLite>(db, COLLECTIONS.agencies),
    ]);
    const recipient = customers.find((c) => c.id === shipment.recipientId);
    const sender = customers.find((c) => c.id === shipment.senderId);
    const origin = agencies.find((a) => a.id === shipment.originAgencyId);
    const destination = agencies.find(
      (a) => a.id === shipment.destinationAgencyId,
    );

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
      // Suivi public : le nom complet du destinataire n'a pas à circuler sur
      // une page indexable. Seule la ville aide le client à reconnaître son
      // colis ; les 4 derniers chiffres servent à la vérification.
      recipient: recipient
        ? {
            city: recipient.city,
            phoneEnding: last4(recipient.phone),
          }
        : null,
      sender: sender ? { city: sender.city, phoneEnding: last4(sender.phone) } : null,
      /**
       * Fin du téléphone de l'expéditeur ou du destinataire.
       *
       * Sert au suivi vérifié (`/public/client`) : le numéro de suivi seul est
       * imprimé sur les étiquettes, il ne prouve rien.
       */
      contactEnding: last4(recipient?.phone ?? sender?.phone ?? null),
      events: [...eventList(shipment.events)]
        .sort(
          (a, b) =>
            new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
        )
        .map((event) => ({
          status: event.status,
          location: event.location,
          note: event.note,
          createdAt: event.createdAt,
        })),
    };
  }

  async update(id: string, dto: UpdateShipmentDto, actor?: ShipmentActor | null) {
    if (isDemoMode()) return this.demoUpdate(id, dto);

    const db = this.db;
    const existing = await readOne<ShipmentDoc>(db, COLLECTIONS.shipments, id);
    if (!existing) throw new NotFoundException(`Expédition ${id} introuvable`);

    const agencies = await readAll<AgencyLite>(db, COLLECTIONS.agencies);
    this.assertAgencies(agencies, dto.originAgencyId, dto.destinationAgencyId);

    if (dto.courierId) {
      const courier = await readOne<UserLite>(
        db,
        COLLECTIONS.users,
        dto.courierId,
      );
      if (!courier)
        throw new NotFoundException(`Livreur ${dto.courierId} introuvable`);
    }

    const patch: Record<string, unknown> = {
      ...dto,
      expectedAt: dto.expectedAt ? new Date(dto.expectedAt) : undefined,
      updatedAt: new Date(),
    };
    if (dto.originCountry)
      patch.originCountry = dto.originCountry.toUpperCase();
    if (dto.destinationCountry) {
      patch.destinationCountry = dto.destinationCountry.toUpperCase();
    }
    if (dto.description) {
      patch.searchKey = searchKey(
        `${existing.trackingNumber} ${dto.description}`,
      );
    }

    await patchOne(db, COLLECTIONS.shipments, id, patch);

    // Trace de la correction : qui a changé quoi, quand. Un prix ou un poids
    // modifié après coup doit rester explicable au client.
    const changed = Object.keys(dto).filter((key) => key !== 'expectedAt');
    if (changed.length > 0) {
      void this.appendAudit(db, existing.trackingNumber, {
        action: 'shipment.update',
        fields: changed,
        actor,
      });
    }

    return this.findOne(id, actor);
  }

  async updateStatus(
    id: string,
    dto: UpdateShipmentStatusDto,
    actor?: ShipmentActor | null,
  ) {
    if (isDemoMode()) return this.demoUpdateStatus(id, dto);

    const db = this.db;
    const shipment = await readOne<ShipmentDoc>(db, COLLECTIONS.shipments, id);
    if (!shipment) throw new NotFoundException(`Expédition ${id} introuvable`);
    assertShipmentInScope({ ...shipment, id }, actor);

    if (shipment.status === dto.status) {
      throw new ConflictException(
        `L'expédition est déjà au statut ${dto.status}`,
      );
    }

    const allowed = ALLOWED_TRANSITIONS[shipment.status];
    if (!allowed.includes(dto.status)) {
      throw new BadRequestException(
        `Transition ${shipment.status} → ${dto.status} impossible. ` +
          `Statuts autorisés : ${allowed.join(', ') || 'aucun'}`,
      );
    }

    if (dto.createdById) {
      const user = await readOne<UserLite>(
        db,
        COLLECTIONS.users,
        dto.createdById,
      );
      if (!user) {
        throw new NotFoundException(
          `Utilisateur ${dto.createdById} introuvable`,
        );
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

    // Changement de statut tracé (qui, quand), en plus de l'événement du colis.
    void this.appendAudit(db, shipment.trackingNumber, {
      action: 'shipment.status',
      fields: [dto.status],
      actor,
    });

    // Notification de changement de statut (best-effort, jamais bloquante).
    void this.notifyStatusChange(id, dto.status);

    return this.findOne(id);
  }

  /** Statistiques agrégées pour le tableau de bord d'administration. */
  async stats(actor?: ShipmentActor | null) {
    if (isDemoMode()) return this.demoStats(actor);

    const db = this.db;
    const [shipments, customers, agencies] = await Promise.all([
      readAll<ShipmentDoc>(db, COLLECTIONS.shipments),
      readAll<CustomerLite>(db, COLLECTIONS.customers),
      readAll<AgencyLite>(db, COLLECTIONS.agencies),
    ]);

    // Les indicateurs suivent le même périmètre que la liste : un livreur ne
    // doit pas lire le chiffre d'affaires de toute l'entreprise.
    const scoped = scopeShipments(shipments, actor);

    const byStatus = Object.fromEntries(
      Object.values(ShipmentStatus).map((status) => [
        status,
        scoped.filter((s) => s.status === status).length,
      ]),
    ) as Record<ShipmentStatus, number>;

    const active = scoped.filter(
      (s) => !TERMINAL_STATUSES.has(s.status),
    ).length;
    const revenue = scoped
      .filter((s) => s.status !== ShipmentStatus.CANCELLED)
      .reduce((sum, s) => sum + (s.price ?? 0), 0);

    return {
      total: scoped.length,
      active,
      delivered: byStatus.DELIVERED,
      cancelled: byStatus.CANCELLED,
      revenue: Math.round(revenue * 100) / 100,
      customers: customers.length,
      agencies: agencies.length,
      byStatus,
      byCountry: this.countByCountry(scoped),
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
            email: found.email ?? null,
            address: found.address ?? null,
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
        .sort(
          (a, b) =>
            new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
        )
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
  // Notifications client
  // -------------------------------------------------------------------------

  /**
   * Coordonnées du destinataire : la copie du colis d'abord (elle reflète les
   * mises à jour de la fiche), la fiche client ensuite. `null` si le téléphone
   * manque — sans téléphone, aucun message ne part.
   */
  private contactOf(
    copy: ContactCopy | null | undefined,
    customer: (CustomerLite & { id: string }) | null,
  ): { fullName: string; email: string | null; phone: string } | null {
    const phone = copy?.phone ?? customer?.phone ?? null;
    if (!phone) return null;

    return {
      fullName: copy?.fullName ?? customer?.fullName ?? 'Client',
      email: copy?.email ?? customer?.email ?? null,
      phone,
    };
  }

  /**
   * Trouve le client d'une partie, ou le crée à partir des coordonnées saisies.
   *
   * Règles :
   *  - `id` fourni → fiche existante (erreur 404 si absente) ;
   *  - `party.phone` fourni → fiche existante avec ce numéro, sinon création ;
   *  - fiche existante trouvée : les champs vides sont complétés (e-mail,
   *    adresse, ville), les valeurs déjà renseignées ne sont pas modifiées.
   */
  private async resolveParty(
    id: string | undefined,
    party:
      | {
          fullName?: string;
          phone?: string;
          email?: string;
          address?: string;
          city?: string;
        }
      | undefined,
    customers: (CustomerLite & { id: string })[],
    label: 'expéditeur' | 'destinataire',
  ): Promise<CustomerLite & { id: string }> {
    if (id) {
      const found = customers.find((customer) => customer.id === id);
      if (!found) {
        throw new NotFoundException(`Client ${label} ${id} introuvable`);
      }
      if (party) await this.completeCustomer(found, party);
      return party ? { ...found, ...stripEmpty(party) } : found;
    }

    if (!party?.phone || !party.fullName) {
      throw new BadRequestException(
        `Renseignez le nom et le téléphone du ${label}.`,
      );
    }

    const digits = phoneDigits(party.phone);
    const sameNumber = customers.filter(
      (customer) =>
        customer.isActive !== false &&
        digits.length >= 6 &&
        phoneDigits(customer.phone).endsWith(digits),
    );

    // Même numéro, même personne : on complète la fiche existante.
    const key = nameKey(party.fullName);
    const known = sameNumber.find((customer) => nameKey(customer.fullName) === key);
    if (known) {
      await this.completeCustomer(known, party);
      // Le nom enregistré fait foi : la copie figée sur le colis ne doit pas
      // différer de la fiche par une simple majuscule.
      return { ...known, ...stripEmpty(party), fullName: known.fullName };
    }

    // Même numéro mais un autre nom : c'est un autre client (ligne partagée
    // dans une famille, un bureau, un même point de vente). Fusionner les deux
    // fiches faisait échouer l'enregistrement avec « l'expéditeur et le
    // destinataire doivent être deux personnes différentes » alors que la
    // saisie était correcte. On crée donc une fiche distincte : un doublon
    // visible se corrige à l'écran Clients, une fusion silencieuse non.
    return this.createCustomerDocument(party);
  }

  /** Crée une fiche client à partir d'une saisie libre (sans rapprochement). */
  private async createCustomerDocument(
    party: CustomerLite & { id: string } | {
      fullName?: string;
      phone?: string;
      email?: string;
      address?: string;
      city?: string;
    },
  ): Promise<CustomerLite & { id: string }> {
    if (!party.phone || !party.fullName) {
      throw new BadRequestException('Renseignez le nom et le téléphone du client.');
    }

    // Nouveau client : mêmes règles que l'écran Clients (téléphone unique).
    const now = new Date();
    const document: CustomerLite & { id: string } = {
      id: this.firestore.newId(),
      type: 'INDIVIDUAL',
      fullName: party.fullName,
      phone: party.phone,
      email: party.email ?? null,
      address: party.address ?? null,
      city: party.city ?? null,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    } as CustomerLite & { id: string };

    await this.db
      .collection(COLLECTIONS.customers)
      .doc(document.id)
      .set({
        ...document,
        searchKey:
          `${party.fullName} ${party.phone} ${party.email ?? ''}`.toLowerCase(),
      });

    return document;
  }

  /**
   * Journal des corrections (collection `audit`).
   *
   * Écrit après coup, sans bloquer la requête : une correction enregistrée ne
   * doit jamais échouer parce que la trace n'a pas pu être écrite.
   */
  private async appendAudit(
    db: { collection: (name: string) => any },
    trackingNumber: string,
    entry: { action: string; fields: string[]; actor?: ShipmentActor | null },
  ): Promise<void> {
    try {
      const id = newId();
      await db
        .collection(COLLECTIONS.audit)
        .doc(id)
        .set({
          id,
          action: entry.action,
          target: trackingNumber,
          fields: entry.fields,
          // Qui a fait quoi : sans l'auteur, l'historique ne permet pas de
          // répondre à « qui a changé ce prix ? ».
          actorId: entry.actor?.memberId ?? null,
          actorName: entry.actor?.fullName ?? null,
          actorRole: entry.actor?.role ?? null,
          createdAt: new Date(),
        });
    } catch {
      // Trace best-effort : jamais d'échec métier.
    }
  }

  /** Complète les champs vides d'une fiche client, sans écraser l'existant. */
  private async completeCustomer(
    customer: CustomerLite & { id: string },
    party: {
      fullName?: string;
      email?: string;
      address?: string;
      city?: string;
    },
  ): Promise<void> {
    const patch: Record<string, unknown> = {};
    if (!customer.email && party.email) patch.email = party.email;
    if (!customer.address && party.address) patch.address = party.address;
    if (!customer.city && party.city) patch.city = party.city;

    if (Object.keys(patch).length === 0) return;

    patch.updatedAt = new Date();
    await this.db
      .collection(COLLECTIONS.customers)
      .doc(customer.id)
      .set(patch, {
        merge: true,
      });
    Object.assign(customer, patch);
  }

  /**
   * Prévient le destinataire qu'un colis vient d'être enregistré (e-mail et/ou
   * SMS selon la configuration). Toute erreur est absorbée : la réponse HTTP ne
   * dépend jamais du fournisseur d'e-mail.
   */
  private async notifyCreated(
    shipmentId: string,
    record: ShipmentDoc,
    customers: (CustomerLite & { id: string })[],
    agencies: (AgencyLite & { id: string })[],
  ): Promise<void> {
    try {
      const recipient = customers.find((c) => c.id === record.recipientId);
      if (!recipient) return;

      const sender = customers.find((c) => c.id === record.senderId);
      const origin = agencies.find((a) => a.id === record.originAgencyId);
      const destination = agencies.find(
        (a) => a.id === record.destinationAgencyId,
      );

      const originCity = record.originCity ?? origin?.city ?? null;
      const destinationCity =
        record.destinationCity ?? destination?.city ?? null;
      const senderName = sender?.fullName ?? '—';

      // Qui reçoit le message automatique, par ordre de priorité :
      //  1. l'e-mail du **propriétaire** saisi au dépôt (mandataire, société) ;
      //  2. l'e-mail de l'**expéditeur** (c'est lui qui a déposé le colis et qui
      //     attend le reçu — cas courant au guichet) ;
      //  3. l'e-mail du **destinataire** (notification au client final).
      const ownerEmail = record.ownerEmail ?? null;
      const senderEmail = record.sender?.email ?? sender?.email ?? null;
      const contactEmail = ownerEmail ?? senderEmail;

      // Le nom affiché suit l'adresse réellement utilisée.
      const contactName = ownerEmail
        ? senderName !== '—'
          ? senderName
          : recipient.fullName
        : senderEmail
          ? (sender?.fullName ?? senderName)
          : recipient.fullName;

      const owner = contactEmail
        ? {
            fullName: contactName,
            email: contactEmail,
            phone: sender?.phone ?? recipient.phone,
          }
        : null;

      const report = await this.notifications.shipmentCreated(
        {
          id: shipmentId,
          trackingNumber: record.trackingNumber,
          status: record.status,
          priority: record.priority,
          description: record.description,
          price: record.price,
          currency: record.currency,
          paymentStatus: record.paymentStatus,
          quantity: record.quantity,
          expectedAt: record.expectedAt,
          createdAt: record.createdAt,
          originCity,
          destinationCity,
          recipientName: recipient.fullName,
          recipientPhone: recipient.phone,
          senderName,
        },
        {
          fullName: recipient.fullName,
          email: recipient.email ?? null,
          phone: recipient.phone,
        },
        {
          owner,
          // Le reçu PDF accompagne l'e-mail d'enregistrement dans tous les cas :
          // c'est la pièce que le client imprime ou archive.
          receipt: {
            trackingNumber: record.trackingNumber,
            createdAt: record.createdAt,
            status: record.status,
            description: record.description,
            quantity: record.quantity,
            weightKg: record.weightKg,
            price: record.price,
            currency: record.currency,
            paymentStatus: record.paymentStatus,
            senderName,
            senderPhone: record.sender?.phone ?? sender?.phone ?? '—',
            recipientName: recipient.fullName,
            recipientPhone: recipient.phone,
            originCity,
            destinationCity,
            expectedAt: record.expectedAt,
          },
        },
      );

      if (owner?.email) {
        record.notifyEmail = owner.email;
        // Mémorisé pour l'affichage dans la fiche ; jamais bloquant.
        await patchOne(
          this.db,
          COLLECTIONS.shipments,
          shipmentId,
          { notifyEmail: owner.email },
        ).catch(() => undefined);
      }

      await this.notifications.markNotified(shipmentId, report);
    } catch (error) {
      console.warn(
        `[notifications] échec de l'envoi pour ${record.trackingNumber} : ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  /** Prévient le client d'un changement de statut. */
  private async notifyStatusChange(
    shipmentId: string,
    status: ShipmentStatus,
  ): Promise<void> {
    try {
      const db = this.db;
      const shipment = await readOne<ShipmentDoc>(
        db,
        COLLECTIONS.shipments,
        shipmentId,
      );
      if (!shipment) return;

      // La copie stockée sur le colis fait foi si elle existe : elle a pu être
      // actualisée depuis la fiche client (e-mail, téléphone).
      const stored = shipment as unknown as {
        recipient?: ContactCopy | null;
        sender?: ContactCopy | null;
      };

      const recipientDoc = await readOne<CustomerLite>(
        db,
        COLLECTIONS.customers,
        shipment.recipientId,
      );
      const recipientContact = this.contactOf(stored.recipient, recipientDoc);
      if (!recipientContact) return;

      const sender = await readOne<CustomerLite>(
        db,
        COLLECTIONS.customers,
        shipment.senderId,
      );

      await this.notifications.shipmentStatusChanged(
        {
          id: shipmentId,
          trackingNumber: shipment.trackingNumber,
          status,
          priority: shipment.priority,
          description: shipment.description,
          price: shipment.price,
          currency: shipment.currency,
          paymentStatus: shipment.paymentStatus,
          quantity: shipment.quantity,
          expectedAt: shipment.expectedAt,
          createdAt: shipment.createdAt,
          originCity: shipment.originCity,
          destinationCity: shipment.destinationCity,
          recipientName: recipientContact.fullName,
          recipientPhone: recipientContact.phone,
          senderName: stored.sender?.fullName ?? sender?.fullName ?? '—',
        },
        recipientContact,
      );
    } catch (error) {
      console.warn(
        `[notifications] échec de l'envoi (statut ${status}) : ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  /** Notification en mode démonstration (aucune base Firestore). */
  private async notifyDemo(
    created: ReturnType<ShipmentsService['demoCreate']>,
  ): Promise<void> {
    try {
      const shipment = created as unknown as {
        id: string;
        trackingNumber: string;
        status: string;
        priority: string;
        description: string | null;
        price: number | null;
        currency: string;
        paymentStatus: string;
        quantity: number;
        expectedAt: Date | null;
        createdAt: Date;
        originCity: string | null;
        destinationCity: string | null;
        recipient: { fullName: string; phone: string; email?: string | null } | null;
        sender: {
          fullName: string;
          phone?: string;
          email?: string | null;
        } | null;
        ownerEmail?: string | null;
      };

      const recipient = shipment.recipient;
      if (!recipient) return;

      await this.notifications.shipmentCreated(
        {
          id: shipment.id,
          trackingNumber: shipment.trackingNumber,
          status: shipment.status,
          priority: shipment.priority,
          description: shipment.description,
          price: shipment.price,
          currency: shipment.currency,
          paymentStatus: shipment.paymentStatus,
          quantity: shipment.quantity,
          expectedAt: shipment.expectedAt,
          createdAt: new Date(shipment.createdAt),
          originCity: shipment.originCity,
          destinationCity: shipment.destinationCity,
          originAgencyName: null,
          destinationAgencyName: null,
          recipientName: recipient.fullName,
          recipientPhone: recipient.phone,
          senderName: shipment.sender?.fullName ?? '—',
        },
        {
          fullName: recipient.fullName,
          email: recipient.email ?? null,
          phone: recipient.phone,
        },
        {
          // Même priorité qu'en production : propriétaire, puis expéditeur.
          owner: shipment.ownerEmail
            ? {
                fullName: shipment.sender?.fullName ?? recipient.fullName,
                email: shipment.ownerEmail,
                phone: shipment.sender?.phone ?? recipient.phone,
              }
            : shipment.sender?.email
              ? {
                  fullName: shipment.sender.fullName,
                  email: shipment.sender.email,
                  phone: shipment.sender.phone ?? recipient.phone,
                }
              : null,
        },
      );
    } catch {
      // Jamais bloquant.
    }
  }

  // -------------------------------------------------------------------------
  // Mode démonstration (aucune base configurée)
  // -------------------------------------------------------------------------

  private demoFindAll(query: ListShipmentsQueryDto, actor?: ShipmentActor | null) {
    const { page, pageSize } = parsePagination(
      query.page?.toString(),
      query.pageSize?.toString(),
    );

    let items: DemoRecord[] = [...demoDb().shipments];

    if (query.status) items = items.filter((s) => s.status === query.status);
    if (query.priority)
      items = items.filter((s) => s.priority === query.priority);
    if (query.destinationCountry) {
      const code = query.destinationCountry.toUpperCase();
      items = items.filter((s) => s.destinationCountry === code);
    }
    if (query.originCountry) {
      const code = query.originCountry.toUpperCase();
      items = items.filter((s) => s.originCountry === code);
    }
    if (query.senderId)
      items = items.filter((s) => s.senderId === query.senderId);
    if (query.recipientId) {
      items = items.filter((s) => s.recipientId === query.recipientId);
    }
    if (query.customerId) {
      items = items.filter(
        (s) =>
          s.senderId === query.customerId || s.recipientId === query.customerId,
      );
    }
    if (query.courierId)
      items = items.filter((s) => s.courierId === query.courierId);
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
        const sender =
          customers.find((c) => c.id === s.senderId)?.fullName ?? '';
        const recipient =
          customers.find((c) => c.id === s.recipientId)?.fullName ?? '';
        return (
          s.trackingNumber.toLowerCase().includes(needle) ||
          (s.description ?? '').toLowerCase().includes(needle) ||
          sender.toLowerCase().includes(needle) ||
          recipient.toLowerCase().includes(needle)
        );
      });
    }

    items = scopeShipments(items, actor);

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
      throw new NotFoundException(
        `Aucune expédition avec le numéro ${trackingNumber}`,
      );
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
        city: detail.recipient.city,
        phoneEnding: last4(detail.recipient.phone ?? null),
      },
      sender: detail.sender
        ? {
            city: detail.sender.city ?? null,
            phoneEnding: last4(detail.sender.phone ?? null),
          }
        : null,
      contactEnding: last4(
        detail.recipient.phone ?? detail.sender?.phone ?? null,
      ),
      events: detail.events,
      demo: true,
    };
  }

  private demoCreate(dto: CreateShipmentDto, memberId: string | null = null) {
    const db = demoDb();
    const sender = db.customers.find((c) => c.id === dto.senderId);
    const recipient = db.customers.find((c) => c.id === dto.recipientId);
    if (!sender) {
      throw new NotFoundException(
        `Client expéditeur ${dto.senderId} introuvable`,
      );
    }
    if (!recipient) {
      throw new NotFoundException(
        `Client destinataire ${dto.recipientId} introuvable`,
      );
    }
    if (
      dto.originAgencyId &&
      !db.agencies.some((a) => a.id === dto.originAgencyId)
    ) {
      throw new NotFoundException(`Agence ${dto.originAgencyId} introuvable`);
    }
    if (
      dto.destinationAgencyId &&
      !db.agencies.some((a) => a.id === dto.destinationAgencyId)
    ) {
      throw new NotFoundException(
        `Agence ${dto.destinationAgencyId} introuvable`,
      );
    }
    if (dto.courierId && !db.users.some((u) => u.id === dto.courierId)) {
      throw new NotFoundException(`Livreur ${dto.courierId} introuvable`);
    }

    const now = new Date();
    const origin = db.agencies.find((a) => a.id === dto.originAgencyId);

    const record: DemoRecord = {
      id: demoNewId(),
      trackingNumber: nextTrackingNumber(),
      createdById: memberId,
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
      originAgencyId: dto.originAgencyId ?? null,
      destinationAgencyId: dto.destinationAgencyId ?? null,
      senderId: sender.id,
      recipientId: recipient.id,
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
      throw new ConflictException(
        `L'expédition est déjà au statut ${dto.status}`,
      );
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
  demoStats(actor?: ShipmentActor | null) {
    const db = demoDb();
    const scoped = scopeShipments(db.shipments, actor);
    const byStatus = Object.fromEntries(
      Object.values(ShipmentStatus).map((status) => [
        status,
        scoped.filter((s) => s.status === status).length,
      ]),
    ) as Record<ShipmentStatus, number>;

    const active = scoped.filter(
      (s) => !['DELIVERED', 'RETURNED', 'CANCELLED'].includes(s.status),
    ).length;

    const revenue = scoped
      .filter((s) => s.status !== 'CANCELLED')
      .reduce((sum, s) => sum + (s.price ?? 0), 0);

    return {
      total: scoped.length,
      active,
      delivered: byStatus.DELIVERED,
      cancelled: byStatus.CANCELLED,
      revenue: Math.round(revenue * 100) / 100,
      customers: db.customers.length,
      agencies: db.agencies.length,
      byStatus,
      byCountry: this.countByCountry(scoped),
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
    const ref = this.db
      .collection(COLLECTIONS.trackingCounters)
      .doc(String(year));

    const value = await this.db.runTransaction(async (tx) => {
      const snapshot = await tx.get(ref);
      const current = snapshot.exists
        ? Number((snapshot.data() as { value?: number }).value ?? 0)
        : 0;
      const next = current + 1;
      tx.set(ref, toPlain({ year, value: next, updatedAt: new Date() }), {
        merge: true,
      });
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
      if (!known.has(id))
        throw new NotFoundException(`Agence ${id} introuvable`);
    }
  }
}

/**
 * Clé de comparaison des noms : accents, casse et ponctuation ignorés.
 *
 * Deux fiches ne sont fusionnées que si le nom saisi rejoint exactement la
 * même personne (« Business Congo » = « business congo »), jamais sur une
 * simple ressemblance.
 */
function nameKey(value: string | null | undefined): string {
  return (value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}
