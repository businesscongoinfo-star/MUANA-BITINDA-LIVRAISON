import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PushService } from '../notifications/push.service.js';
import { deliveryAssignedAlert } from '../notifications/push-texts.js';
import { FieldValue } from 'firebase-admin/firestore';
import { phoneDigits, samePhone } from '../common/phone.js';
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
import { deliveryObstacle } from './delivery-proof.js';
import { isDemoMode } from '../common/demo-data.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { NotificationQueueService } from '../notifications/notification-queue.service.js';
import { TransitService } from './transit.service.js';
import { WhatsappNotifierService } from '../whatsapp/whatsapp-notifier.service.js';
import { notifyShipmentCreated } from './created-notifier.js';
import {
  computeOfficeIds,
  isDestinationSiteType,
  TransportMode,
} from '../common/transit.js';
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
import { shipmentActivity } from './shipment-activity.js';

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
  /**
   * Nature de l'agence de rattachement (`SiteType`) : `HEADQUARTERS`, `AGENCY`,
   * `TRANSIT_HUB`…
   *
   * Elle décide du **plafond** de visibilité : un agent affecté au siège ou à
   * un bureau international (Chine, Turquie…) ne voit pas les colis des autres
   * dépôts. Remise à `null` par défaut, elle est renseignée par le contrôleur
   * à partir de la fiche vérifiée — jamais d'un paramètre de requête.
   */
  agencyType?: string | null;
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

/**
 * Options internes d'un changement de statut — **jamais** liées depuis le corps
 * d'une requête : seul le code serveur (la passe automatique) les emploie.
 */
export type StatusUpdateOptions = {
  /**
   * `true` quand la demande vient d'une machine, personne n'a cliqué.
   *
   * Une passe automatique peut faire avancer un colis (`PENDING → CONFIRMED →
   * PICKED_UP → IN_TRANSIT → OUT_FOR_DELIVERY`) mais ne peut **pas** écrire un
   * statut final : `DELIVERED`, `RETURNED` et `CANCELLED` sont les statuts qui
   * font basculer les compteurs du tableau de bord et la caisse. Ils exigent la
   * confirmation d'une personne autorisée, au bureau, à l'arrivée du colis.
   */
  automated?: boolean;
};

type ShipmentEvent = {
  status: ShipmentStatus;
  location: string | null;
  note: string | null;
  createdAt: Date;
  createdById?: string | null;
};

/** Ligne de frais additionnel (taxes, manutention, kilos supplémentaires…). */
type ShipmentExtra = { label: string; amount: number };

/** Écriture de caisse manuelle telle qu'elle est stockée. */
type FinanceEntryRecord = {
  id: string;
  type: string;
  amount: number;
  currency: string;
  date: string;
  note?: string | null;
  agencyId?: string | null;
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
  /**
   * Nature de la marchandise (`COSMETICS`, `MEDICINES`, `FOOD`…). Facultative
   * sur les dossiers anciens ; elle décide du supplément de prix publié.
   */
  cargoCategory?: string | null;
  lengthCm: number | null;
  widthCm: number | null;
  heightCm: number | null;
  declaredValue: number | null;
  price: number | null;
  currency: string;
  paymentStatus: string;
  paymentMethod: string | null;
  /** Cumul des encaissements manuels (page Finance). */
  paidAmount?: number | null;
  paidAt?: unknown;
  paidBy?: string | null;
  /** Détail des frais additionnels ; `price` en est toujours le TOTAL. */
  extras?: ShipmentExtra[] | null;
  notes: string | null;
  senderId: string;
  recipientId: string;
  originAgencyId: string | null;
  destinationAgencyId: string | null;
  /**
   * Copies du nom des agences, gravées quand une agence est supprimée.
   *
   * Sans elles, un colis dont le bureau d'origine a été effacé n'afficherait
   * plus aucun lieu : le suivi, le reçu et la liste perdraient le nom que le
   * client a vu à l'envoi. L'API de suppression les écrit, `present()` et
   * `track()` les lisent.
   */
  originAgencyName?: string | null;
  destinationAgencyName?: string | null;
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
  /** Bureaux autorisés à voir le dossier (voir `common/transit.ts`). */
  officeIds?: string[];
  /** Bureaux de transit, dans l'ordre. */
  itinerary?: string[];
  transportMode?: string | null;
  serviceLevel?: string | null;
  containerId?: string | null;
  supplier?: string | null;
  clientRef?: string | null;
  volumeM3?: number | null;
  photoUrl?: string | null;
  availableForPickup?: boolean;
  receivedAt?: Date | null;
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
  /**
   * Bureaux concernés (`officeIds`), calculés à l'enregistrement.
   *
   * C'est ce qui rend un colis visible au bureau de transit et au bureau
   * d'arrivée même quand l'un des deux n'est pas renseigné comme agence
   * d'origine ou de destination (cas des anciens dossiers et des colis
   * enregistrés depuis un entrepôt fournisseur).
   */
  officeIds?: string[] | null;
  courierId?: string | null;
  createdById?: string | null;
};

/**
 * Rôles de pilotage : ils voient l'activité de leur périmètre, pas seulement
 * les colis qu'ils ont saisis.
 */
const MANAGEMENT_ROLES = new Set([
  'MANAGER',
  'COUNTRY_ADMIN',
  'LOGISTICS_MANAGER',
  'IMPORT_EXPORT_MANAGER',
  'DELIVERY_MANAGER',
  'FINANCE_MANAGER',
  'SALES_MANAGER',
  'WAREHOUSE_MANAGER',
]);

/**
 * Sites qui « chapeautent » le réseau : siège et bureau international.
 *
 * Un agent du siège ou du bureau de Chine n'est pas un guichet de quartier :
 * il enregistre des colis qui partent de partout. Le borner à sa seule agence
 * l'empêcherait de retrouver un dossier dès qu'aucun bureau de départ n'est
 * renseigné (cas courant d'un colis confié à un fournisseur). Ces rôles voient
 * donc tout ce que leur **pays** d'origine concerne — mais pas le réseau
 * entier : c'est le point qui manquait (un agent de Chine voyait les colis de
 * tous les pays).
 */
const UMBRELLA_SITE_TYPES = new Set(['HEADQUARTERS', 'OFFICE']);

/**
 * Ce colis entre-t-il dans le service de l'agent ?
 *
 * Un agent appartient à **un service : son agence de rattachement**. Il voit :
 *  - les colis dont cette agence est le bureau de départ ou d'arrivée ;
 *  - les colis qui transitent par elle (`officeIds`, étapes du trajet) ;
 *  - les colis qu'il a lui-même enregistrés (traçabilité, sinon il perd la
 *    fiche qu'il vient de créer).
 *
 * C'est le cloisonnement demandé : l'agence de Chine enregistre, seuls les
 * agents rattachés au service de Chine voient le dossier, et le bureau
 * destinataire le voit aussi puisqu'il doit le réceptionner.
 */
function inService(
  shipment: ScopeFields,
  actor: ShipmentActor,
): boolean {
  const agencyId = actor.agencyId;
  if (
    agencyId &&
    (shipment.originAgencyId === agencyId ||
      shipment.destinationAgencyId === agencyId ||
      (shipment.officeIds ?? []).includes(agencyId))
  ) {
    return true;
  }
  return Boolean(actor.memberId) && shipment.createdById === actor.memberId;
}

/**
 * Un site de tête (siège, bureau international) élargit le service à son pays.
 *
 * `serviceCountries` (pays de la fiche) reste une borne supérieure : on ne
 * sort jamais de ses pays de travail, même depuis le siège.
 */
function inUmbrellaService(
  shipment: ScopeFields,
  actor: ShipmentActor,
): boolean {
  const allowed = new Set(
    (actor.countries ?? []).map((code) => code.toUpperCase()),
  );
  const countries = [shipment.originCountry, shipment.destinationCountry]
    .filter((code): code is string => Boolean(code))
    .map((code) => code.toUpperCase());
  if (countries.length === 0) return false;
  // Sans pays renseigné sur la fiche, le siège ne s'élargit pas : mieux vaut
  // une liste courte qu'une fuite silencieuse.
  return countries.some((code) => allowed.has(code));
}

/**
 * Restreint les expéditions au périmètre du rôle.
 *
 * - ADMIN / SUPER_ADMIN : tout ;
 * - COUNTRY_ADMIN : son pays, en envoi ou en réception ;
 * - rôles de pilotage : leur agence si rattachés, sinon leurs pays ;
 * - COURIER / DRIVER : les colis qui leur sont affectés ;
 * - **tous les autres (agents) : leur service**, c'est-à-dire leur agence de
 *   rattachement et les colis qu'ils ont saisis. Un site de tête (siège,
 *   bureau international) élargit ce service à son pays.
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

  if (MANAGEMENT_ROLES.has(actor.role)) {
    // Un responsable rattaché à une agence (créé avec elle depuis « Agences »)
    // pilote son dépôt, pas ceux des autres : sans cette borne, il verrait
    // l'activité de tout le pays.
    if (actor.agencyId) {
      return shipments.filter((shipment) => inService(shipment, actor));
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

  // AGENT et tout rôle opérationnel non listé : son service.
  const umbrella =
    Boolean(actor.agencyType) &&
    UMBRELLA_SITE_TYPES.has((actor.agencyType ?? '').toUpperCase());

  return shipments.filter(
    (shipment) =>
      inService(shipment, actor) ||
      (umbrella && inUmbrellaService(shipment, actor)),
  );
}

/**
 * Vérifie qu'une expédition appartient au périmètre de l'appelant.
 * Lève 404 (et non 403) pour ne pas confirmer l'existence d'un colis d'autrui.
 */
/** Arrondi monétaire à deux décimales (jamais de 0.30000000000000004). */
function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Total d'un colis : prix de base **plus** la somme des frais.
 *
 * Sans frais, le prix reçu s'applique tel quel (comportement antérieur : les
 * anciens colis n'ont pas d'`extras` et gardent leur montant).
 */
function totalPrice(
  base: number | null | undefined,
  extras?: ShipmentExtra[] | null,
): number | null {
  if (base === null || base === undefined) return null;
  if (!extras || extras.length === 0) return round2(base);
  const sum = extras.reduce((total, line) => total + (line.amount ?? 0), 0);
  return round2(base + sum);
}

/** Date quelconque (Date, horodatage Firestore) → `Date`. */
function toDate(value: unknown): Date {
  if (value instanceof Date) return value;
  if (value && typeof (value as { toDate?: unknown }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate();
  }
  const date = new Date(new Date(String(value)));
  // Date illisible (doc legacy sans createdAt, valeur corrompue) : époque
  // plutôt qu'Invalid Date — `.toISOString()` lèverait un RangeError et
  // casserait toute la synthèse financière (500).
  return Number.isNaN(date.getTime()) ? new Date(0) : date;
}

function startOfDay(iso: string): Date {
  const date = new Date(`${iso}T00:00:00`);
  return Number.isNaN(date.getTime()) ? new Date(0) : date;
}

function endOfDay(iso: string): Date {
  const date = new Date(`${iso}T23:59:59.999`);
  return Number.isNaN(date.getTime()) ? new Date(8640000000000000) : date;
}

function isoDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function isoMonth(date: Date): string {
  return isoDate(date).slice(0, 7);
}

/** « Livré » exige une preuve : il se pose par la remise, jamais d'un clic. */
function refuseBareDelivery(status: ShipmentStatus): void {
  if (status !== ShipmentStatus.DELIVERED) return;
  throw new BadRequestException(
    'Un colis livré demande une preuve : ouvrez « Remettre le colis » et faites signer la personne qui le reçoit.',
  );
}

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
  /** `SiteType` : décide du caractère « tête de réseau » d'un site. */
  type?: string | null;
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
    /**
     * File de notifications et module inter-bureaux.
     *
     * Facultatifs pour ne pas casser les appels existants (tests unitaires,
     * scripts) : sans eux, le comportement de la vague 3 reste inchangé. En
     * production, `ShipmentsModule` les fournit toujours.
     */
    private readonly queue?: NotificationQueueService,
    private readonly transit?: TransitService,
    /**
     * Canal WhatsApp (vague 5). Facultatif, comme la file d'envoi : sans lui,
     * une saisie de colis fonctionne à l'identique et seul le message WhatsApp
     * manque. Un canal absent ne doit jamais bloquer le guichet.
     */
    private readonly whatsapp?: WhatsappNotifierService,
    /** Alertes sur téléphone. Facultatives, comme les autres canaux. */
    private readonly push?: PushService,
  ) {}

  private get db() {
    return this.firestore.client;
  }

  /**
   * Nature du site auquel l'appelant est rattaché (`SiteType`).
   *
   * Lue en base à partir de l'agence **de sa fiche**, jamais d'un paramètre :
   * c'est elle qui décide si son service voit tout un pays (siège, bureau
   * international) ou s'en tient à son dépôt.
   */
  private async agencyTypeFor(actor?: ShipmentActor | null): Promise<string | null> {
    if (actor?.agencyType) return actor.agencyType;
    if (!actor?.agencyId) return null;
    if (isDemoMode()) {
      const agency = demoDb().agencies.find((item) => item.id === actor.agencyId);
      return (agency as { type?: string | null } | undefined)?.type ?? null;
    }
    const agency = await readOne<{ type?: string | null }>(
      this.db,
      COLLECTIONS.agencies,
      actor.agencyId,
    ).catch(() => null);
    return agency?.type ?? null;
  }

  /** Même lecture du type de site, en mode démonstration. */
  private demoAgencyType(actor?: ShipmentActor | null): string | null {
    if (actor?.agencyType) return actor.agencyType;
    if (!actor?.agencyId) return null;
    const agency = demoDb().agencies.find((item) => item.id === actor.agencyId);
    return (agency as { type?: string | null } | undefined)?.type ?? null;
  }

  async create(dto: CreateShipmentDto, actor?: ShipmentActor | null) {
    if (isDemoMode()) {
      const created = this.demoCreate(
        dto,
        actor?.memberId ?? null,
        actor?.agencyId ?? null,
      );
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
    // Le colis part du **service** de l'agent qui l'enregistre.
    //
    // Sans cette règle, un colis saisi au guichet de Chine sans bureau de
    // départ renseigné n'entrait dans le périmètre d'aucun service : seul son
    // auteur le voyait. Il est désormais rattaché d'office à l'agence de
    // l'agent, qui devient le bureau de départ.
    const originAgencyId =
      dto.originAgencyId ?? ownAgencyOf(actor, agencies);
    this.assertAgencies(
      agencies,
      originAgencyId,
      dto.destinationAgencyId,
      ...(dto.itinerary ?? []),
    );
    this.assertRouting(agencies, {
      ...dto,
      originAgencyId: originAgencyId ?? undefined,
    });
    if (dto.courierId && !users.some((u) => u.id === dto.courierId)) {
      throw new NotFoundException(`Livreur ${dto.courierId} introuvable`);
    }

    const trackingNumber = await this.nextTrackingNumber();
    const now = new Date();
    const origin = agencies.find((a) => a.id === originAgencyId);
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
      // Un seul dossier, plusieurs bureaux concernés : le calcul est centralisé
      // dans `computeOfficeIds` pour que la liste, la fiche et la réception
      // répondent toutes la même chose.
      officeIds: computeOfficeIds({
        originAgencyId: originAgencyId ?? null,
        itinerary: dto.itinerary ?? [],
        destinationAgencyId: dto.destinationAgencyId,
      }),
      itinerary: dto.itinerary ?? [],
      transportMode: dto.transportMode ?? null,
      serviceLevel: dto.serviceLevel ?? null,
      containerId: dto.containerId ?? null,
      supplier: dto.supplier ?? null,
      clientRef: dto.clientRef ?? null,
      volumeM3: dto.volumeM3 ?? null,
      photoUrl: dto.photoUrl ?? null,
      receivedAt: dto.receivedAt ? new Date(dto.receivedAt) : null,
      availableForPickup: false,
      description: dto.description ?? null,
      quantity: dto.quantity ?? 1,
      weightKg: dto.weightKg ?? null,
      cargoCategory: dto.cargoCategory ?? null,
      lengthCm: dto.lengthCm ?? null,
      widthCm: dto.widthCm ?? null,
      heightCm: dto.heightCm ?? null,
      declaredValue: dto.declaredValue ?? null,
      // `price` reçu = prix de base quand des frais sont fournis : le total
      // est calculé ici (jamais ressaisi ni additionné deux fois).
      price: totalPrice(dto.price, dto.extras),
      currency: dto.currency ?? 'USD',
      paymentStatus: dto.paymentStatus ?? 'UNPAID',
      extras: dto.extras && dto.extras.length > 0 ? dto.extras : null,
      paymentMethod: dto.paymentMethod ?? null,
      notes: dto.notes ?? null,
      senderId: sender.id,
      recipientId: recipient.id,
      originAgencyId: originAgencyId ?? null,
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

    // Transmission automatique au bureau de destination (et aux étapes) :
    // le dossier devient lisible côté arrivée **sans double saisie**. Une
    // erreur ici est journalisée mais ne défait pas la création du colis.
    if (this.transit) {
      try {
        await this.transit.announceShipment(
          { ...record, id },
          {
            originAgencyId: originAgencyId ?? null,
            itinerary: dto.itinerary ?? [],
            destinationAgencyId: dto.destinationAgencyId,
          },
          actor,
        );
      } catch (error) {
        console.warn(
          `[interbureaux] transmission non enregistrée pour ${trackingNumber} : ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }

    // Le client est prévenu **après** l'enregistrement : une panne d'e-mail ou
    // de SMS ne doit jamais empêcher la création du colis.
    if (dto.notifyClient !== false) {
      void this.notifyCreated(id, record, { sender, recipient }, agencies);
      if (this.queue) {
        void notifyShipmentCreated({
          queue: this.queue,
          shipment: {
            id,
            trackingNumber,
            status: record.status,
            priority: record.priority,
            description: record.description,
            price: record.price,
            currency: record.currency,
            paymentStatus: record.paymentStatus,
            quantity: record.quantity,
            expectedAt: record.expectedAt,
            createdAt: record.createdAt,
            originCity: record.originCity,
            destinationCity: record.destinationCity,
            recipientName: recipient.fullName,
            recipientPhone: recipient.phone,
            senderName: sender.fullName,
            transportMode: record.transportMode ?? null,
          },
          contact: {
            fullName: recipient.fullName,
            email: recipient.email ?? null,
            phone: recipient.phone,
          },
          prefs:
            (recipient as unknown as { notificationPrefs?: { email?: boolean; sms?: boolean } })
              .notificationPrefs ?? null,
          // Sans autre adresse, le reçu PDF part déjà au destinataire : pas
          // deux e-mails pour le même colis.
          emailed: [record.ownerEmail ?? record.sender?.email ?? sender.email ?? recipient.email],
          agencyId: dto.destinationAgencyId,
          createdById: actor?.memberId ?? null,
        });
      }

      // WhatsApp : même événement que l'e-mail, journal séparé. Le client est
      // prévenu dès l'enregistrement, avec son suivi, son trajet et son poids.
      // `await` volontaire : le message est enregistré (et envoyé) avant la
      // réponse, pour que l'agent voie immédiatement son état dans le dossier.
      // `notify` absorbe ses propres erreurs : un canal en panne ne fait jamais
      // échouer la saisie.
      if (this.whatsapp) {
        await this.whatsapp
          .notify({
            shipment: {
              id,
              trackingNumber,
              status: record.status,
              description: record.description,
              weightKg: record.weightKg ?? null,
              cargoCategory: record.cargoCategory ?? null,
              quantity: record.quantity,
              price: record.price,
              currency: record.currency,
              paymentStatus: record.paymentStatus,
              expectedAt: record.expectedAt,
              createdAt: record.createdAt,
              originCity: record.originCity ?? agencies.find((a) => a.id === record.originAgencyId)?.city ?? null,
              originCountry: record.originCountry ?? null,
              destinationCity: record.destinationCity ?? agencies.find((a) => a.id === record.destinationAgencyId)?.city ?? null,
              destinationCountry: record.destinationCountry ?? null,
              transportMode: record.transportMode ?? null,
              recipientName: recipient.fullName,
              recipientPhone: recipient.phone,
            },
            event: 'RECEIVED_AT_WAREHOUSE',
            customerId: recipient.id,
            agencyId: record.originAgencyId ?? dto.destinationAgencyId ?? null,
            agencyName: agencies.find((a) => a.id === record.originAgencyId)?.name ?? null,
            actor: actor ? { memberId: actor.memberId, fullName: actor.fullName } : null,
          });
      }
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
          s.destinationAgencyId === query.agencyId ||
          (s.officeIds ?? []).includes(query.agencyId!),
      );
    }
    if (query.transportMode) {
      items = items.filter((s) => s.transportMode === query.transportMode);
    }
    if (query.containerId) {
      items = items.filter((s) => s.containerId === query.containerId);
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
    // nombre de pages seraient faux. Le type de site vient de la base : c'est
    // lui qui distingue un guichet d'un bureau international.
    items = scopeShipments(items, {
      ...(actor ?? { role: null }),
      agencyType: await this.agencyTypeFor(actor),
    });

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

  /**
   * Identifiants des expéditions du périmètre de l'appelant.
   *
   * Sans pagination : sert à borner les écrans transverses (file de
   * notifications, incidents) au **service** de l'agent, et pas seulement la
   * liste des colis.
   */
  async visibleIds(actor?: ShipmentActor | null): Promise<string[]> {
    const context: ShipmentActor = {
      ...(actor ?? { role: null }),
      agencyType: await this.agencyTypeFor(actor),
    };
    if (isDemoMode()) {
      return scopeShipments(demoDb().shipments, context).map((s) => s.id);
    }
    const items = await readAll<ShipmentDoc>(this.db, COLLECTIONS.shipments);
    return scopeShipments(items, context).map((s) => s.id);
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
    // Nom conservé quand la fiche du bureau a été supprimée : le client qui
    // suit son colis doit toujours lire le nom de l'agence de départ.
    const originName =
      origin?.name?.trim() || (shipment.originAgencyName ?? '').trim() || null;
    const destinationName =
      destination?.name?.trim() ||
      (shipment.destinationAgencyName ?? '').trim() ||
      null;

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
      originAgency: originName
        ? { name: originName, city: origin?.city ?? shipment.originCity ?? null }
        : null,
      destinationAgency: destinationName
        ? {
            name: destinationName,
            city: destination?.city ?? shipment.destinationCity ?? null,
          }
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

  /**
   * Fiche courte d'un colis scanné.
   *
   * Lecture ciblée par numéro : une tournée enchaîne des dizaines de scans,
   * relire toute la collection à chaque bip serait lent et coûteux.
   */
  async scan(trackingNumber: string, actor?: ShipmentActor | null) {
    const wanted = trackingNumber.trim().toUpperCase();
    const unknown = () =>
      new NotFoundException(`Aucun colis ${wanted.slice(0, 40)} dans votre périmètre.`);

    const shipment = isDemoMode()
      ? demoDb().shipments.find((item) => item.trackingNumber === wanted)
      : await this.db
          .collection(COLLECTIONS.shipments)
          .where('trackingNumber', '==', wanted)
          .limit(1)
          .get()
          .then((found) => {
            const doc = found.docs[0];
            return doc ? ({ ...doc.data(), id: doc.id } as unknown as ShipmentDoc & { id: string }) : undefined;
          });
    if (!shipment || scopeShipments([shipment], actor).length === 0) throw unknown();

    const view = shipment as unknown as {
      recipient?: { fullName?: string } | null;
      availableForPickup?: boolean;
      receivedAt?: unknown;
    };
    const recipient = view.recipient?.fullName
      ? view.recipient
      : isDemoMode()
        ? demoDb().customers.find((item) => item.id === shipment.recipientId)
        : await readOne<CustomerLite>(this.db, COLLECTIONS.customers, shipment.recipientId);

    return {
      id: shipment.id,
      trackingNumber: shipment.trackingNumber,
      status: shipment.status,
      quantity: shipment.quantity ?? 1,
      originCity: shipment.originCity ?? null,
      destinationCity: shipment.destinationCity ?? null,
      recipientName: recipient?.fullName ?? null,
      next: ALLOWED_TRANSITIONS[shipment.status].filter(
        (status) => !TERMINAL_STATUSES.has(status),
      ),
      deliverable: deliveryObstacle({ ...view, status: shipment.status }) === null,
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

    // Frais additionnels : `price` accompagne alors le prix de base, le total
    // est recalculé. Sans `dto.extras`, le prix envoyé s'applique tel quel
    // (mêmes règles que la création).
    if (dto.extras !== undefined) {
      const extras = dto.extras.filter(
        (line) => line.label && (line.amount ?? 0) > 0,
      );
      patch.extras = extras.length > 0 ? extras : null;
      if (dto.price !== undefined) patch.price = totalPrice(dto.price, extras);
    }

    // Changement de bureau de destination ou d'itinéraire : la visibilité est
    // recalculée et **tracée**. Un dossier ne doit jamais changer de mains en
    // silence (point 13 : « changer la destination avec traçabilité »).
    const routingChanged =
      (dto.destinationAgencyId && dto.destinationAgencyId !== existing.destinationAgencyId) ||
      dto.itinerary !== undefined;

    if (routingChanged) {
      const destinationAgencyId = dto.destinationAgencyId ?? existing.destinationAgencyId;
      const itinerary = dto.itinerary ?? existing.itinerary ?? [];
      this.assertRouting(agencies, {
        originAgencyId: dto.originAgencyId ?? existing.originAgencyId ?? undefined,
        destinationAgencyId: destinationAgencyId ?? undefined,
        itinerary,
      });
      patch.officeIds = computeOfficeIds({
        originAgencyId: dto.originAgencyId ?? existing.originAgencyId ?? null,
        itinerary,
        destinationAgencyId: destinationAgencyId ?? null,
      });
      patch.itinerary = itinerary;
    }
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

    if (dto.courierId && dto.courierId !== existing.courierId) {
      void this.push?.toMembers(
        [dto.courierId],
        deliveryAssignedAlert(id, existing.trackingNumber),
      );
    }

    if (
      dto.destinationAgencyId &&
      dto.destinationAgencyId !== existing.destinationAgencyId
    ) {
      const destination = agencies.find((a) => a.id === dto.destinationAgencyId);
      await this.appendRoutingEvent(id, existing, {
        note: `Destination modifiée : ${existing.destinationCity ?? '—'} → ${
          destination ? `${destination.city} (${destination.name})` : dto.destinationAgencyId
        }`,
        agencyId: dto.destinationAgencyId,
        actor,
      });

      if (this.transit) {
        try {
          await this.transit.announceShipment(
            { ...existing, ...(patch as object), id } as never,
            {
              originAgencyId: existing.originAgencyId,
              itinerary: (patch.itinerary as string[]) ?? existing.itinerary ?? [],
              destinationAgencyId: dto.destinationAgencyId,
            },
            actor,
          );
        } catch {
          // La trace de l'événement suffit : la transmission reste rejouable.
        }
      }
    }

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
    opts?: StatusUpdateOptions,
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

    // Un statut final se **confirme** : il clôt le dossier, fait basculer les
    // compteurs du tableau de bord et encaisse le solde. Personne ne doit voir
    // un colis « livré » tout seul trois jours après un dépôt, sinon le service
    // croit distribuée une marchandise qui dort encore dans un sac. La passe
    // automatique s'arrête donc à `OUT_FOR_DELIVERY` ; la suite appartient au
    // personnel autorisé, au bureau, à l'arrivée réelle du colis.
    if (opts?.automated && TERMINAL_STATUSES.has(dto.status)) {
      throw new ForbiddenException(
        `Le statut ${dto.status} ne peut pas être posé automatiquement : ` +
          `confirmez-le depuis l'écran du colis après réception physique.`,
      );
    }

    refuseBareDelivery(dto.status);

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
    void this.push?.parcel(shipment, dto.status);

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
    const scoped = scopeShipments(shipments, {
      ...(actor ?? { role: null }),
      agencyType: await this.agencyTypeFor(actor),
    });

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
      ...shipmentActivity(scoped),
    };
  }

  /**
   * Synthèse financière : encaissements, impayés, séries journalières et
   * mensuelles, ventilation par agence et historique détaillé.
   *
   * - **Portée** : mêmes règles que le tableau de bord — un agent ne lit pas
   *   le chiffre d'affaires des autres bureaux.
   * - **Devise** : montants agrégés dans UNE devise choisie (`currency`,
   *   USD par défaut) ; les autres sont listées à part (`otherCurrencies`)
   *   plutôt qu'additionnées.
   * - **Période** : `from`/`to` en `YYYY-MM-DD` (jours inclus).
   * - **Agence** : `agencyId` filtre sur l'agence d'**origine** — celle qui
   *   enregistre le colis et encaisse.
   * - Les colis annulés sont exclus des agrégats.
   */
  async finance(
    query: { from?: string; to?: string; agencyId?: string; currency?: string },
    actor?: ShipmentActor | null,
  ) {
    const currency = (query.currency ?? 'USD').toUpperCase();
    const from = query.from ? startOfDay(query.from) : null;
    const to = query.to ? endOfDay(query.to) : null;

    if (isDemoMode()) {
      return {
        range: { from: query.from ?? null, to: query.to ?? null },
        currency,
        totals: {
          parcels: 0,
          paid: 0,
          unpaid: 0,
          partiallyPaid: 0,
          revenue: 0,
          outstanding: 0,
          otherCurrencies: [] as { currency: string; parcels: number }[],
          manualRevenue: 0,
          expenses: 0,
          entryCount: 0,
        },
        entries: [] as {
          id: string;
          type: string;
          amount: number;
          currency: string;
          date: string;
          note: string | null;
          agencyId: string | null;
          agency: string | null;
        }[],
        daily: [] as { key: string; parcels: number; paid: number; revenue: number }[],
        monthly: [] as { key: string; parcels: number; paid: number; revenue: number }[],
        agencies: [] as {
          agencyId: string;
          name: string;
          parcels: number;
          paid: number;
          revenue: number;
        }[],
        rows: [] as Record<string, unknown>[],
      };
    }

    const db = this.db;
    const [shipments, agencies, entries] = await Promise.all([
      readAll<ShipmentDoc>(db, COLLECTIONS.shipments),
      readAll<AgencyLite>(db, COLLECTIONS.agencies),
      readAll<FinanceEntryRecord>(db, COLLECTIONS.financeEntries),
    ]);

    const scoped = scopeShipments(shipments, {
      ...(actor ?? { role: null }),
      agencyType: await this.agencyTypeFor(actor),
    });

    const inWindow = scoped.filter((shipment) => {
      if (shipment.status === ShipmentStatus.CANCELLED) return false;
      const created = toDate(shipment.createdAt);
      if (from && created < from) return false;
      if (to && created > to) return false;
      if (query.agencyId && shipment.originAgencyId !== query.agencyId) {
        return false;
      }
      return true;
    });

    const isPaid = (shipment: ShipmentDoc) => shipment.paymentStatus === 'PAID';
    const inCurrency = inWindow.filter(
      (shipment) => (shipment.currency || 'USD').toUpperCase() === currency,
    );
    const sum = (rows: ShipmentDoc[], predicate: (row: ShipmentDoc) => boolean) =>
      round2(
        rows.filter(predicate).reduce((total, row) => total + (row.price ?? 0), 0),
      );

    // Écritures de caisse manuelles dans le périmètre (devise + dates +
    // agence). Sans filtre agence, toutes les écritures comptent.
    const fromStr = query.from ?? '0000-01-01';
    const toStr = query.to ?? '9999-12-31';
    const scopedEntries = entries.filter((entry) => {
      if ((entry.currency || '').toUpperCase() !== currency) return false;
      if ((entry.date ?? '') < fromStr || (entry.date ?? '') > toStr) {
        return false;
      }
      if (query.agencyId && (entry.agencyId ?? '') !== query.agencyId) {
        return false;
      }
      return true;
    });
    const manualRevenue = round2(
      scopedEntries
        .filter((entry) => entry.type === 'RECETTE')
        .reduce((total, entry) => total + Number(entry.amount ?? 0), 0),
    );
    const expenses = round2(
      scopedEntries
        .filter((entry) => entry.type === 'DEPENSE')
        .reduce((total, entry) => total + Number(entry.amount ?? 0), 0),
    );

    const otherCurrencies = [
      ...inWindow.reduce((map, shipment) => {
        const code = (shipment.currency || 'USD').toUpperCase();
        if (code !== currency) map.set(code, (map.get(code) ?? 0) + 1);
        return map;
      }, new Map<string, number>()),
    ].map(([code, parcels]) => ({ currency: code, parcels }));

    type Bucket = { key: string; parcels: number; paid: number; revenue: number };
    const bucket = (keyOf: (shipment: ShipmentDoc) => string): Bucket[] => {
      const map = new Map<string, Bucket>();
      for (const shipment of inCurrency) {
        const key = keyOf(shipment);
        const row = map.get(key) ?? { key, parcels: 0, paid: 0, revenue: 0 };
        row.parcels += 1;
        if (isPaid(shipment)) {
          row.paid += 1;
          row.revenue = round2(row.revenue + (shipment.price ?? 0));
        }
        map.set(key, row);
      }
      return [...map.values()];
    };

    const daily = bucket((shipment) => isoDate(toDate(shipment.createdAt))).sort(
      (a, b) => a.key.localeCompare(b.key),
    );
    const monthly = bucket((shipment) => isoMonth(toDate(shipment.createdAt))).sort(
      (a, b) => a.key.localeCompare(b.key),
    );

    const agencyNames = new Map(agencies.map((agency) => [agency.id, agency.name]));
    const byAgency = bucket((shipment) => shipment.originAgencyId ?? '—')
      .map((row) => ({
        agencyId: row.key,
        name:
          row.key === '—'
            ? 'Agence inconnue'
            : (agencyNames.get(row.key) ?? 'Agence supprimée'),
        parcels: row.parcels,
        paid: row.paid,
        revenue: row.revenue,
      }))
      .sort((a, b) => b.revenue - a.revenue);

    const rows = inWindow.slice(0, 200).map((shipment) => ({
      id: shipment.id,
      trackingNumber: shipment.trackingNumber,
      createdAt: toDate(shipment.createdAt).toISOString(),
      agency:
        (shipment.originAgencyId && agencyNames.get(shipment.originAgencyId)) ||
        shipment.originAgencyName ||
        '—',
      price: shipment.price,
      currency: shipment.currency,
      paymentStatus: shipment.paymentStatus,
      status: shipment.status,
    }));

    const entryRows = [...scopedEntries]
      .sort(
        (a, b) =>
          (b.date ?? '').localeCompare(a.date ?? '') ||
          String(b.id).localeCompare(String(a.id)),
      )
      .slice(0, 100)
      .map((entry) => ({
        id: entry.id,
        type: entry.type,
        amount: Number(entry.amount ?? 0),
        currency: (entry.currency || '').toUpperCase(),
        date: entry.date ?? '',
        note: entry.note ?? null,
        agencyId: entry.agencyId ?? null,
        agency: entry.agencyId
          ? (agencyNames.get(entry.agencyId) ?? null)
          : null,
      }));

    return {
      range: { from: query.from ?? null, to: query.to ?? null },
      currency,
      totals: {
        parcels: inWindow.length,
        paid: inCurrency.filter(isPaid).length,
        unpaid: inCurrency.filter((row) => row.paymentStatus === 'UNPAID').length,
        partiallyPaid: inCurrency.filter(
          (row) => row.paymentStatus === 'PARTIALLY_PAID',
        ).length,
        revenue: sum(inCurrency, isPaid),
        outstanding: sum(inCurrency, (row) => !isPaid(row)),
        otherCurrencies,
        manualRevenue,
        expenses,
        entryCount: scopedEntries.length,
      },
      daily,
      monthly,
      agencies: byAgency,
      rows,
      entries: entryRows,
    };
  }

  /** Livreurs disponibles pour l'affectation d'une expédition. */
  /**
   * Livreurs disponibles pour l'affectation.
   *
   * Avec un acteur, la liste est bornée à son service : un agent de Chine
   * n'affecte pas un livreur de Pointe-Noire, et ne découvre pas l'annuaire
   * des autres dépôts. Sans acteur (appels internes), la liste reste complète.
   */
  async couriers(actor?: ShipmentActor | null) {
    if (isDemoMode()) return this.demoCouriers(actor);

    const users = await readAll<{
      role: string;
      isActive: boolean;
      fullName: string;
      phone: string | null;
      agencyId: string | null;
    }>(this.db, COLLECTIONS.users);

    const scoped =
      actor?.agencyId && actor.role !== 'ADMIN' && actor.role !== 'SUPER_ADMIN'
        ? users.filter((user) => user.agencyId === actor.agencyId)
        : users;

    return scoped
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
    /**
     * Agence d'un colis : la fiche quand elle existe, sinon le nom conservé.
     *
     * Un bureau supprimé renvoie `{ id: null, name, city }` : l'écran affiche
     * le nom d'origine, le lien vers la fiche disparaît (elle n'existe plus).
     */
    const agency = (id: string | null, savedName?: string | null, city?: string | null) => {
      const found = id ? lookups?.agencyMap.get(id) : undefined;
      if (found) {
        return {
          id: found.id,
          code: found.code,
          name: found.name,
          city: found.city,
        };
      }
      const name = (savedName ?? '').trim();
      if (!name) return null;
      return { id: null, code: null, name, city: (city ?? '').trim() || null };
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
      originAgency: agency(
        shipment.originAgencyId,
        shipment.originAgencyName,
        shipment.originCity,
      ),
      destinationAgency: agency(
        shipment.destinationAgencyId,
        shipment.destinationAgencyName,
        shipment.destinationCity,
      ),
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

    // Étapes d'itinéraire et file de notifications : la fiche colis devient le
    // dossier complet (chronologie unique, état de chaque bureau).
    const [stops, queued] = await Promise.all([
      this.transit ? this.transit.stopsOf(shipment.id) : Promise.resolve([]),
      this.queue ? this.queue.listForShipment(shipment.id) : Promise.resolve([]),
    ]);

    return {
      ...view,
      stops,
      notifications: queued,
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
   * Inscrit un changement de destination dans la chronologie du colis.
   *
   * L'historique ne s'efface pas : on **ajoute** l'événement, avec l'auteur et
   * le bureau concerné. C'est la « traçabilité » exigée pour un changement de
   * destination décidé par le Super Admin.
   */
  private async appendRoutingEvent(
    id: string,
    existing: ShipmentDoc,
    entry: { note: string; agencyId: string; actor?: ShipmentActor | null },
  ): Promise<void> {
    const now = new Date();
    try {
      await patchOne(this.db, COLLECTIONS.shipments, id, {
        events: FieldValue.arrayUnion({
          status: existing.status,
          event: 'DESTINATION_CHANGED',
          location: null,
          note: entry.note,
          agencyId: entry.agencyId,
          createdById: entry.actor?.memberId ?? null,
          actorName: entry.actor?.fullName ?? null,
          attachments: [],
          createdAt: now,
        }),
        updatedAt: now,
      });
    } catch {
      // Best-effort : la modification elle-même est déjà enregistrée.
    }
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
    // Les fiches elles-mêmes : un client créé au guichet pendant la saisie est
    // absent des listes lues avant, et ne recevait alors aucun message.
    { sender, recipient }: { sender: CustomerLite; recipient: CustomerLite },
    agencies: (AgencyLite & { id: string })[],
  ): Promise<void> {
    try {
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
          // Le destinataire est prévenu par la file ; ici, c'est l'expéditeur.
          ...(this.queue
            ? {
                smsTo:
                  sender && !samePhone(sender.phone, recipient.phone)
                    ? { fullName: sender.fullName, email: null, phone: sender.phone }
                    : null,
              }
            : {}),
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

      // WhatsApp d'abord (vague 5) : indépendant du SMTP et du fournisseur
      // SMS, il fonctionne même en démonstration sans e-mail configuré.
      await this.whatsapp?.notify({
        shipment: {
          id: shipment.id,
          trackingNumber: shipment.trackingNumber,
          status: shipment.status,
          description: shipment.description,
          quantity: shipment.quantity,
          price: shipment.price,
          currency: shipment.currency,
          paymentStatus: shipment.paymentStatus,
          expectedAt: shipment.expectedAt,
          createdAt: shipment.createdAt,
          originCity: shipment.originCity,
          destinationCity: shipment.destinationCity,
          transportMode: (shipment as unknown as { transportMode?: string | null })
            .transportMode ?? null,
          recipientName: recipient.fullName,
          recipientPhone: recipient.phone,
        },
        event: 'RECEIVED_AT_WAREHOUSE',
        customerId: null,
        agencyId:
          (created as unknown as { originAgencyId?: string | null }).originAgencyId ??
          (created as unknown as { destinationAgencyId?: string | null })
            .destinationAgencyId ??
          null,
      });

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
          s.destinationAgencyId === query.agencyId ||
          (s.officeIds ?? []).includes(query.agencyId!),
      );
    }
    if (query.transportMode) {
      items = items.filter((s) => s.transportMode === query.transportMode);
    }
    if (query.containerId) {
      items = items.filter((s) => s.containerId === query.containerId);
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

    items = scopeShipments(items, {
      ...(actor ?? { role: null }),
      agencyType: this.demoAgencyType(actor),
    });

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

  private demoCreate(
    dto: CreateShipmentDto,
    memberId: string | null = null,
    ownAgencyId: string | null = null,
  ) {
    const db = demoDb();
    // Même règle qu'en production : le colis part du service de l'agent.
    const originAgencyId =
      dto.originAgencyId ?? ownAgencyOf({ role: null, agencyId: ownAgencyId }, db.agencies) ?? null;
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
    // Mêmes règles qu'en production : sans bureau de destination, le colis
    // n'arriverait chez personne. Le mode démonstration ne tolère pas ce que
    // l'API refuse.
    this.assertRouting(db.agencies as unknown as AgencyLite[], {
      originAgencyId: originAgencyId ?? undefined,
      destinationAgencyId: dto.destinationAgencyId,
      itinerary: dto.itinerary ?? [],
    });

    const now = new Date();
    const origin = db.agencies.find((a) => a.id === originAgencyId);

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
      cargoCategory: dto.cargoCategory ?? null,
      lengthCm: dto.lengthCm ?? null,
      widthCm: dto.widthCm ?? null,
      heightCm: dto.heightCm ?? null,
      declaredValue: dto.declaredValue ?? null,
      price: dto.price ?? null,
      currency: dto.currency ?? 'USD',
      paymentStatus: dto.paymentStatus ?? 'UNPAID',
      paymentMethod: dto.paymentMethod ?? null,
      notes: dto.notes ?? null,
      originAgencyId: originAgencyId ?? null,
      destinationAgencyId: dto.destinationAgencyId ?? null,
      officeIds: computeOfficeIds({
        originAgencyId: originAgencyId ?? null,
        itinerary: dto.itinerary ?? [],
        destinationAgencyId: dto.destinationAgencyId ?? null,
      }),
      itinerary: dto.itinerary ?? [],
      transportMode: dto.transportMode ?? null,
      serviceLevel: dto.serviceLevel ?? null,
      containerId: dto.containerId ?? null,
      supplier: dto.supplier ?? null,
      clientRef: dto.clientRef ?? null,
      volumeM3: dto.volumeM3 ?? null,
      photoUrl: dto.photoUrl ?? null,
      availableForPickup: false,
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

    // Même inscription dans la file qu'en production : le mode démonstration
    // sert à vérifier les parcours avant la mise en service.
    if (this.queue && dto.notifyClient !== false) {
      const recipientCustomer = db.customers.find((c) => c.id === record.recipientId);
      const destination = db.agencies.find((a) => a.id === dto.destinationAgencyId);
      void notifyShipmentCreated({
        queue: this.queue,
        shipment: {
          id: record.id,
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
          originCity: record.originCity,
          destinationCity: record.destinationCity,
          recipientName: recipientCustomer?.fullName ?? 'Client',
          recipientPhone: recipientCustomer?.phone ?? '',
          senderName: '—',
          transportMode: record.transportMode ?? null,
        },
        contact: {
          fullName: recipientCustomer?.fullName ?? 'Client',
          email: recipientCustomer?.email ?? null,
          phone: recipientCustomer?.phone ?? '',
        },
        prefs:
          (recipientCustomer as unknown as { notificationPrefs?: { email?: boolean; sms?: boolean } })
            ?.notificationPrefs ?? null,
        agencyId: destination?.id ?? null,
        createdById: memberId,
      });
    }

    if (this.transit) {
      void this.transit
        .announceShipment(
          record as never,
          {
            originAgencyId: dto.originAgencyId ?? null,
            itinerary: dto.itinerary ?? [],
            destinationAgencyId: dto.destinationAgencyId ?? null,
          },
          memberId ? ({ memberId } as ShipmentActor) : null,
        )
        .catch(() => undefined);
    }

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

    refuseBareDelivery(dto.status);

    const now = new Date();
    record.status = dto.status;
    record.updatedAt = now;
    if (dto.status === ShipmentStatus.PICKED_UP) record.pickedUpAt = now;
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
    const scoped = scopeShipments(db.shipments, {
      ...(actor ?? { role: null }),
      agencyType: this.demoAgencyType(actor),
    });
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
      ...shipmentActivity(scoped),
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
  demoCouriers(actor?: ShipmentActor | null) {
    const couriers = demoDb().users.filter((user) => user.role === 'COURIER');
    if (!actor?.agencyId || actor.role === 'ADMIN' || actor.role === 'SUPER_ADMIN') {
      return couriers;
    }
    return couriers.filter((user) => user.agencyId === actor.agencyId);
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

  /**
   * Contrôle du routage international.
   *
   * Trois règles, toutes demandées par la vague 4 :
   *  1. le bureau de destination est **obligatoire** (sinon le colis
   *     n'apparaît chez personne et le client n'a pas d'interlocuteur) ;
   *  2. la destination n'est pas un simple centre de transit ;
   *  3. l'itinéraire ne repasse pas par le départ ni par l'arrivée, et le
   *     départ n'est pas aussi l'arrivée.
   */
  private assertRouting(
    agencies: AgencyLite[],
    dto: {
      originAgencyId?: string;
      destinationAgencyId?: string;
      itinerary?: string[];
    },
  ): void {
    if (!dto.destinationAgencyId) {
      throw new BadRequestException(
        'Choisissez le bureau de destination : c\'est lui qui recevra le colis ' +
          'et le remettra au client.',
      );
    }

    const destination = agencies.find((a) => a.id === dto.destinationAgencyId);
    if (
      destination &&
      !isDestinationSiteType((destination as { type?: string | null }).type ?? null)
    ) {
      throw new BadRequestException(
        `${destination.name} est un centre de transit : il ne peut pas être la ` +
          'destination finale d\'un colis. Choisissez le bureau qui remettra le colis au client.',
      );
    }

    const itinerary = dto.itinerary ?? [];
    if (new Set(itinerary).size !== itinerary.length) {
      throw new BadRequestException(
        'Un même bureau apparaît deux fois dans l\'itinéraire.',
      );
    }
    if (dto.originAgencyId && itinerary.includes(dto.originAgencyId)) {
      throw new BadRequestException(
        'L\'itinéraire ne doit pas repasser par le bureau de départ.',
      );
    }
    if (itinerary.includes(dto.destinationAgencyId)) {
      throw new BadRequestException(
        'L\'itinéraire ne doit pas contenir le bureau de destination : ' +
          'il en est le terme.',
      );
    }
    if (dto.originAgencyId && dto.originAgencyId === dto.destinationAgencyId) {
      throw new BadRequestException(
        'Le bureau de départ et le bureau de destination sont identiques.',
      );
    }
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
 * Agence de l'agent, telle qu'elle doit être portée par le colis qu'il saisit.
 *
 * Rend `undefined` quand l'agent n'est rattaché à rien (direction, compte de
 * support) : dans ce cas le colis reste « hors réseau » comme avant, on
 * n'invente pas un bureau de départ.
 */
export function ownAgencyOf(
  actor: ShipmentActor | null | undefined,
  agencies: { id: string }[],
): string | undefined {
  const id = actor?.agencyId ?? null;
  if (!id) return undefined;
  return agencies.some((agency) => agency.id === id) ? id : undefined;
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
