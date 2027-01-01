import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PushService } from '../notifications/push.service.js';
import { deliveryAssignedAlert } from '../notifications/push-texts.js';
import { FieldValue } from 'firebase-admin/firestore';
import { FirestoreService } from '../firebase/firestore.service.js';
import { COLLECTIONS, searchKey, toPlain } from '../firebase/firestore.helpers.js';
import { newId, patchOne, readAll, readOne } from '../firebase/firestore.utils.js';
import { isDemoMode } from '../common/demo-data.js';
import { demoDb, newId as demoNewId } from '../common/demo-store.js';
import { paginated, parsePagination } from '../common/utils.js';
import {
  computeOfficeIds,
  recipientOfficesToNotify,
  visibleToOffice,
  bucketsFor,
  officeRole,
  stopFor,
  OFFICE_BUCKETS,
  BUCKET_LABELS,
  type OfficeBucket,
  type StopStatus,
} from '../common/transit.js';
import {
  deliveryObstacle,
  isRealSignature,
  proofForClient,
  type DeliveryProof,
} from './delivery-proof.js';
import { IncidentStatus, QueueStatus, ShipmentStatus } from '../common/enums.js';
import { NotificationQueueService } from '../notifications/notification-queue.service.js';
import { WhatsappNotifierService } from '../whatsapp/whatsapp-notifier.service.js';
import type { WhatsappShipment } from '../whatsapp/whatsapp.js';
import type { EventShipment } from '../notifications/event-templates.js';
import {
  assertShipmentInScope,
  scopeShipments,
  type ShipmentActor,
} from './shipments.service.js';
import type {
  AttachShipmentsDto,
  ConfirmPickupDto,
  CreateContainerDto,
  CreateIncidentDto,
  ListIncidentsQueryDto,
  MarkDepartedDto,
  MarkInboxReadDto,
  OfficeBoardQueryDto,
  ReceiveShipmentDto,
  TransferShipmentDto,
  UpdateContainerDto,
  UpdateIncidentDto,
} from './interoffice.dto.js';

/**
 * Module inter-bureaux : itinéraires, réceptions physiques, transferts,
 * boîte de réception des bureaux, incidents et conteneurs.
 *
 * Toutes les décisions se prennent ici, côté serveur. L'écran ne fait
 * qu'afficher ce que le service autorise : un agent ne peut pas « réceptionner »
 * un colis d'un autre bureau en modifiant une requête.
 */

/** Preuves du mode démonstration : en mémoire, comme le reste. */
const demoProofs = new Map<string, DeliveryProof>();

function refuseIf(obstacle: string | null): void {
  if (obstacle) throw new ConflictException(obstacle);
}

type ShipmentLite = {
  id: string;
  trackingNumber: string;
  status: ShipmentStatus | string;
  priority?: string;
  description?: string | null;
  quantity?: number;
  weightKg?: number | null;
  volumeM3?: number | null;
  price?: number | null;
  currency?: string;
  paymentStatus?: string;
  expectedAt?: Date | null;
  createdAt: Date;
  originCountry: string;
  destinationCountry: string;
  originCity?: string | null;
  destinationCity?: string | null;
  originAgencyId?: string | null;
  destinationAgencyId?: string | null;
  officeIds?: string[] | null;
  itinerary?: string[] | null;
  containerId?: string | null;
  courierId?: string | null;
  createdById?: string | null;
  recipientId?: string;
  senderId?: string;
  recipient?: { fullName?: string; email?: string | null; phone?: string } | null;
  sender?: { fullName?: string; email?: string | null; phone?: string } | null;
  events?: Record<string, unknown>[];
  transportMode?: string | null;
  serviceLevel?: string | null;
  availableForPickup?: boolean;
};

export type Stop = {
  id: string;
  shipmentId: string;
  trackingNumber: string;
  agencyId: string;
  /** Position dans l'itinéraire : 0 = départ. */
  position: number;
  status: StopStatus;
  announcedAt: Date;
  departedAt?: Date | null;
  receivedAt?: Date | null;
  receivedById?: string | null;
  receivedByName?: string | null;
  weightKg?: number | null;
  condition?: string | null;
  photoUrls?: string[];
  note?: string | null;
  createdAt: Date;
  updatedAt: Date;
};

type InboxMessage = {
  id: string;
  agencyId: string;
  shipmentId: string;
  trackingNumber: string;
  kind: 'NEW_SHIPMENT' | 'TRANSFER' | 'RECEIVED' | 'INCIDENT';
  title: string;
  body: string | null;
  readAt: Date | null;
  createdAt: Date;
};

type Incident = {
  id: string;
  shipmentId: string | null;
  trackingNumber: string | null;
  agencyId: string | null;
  type: string;
  severity: string;
  status: string;
  description: string;
  photoUrls: string[];
  resolution: string | null;
  openedById: string | null;
  openedByName: string | null;
  createdAt: Date;
  updatedAt: Date;
};

type Container = {
  id: string;
  number: string;
  sealNumber: string | null;
  billOfLading: string | null;
  transportMode: string;
  departurePort: string | null;
  arrivalPort: string | null;
  originAgencyId: string | null;
  destinationAgencyId: string | null;
  departureAt: Date | null;
  arrivalAt: Date | null;
  carrier: string | null;
  notes: string | null;
  status: string;
  createdAt: Date;
  updatedAt: Date;
  createdById?: string | null;
};

@Injectable()
export class TransitService {
  private readonly logger = new Logger('TransitService');
  /** Magasin de démonstration des objets absents du magasin en mémoire. */
  private readonly demoStops: Stop[] = [];
  private readonly demoInbox: InboxMessage[] = [];
  private readonly demoIncidents: Incident[] = [];
  private readonly demoContainers: Container[] = [];

  constructor(
    private readonly firestore: FirestoreService,
    private readonly queue: NotificationQueueService,
    /**
     * Canal WhatsApp (vague 5). Injecté ici pour que chaque étape du transit
     * prévienne le client **sans** que ce service connaisse Meta : le repli
     * `?` couvre les tests unitaires qui construisent `TransitService` à la
     * main, et un canal absent ne doit jamais empêcher une réception.
     */
    private readonly whatsapp?: WhatsappNotifierService,
    /** Alertes sur téléphone. Facultatives, comme WhatsApp. */
    private readonly push?: PushService,
  ) {}

  private get db() {
    return this.firestore.client;
  }

  // -------------------------------------------------------------------------
  // Mise en place de l'itinéraire à la création
  // -------------------------------------------------------------------------

  /**
   * Crée les étapes du colis et prévient les bureaux concernés.
   *
   * Appelée **après** l'écriture du colis : une erreur ici ne doit pas annuler
   * un enregistrement déjà validé (le colis existerait sans son itinéraire),
   * elle est journalisée et rejouable par « Prévenir les bureaux ».
   */
  async announceShipment(
    shipment: ShipmentLite,
    offices: { originAgencyId?: string | null; itinerary?: string[]; destinationAgencyId?: string | null },
    actor?: ShipmentActor | null,
  ): Promise<{ stops: Stop[]; inbox: InboxMessage[] }> {
    const ordered = computeOfficeIds({
      originAgencyId: offices.originAgencyId,
      itinerary: offices.itinerary,
      destinationAgencyId: offices.destinationAgencyId,
    });

    const existing = await this.stopsFor(shipment.id);
    const created: Stop[] = [];
    const now = new Date();

    for (const [position, agencyId] of ordered.entries()) {
      const already = existing.find((stop) => stop.agencyId === agencyId);
      if (already) {
        created.push(already);
        continue;
      }

      const stop: Stop = {
        id: newId(),
        shipmentId: shipment.id,
        trackingNumber: shipment.trackingNumber,
        agencyId,
        position,
        // Le bureau de départ connaît déjà le colis : son étape est « annoncée »
        // comme les autres, seule la confirmation physique la fera avancer.
        status: 'ANNOUNCED',
        announcedAt: now,
        departedAt: null,
        receivedAt: null,
        receivedById: null,
        receivedByName: null,
        weightKg: null,
        condition: null,
        photoUrls: [],
        note: null,
        createdAt: now,
        updatedAt: now,
      };

      await this.saveStop(stop);
      created.push(stop);
    }

    // Message interne aux bureaux d'arrivée et de transit (jamais au départ).
    const inbox: InboxMessage[] = [];
    for (const agencyId of recipientOfficesToNotify({
      originAgencyId: offices.originAgencyId,
      itinerary: offices.itinerary,
      destinationAgencyId: offices.destinationAgencyId,
    })) {
      const message: InboxMessage = {
        id: newId(),
        agencyId,
        shipmentId: shipment.id,
        trackingNumber: shipment.trackingNumber,
        kind: 'NEW_SHIPMENT',
        title: `Nouvelle expédition ${shipment.trackingNumber}`,
        body: `${shipment.originCity ?? '—'} → ${shipment.destinationCity ?? '—'} · ${
          shipment.description ?? 'colis'
        }`,
        readAt: null,
        createdAt: now,
      };
      await this.saveInbox(message);
      inbox.push(message);
    }

    return { stops: created, inbox };
  }

  // -------------------------------------------------------------------------
  // Tableau de bord d'un bureau (9 rubriques)
  // -------------------------------------------------------------------------

  /**
   * Rubriques, filtres et compteurs du bureau.
   *
   * Un bureau ne voit que ses dossiers (`officeIds`), et le périmètre du rôle
   * s'applique en plus : un agent de Pointe-Noire ne lit pas les colis de
   * Brazzaville même si les deux dépendent du même pays.
   */
  async officeBoard(query: OfficeBoardQueryDto, actor?: ShipmentActor | null) {
    const today = new Date();
    const shipments = await this.shipmentsVisibleTo(actor);
    const stops = await this.allStops();
    const incidents = await this.allIncidents();

    const agencyId = query.agencyId ?? actor?.agencyId ?? null;
    const stopMap = new Map<string, Stop[]>();
    for (const stop of stops) {
      const list = stopMap.get(stop.shipmentId) ?? [];
      list.push(stop);
      stopMap.set(stop.shipmentId, list);
    }

    const incidentShipments = new Set(
      incidents
        .filter((incident) => incident.status !== IncidentStatus.RESOLVED && incident.status !== IncidentStatus.REJECTED)
        .map((incident) => incident.shipmentId)
        .filter((id): id is string => Boolean(id)),
    );

    const decorated = shipments.map((shipment) => {
      const shipmentStops = (stopMap.get(shipment.id) ?? []).sort(
        (a, b) => a.position - b.position,
      );
      const buckets = bucketsFor(
        { ...shipment, stops: shipmentStops, hasIncident: incidentShipments.has(shipment.id) },
        agencyId,
      );
      return { shipment, stops: shipmentStops, buckets };
    });

    // Un bureau ne voit **que** ses dossiers : sans cette borne, une recherche
    // par numéro de suivi révélerait un colis qui ne le concerne pas.
    let items = decorated.filter((item) => item.buckets.length > 0);

    if (query.bucket && query.bucket !== 'ALL') {
      const wanted = query.bucket.split(',').map((value) => value.trim());
      items = items.filter((item) =>
        item.buckets.some((bucket) => wanted.includes(bucket)),
      );
    }
    if (query.originAgencyId) {
      items = items.filter(
        (item) =>
          item.shipment.originAgencyId === query.originAgencyId ||
          (item.shipment.itinerary ?? []).includes(query.originAgencyId!),
      );
    }
    if (query.destinationAgencyId) {
      items = items.filter(
        (item) => item.shipment.destinationAgencyId === query.destinationAgencyId,
      );
    }
    if (query.originCity) {
      const city = query.originCity.toLowerCase();
      items = items.filter((item) =>
        (item.shipment.originCity ?? '').toLowerCase().includes(city),
      );
    }
    if (query.destinationCity) {
      const city = query.destinationCity.toLowerCase();
      items = items.filter((item) =>
        (item.shipment.destinationCity ?? '').toLowerCase().includes(city),
      );
    }
    if (query.originCountry) {
      const code = query.originCountry.toUpperCase();
      items = items.filter((item) => item.shipment.originCountry === code);
    }
    if (query.destinationCountry) {
      const code = query.destinationCountry.toUpperCase();
      items = items.filter((item) => item.shipment.destinationCountry === code);
    }
    if (query.transportMode) {
      items = items.filter((item) => item.shipment.transportMode === query.transportMode);
    }
    if (query.search) {
      const needle = query.search.trim().toLowerCase();
      items = items.filter(
        (item) =>
          item.shipment.trackingNumber.toLowerCase().includes(needle) ||
          (item.shipment.description ?? '').toLowerCase().includes(needle) ||
          (item.shipment.recipient?.fullName ?? '').toLowerCase().includes(needle),
      );
    }
    if (query.createdFrom) {
      const from = new Date(query.createdFrom).getTime();
      items = items.filter(
        (item) => new Date(item.shipment.createdAt).getTime() >= from,
      );
    }
    if (query.createdTo) {
      const to = new Date(query.createdTo).getTime();
      items = items.filter((item) => new Date(item.shipment.createdAt).getTime() <= to);
    }
    if (query.etaFrom) {
      const from = new Date(query.etaFrom).getTime();
      items = items.filter(
        (item) => item.shipment.expectedAt && new Date(item.shipment.expectedAt).getTime() >= from,
      );
    }
    if (query.etaTo) {
      const to = new Date(query.etaTo).getTime();
      items = items.filter(
        (item) => item.shipment.expectedAt && new Date(item.shipment.expectedAt).getTime() <= to,
      );
    }

    const asc = query.order === 'asc';
    items.sort(
      (a, b) =>
        (new Date(a.shipment.createdAt).getTime() -
          new Date(b.shipment.createdAt).getTime()) *
        (asc ? 1 : -1),
    );

    const { page, pageSize } = parsePagination(
      query.page?.toString(),
      query.pageSize?.toString(),
    );
    const total = items.length;
    const start = (page - 1) * pageSize;

    const counts = OFFICE_BUCKETS.reduce(
      (acc, bucket) => {
        acc[bucket] = decorated.filter((item) => item.buckets.includes(bucket)).length;
        return acc;
      },
      {} as Record<OfficeBucket, number>,
    );

    return {
      ...paginated(
        items.slice(start, start + pageSize).map((item) => ({
          ...item.shipment,
          stops: item.stops,
          buckets: item.buckets,
          officeRole: officeRole(item.shipment, agencyId),
          overdue: Boolean(
            item.shipment.expectedAt &&
              new Date(item.shipment.expectedAt).getTime() < today.getTime() &&
              item.shipment.status !== 'DELIVERED',
          ),
        })),
        total,
        page,
        pageSize,
      ),
      counts,
      labels: BUCKET_LABELS,
      agencyId,
    };
  }

  // -------------------------------------------------------------------------
  // Réception physique — jamais déduite d'une transmission informatique
  // -------------------------------------------------------------------------

  /**
   * Confirme l'arrivée physique d'un colis dans un bureau.
   *
   * Refus si l'appelant n'appartient pas au bureau concerné, ou si le colis n'a
   * pas été annoncé dans ce bureau : on ne « réceptionne » pas un colis dont on
   * ignore l'existence.
   */
  async receive(
    shipmentId: string,
    dto: ReceiveShipmentDto,
    actor?: ShipmentActor | null,
  ) {
    const shipment = await this.loadShipment(shipmentId);
    assertShipmentInScope(shipment, actor);

    if (
      dto.trackingNumber &&
      dto.trackingNumber.trim().toUpperCase() !== shipment.trackingNumber.toUpperCase()
    ) {
      throw new BadRequestException(
        `Le code scanné (${dto.trackingNumber}) ne correspond pas au colis ` +
          `${shipment.trackingNumber}. Vérifiez l'étiquette.`,
      );
    }

    const agencyId = actor?.agencyId ?? shipment.destinationAgencyId ?? null;
    if (!agencyId) {
      throw new BadRequestException(
        "Aucun bureau n'est rattaché à votre compte : impossible d'enregistrer une réception.",
      );
    }
    if (!visibleToOffice(shipment, agencyId)) {
      throw new BadRequestException(
        `Ce colis n'est pas destiné au bureau ${agencyId}. Seul le bureau de destination ou un bureau de transit peut le réceptionner.`,
      );
    }

    const stop = stopFor(await this.stopsFor(shipmentId), agencyId) as Stop | null;
    if (!stop) {
      throw new BadRequestException(
        "Ce colis n'a pas été annoncé dans votre bureau : demandez au bureau expéditeur de le transmettre.",
      );
    }
    if (stop.status === 'RECEIVED') {
      throw new ConflictException(
        `Ce colis a déjà été réceptionné ici le ${stop.receivedAt ? new Date(stop.receivedAt).toLocaleString('fr-FR') : '—'}.`,
      );
    }

    const now = dto.receivedAt ? new Date(dto.receivedAt) : new Date();
    const observedWeight = dto.weightKg ?? shipment.weightKg ?? null;
    const expectedWeight = shipment.weightKg ?? null;
    const weightGap =
      observedWeight !== null && expectedWeight !== null
        ? Math.round((observedWeight - expectedWeight) * 100) / 100
        : null;

    await this.patchStop(stop.id, {
      status: 'RECEIVED',
      receivedAt: now,
      receivedById: actor?.memberId ?? null,
      receivedByName: actor?.fullName ?? null,
      weightKg: observedWeight,
      condition: dto.condition ?? 'GOOD',
      photoUrls: dto.photoUrls ?? [],
      note: dto.note ?? null,
      updatedAt: now,
    });

    const patch: Record<string, unknown> = {
      updatedAt: now,
      receivedAt: shipment.receivedAt ?? now,
      volumeM3: dto.volumeM3 ?? shipment.volumeM3 ?? null,
    };
    if (observedWeight !== null) patch.weightKg = observedWeight;
    if (weightGap !== null && Math.abs(weightGap) >= 0.1) patch.weightGapKg = weightGap;
    if (dto.availability ?? dto.availableForPickup) patch.availableForPickup = true;
    if (dto.courierId) {
      patch.courierId = dto.courierId;
      patch.status = ShipmentStatus.OUT_FOR_DELIVERY;
      patch.assignedForDeliveryAt = now;
    }

    await this.appendEvent(shipment, {
      status: (patch.status as ShipmentStatus) ?? shipment.status,
      event: dto.courierId ? 'OUT_FOR_DELIVERY' : 'RECEIVED_AT_OFFICE',
      location: dto.location ?? shipment.destinationCity ?? null,
      note:
        dto.note ??
        `Réception physique au bureau${weightGap !== null && Math.abs(weightGap) >= 0.1 ? ` — écart de poids ${weightGap > 0 ? '+' : ''}${weightGap} kg` : ''}`,
      agencyId,
      actor,
      attachments: dto.photoUrls ?? [],
      now,
    });
    await this.persistShipment(shipmentId, patch);

    // Le bureau expéditeur est informé de l'arrivée réelle.
    await this.notifyOffices(shipment, {
      kind: 'RECEIVED',
      title: `Colis ${shipment.trackingNumber} réceptionné`,
      body: `Réception physique confirmée par le bureau ${agencyId}.`,
      excludeOfficeId: agencyId,
    });

    await this.enqueueEvent(shipment, 'RECEIVED_AT_OFFICE', {
      agencyId,
      actor,
      note: dto.note ?? null,
      extra: {
        officeCity: shipment.destinationCity ?? null,
      },
    });

    if (dto.courierId) {
      await this.enqueueEvent(shipment, 'OUT_FOR_DELIVERY', { agencyId, actor });
      void this.push?.toMembers(
        [dto.courierId],
        deliveryAssignedAlert(shipment.id, shipment.trackingNumber),
      );
    }

    return {
      ...(await this.detailFor(shipmentId, actor)),
      reception: {
        weightGap,
        condition: dto.condition ?? 'GOOD',
        receivedAt: now,
        agencyId,
      },
    };
  }

  /** Départ physique d'un colis du bureau courant (avant transfert). */
  async depart(shipmentId: string, dto: MarkDepartedDto, actor?: ShipmentActor | null) {
    const shipment = await this.loadShipment(shipmentId);
    assertShipmentInScope(shipment, actor);

    const agencyId = actor?.agencyId ?? shipment.originAgencyId ?? null;
    const stop = stopFor(await this.stopsFor(shipmentId), agencyId) as Stop | null;
    if (!stop) {
      throw new BadRequestException('Ce colis ne dépend pas de votre bureau.');
    }
    if (stop.status === 'DEPARTED' || stop.status === 'TRANSFERRED') {
      throw new ConflictException('Ce colis est déjà parti de votre bureau.');
    }

    const now = dto.departedAt ? new Date(dto.departedAt) : new Date();
    await this.patchStop(stop.id, {
      status: 'DEPARTED',
      departedAt: now,
      note: dto.note ?? null,
      updatedAt: now,
    });

    await this.appendEvent(shipment, {
      status: ShipmentStatus.IN_TRANSIT,
      event: 'DEPARTED',
      location: shipment.originCity ?? null,
      note: dto.note ?? `Départ du bureau${dto.reference ? ` (${dto.reference})` : ''}`,
      agencyId,
      actor,
      now,
    });
    await this.persistShipment(shipmentId, {
      status: ShipmentStatus.IN_TRANSIT,
      updatedAt: now,
    });

    await this.enqueueEvent(shipment, 'DEPARTED', {
      agencyId,
      actor,
      note: dto.reference ?? null,
    });

    return this.detailFor(shipmentId, actor);
  }

  /**
   * Transmet le dossier au bureau suivant.
   *
   * Le colis **n'est pas** marqué reçu : l'étape suivante est seulement
   * annoncée, et c'est le bureau d'arrivée qui confirmera la réception
   * physique. C'est la garantie demandée au point 10.
   */
  async transfer(shipmentId: string, dto: TransferShipmentDto, actor?: ShipmentActor | null) {
    const shipment = await this.loadShipment(shipmentId);
    assertShipmentInScope(shipment, actor);

    if (dto.toAgencyId === shipment.destinationAgencyId) {
      throw new BadRequestException(
        'Ce bureau est déjà la destination finale du colis.',
      );
    }
    await this.assertAgencyExists(dto.toAgencyId);

    const now = dto.departedAt ? new Date(dto.departedAt) : new Date();
    const itinerary = [...(shipment.itinerary ?? [])];
    if (!itinerary.includes(dto.toAgencyId)) itinerary.push(dto.toAgencyId);

    const currentAgencyId = actor?.agencyId ?? shipment.destinationAgencyId ?? null;
    const currentStop = stopFor(await this.stopsFor(shipmentId), currentAgencyId) as Stop | null;
    if (currentStop) {
      await this.patchStop(currentStop.id, {
        status: dto.departed === false ? 'RECEIVED' : 'TRANSFERRED',
        departedAt: dto.departed === false ? currentStop.departedAt ?? null : now,
        note: dto.note ?? null,
        updatedAt: now,
      });
    }

    const nextStop: Stop = {
      id: newId(),
      shipmentId,
      trackingNumber: shipment.trackingNumber,
      agencyId: dto.toAgencyId,
      position: itinerary.length,
      status: 'ANNOUNCED',
      announcedAt: now,
      departedAt: null,
      receivedAt: null,
      receivedById: null,
      receivedByName: null,
      weightKg: null,
      condition: null,
      photoUrls: [],
      note: dto.note ?? null,
      createdAt: now,
      updatedAt: now,
    };
    await this.saveStop(nextStop);

    const officeIds = computeOfficeIds({
      originAgencyId: shipment.originAgencyId,
      itinerary,
      destinationAgencyId: shipment.destinationAgencyId,
    });

    await this.appendEvent(shipment, {
      status: ShipmentStatus.IN_TRANSIT,
      event: 'DEPARTED',
      location: shipment.originCity ?? null,
      note: `Transmis au bureau ${dto.toAgencyId}${dto.reference ? ` (${dto.reference})` : ''}`,
      agencyId: currentAgencyId,
      actor,
      now,
    });

    await this.persistShipment(shipmentId, {
      itinerary,
      officeIds,
      status: ShipmentStatus.IN_TRANSIT,
      transportMode: dto.transportMode ?? shipment.transportMode ?? null,
      updatedAt: now,
    });

    await this.notifyOffices(
      { ...shipment, itinerary },
      {
        kind: 'TRANSFER',
        title: `Transfert entrant ${shipment.trackingNumber}`,
        body: `Le dossier vient de vous être transmis${dto.reference ? ` (${dto.reference})` : ''}. Confirmez la réception physique à l'arrivée.`,
        onlyOfficeId: dto.toAgencyId,
      },
    );

    await this.enqueueEvent(shipment, 'DEPARTED', {
      agencyId: currentAgencyId,
      actor,
      note: dto.reference ?? null,
    });

    return this.detailFor(shipmentId, actor);
  }

  /**
   * Remise du colis, au guichet ou à domicile : seul chemin vers « livré ».
   *
   * La preuve et le statut s'écrivent dans la même transaction : deux agents
   * qui valident ensemble ne produisent ni double remise, ni preuve écrasée.
   */
  async confirmPickup(
    shipmentId: string,
    dto: ConfirmPickupDto,
    actor?: ShipmentActor | null,
  ) {
    if (dto.signature ? !isRealSignature(dto.signature) : !dto.noSignatureReason) {
      throw new BadRequestException(
        'Faites signer la personne qui reçoit le colis, ou indiquez pourquoi elle ne signe pas.',
      );
    }
    if (!dto.signature && !dto.photoUrl) {
      throw new BadRequestException(
        'Sans signature, prenez une photo de la remise : c’est elle qui sert de preuve.',
      );
    }

    const shipment = await this.loadShipment(shipmentId);
    assertShipmentInScope(shipment, actor);

    const agencyId = actor?.agencyId ?? shipment.destinationAgencyId ?? null;
    const now = new Date();
    const proof: DeliveryProof = {
      id: shipmentId,
      trackingNumber: shipment.trackingNumber,
      receivedBy: dto.pickedUpBy,
      relation: dto.relation ?? 'RECIPIENT',
      pieceId: dto.pieceId?.trim() || null,
      signature: dto.signature ?? null,
      noSignatureReason: dto.signature ? null : (dto.noSignatureReason ?? null),
      photoUrl: dto.photoUrl ?? null,
      note: dto.note?.trim() || null,
      deliveredAt: now,
      handedById: actor?.memberId ?? null,
      handedByName: actor?.fullName ?? null,
      agencyId,
    };
    const patch = {
      status: ShipmentStatus.DELIVERED,
      deliveredAt: now,
      availableForPickup: false,
      updatedAt: now,
    };
    // Visible dans le suivi public : ni nom, ni note interne.
    const event = {
      status: ShipmentStatus.DELIVERED,
      event: 'DELIVERED',
      location: shipment.destinationCity ?? null,
      note: dto.signature ? 'Colis remis contre signature' : 'Colis remis, photo à l’appui',
      agencyId,
      createdById: actor?.memberId ?? null,
      actorName: actor?.fullName ?? null,
      attachments: [],
      createdAt: now,
    };

    if (isDemoMode()) {
      refuseIf(deliveryObstacle(shipment));
      await this.persistShipment(shipmentId, patch);
      demoDb().shipments.find((item) => item.id === shipmentId)?.events.push(event as never);
      demoProofs.set(shipmentId, proof);
    } else {
      const shipmentRef = this.db.collection(COLLECTIONS.shipments).doc(shipmentId);
      const proofRef = this.db.collection(COLLECTIONS.deliveryProofs).doc(shipmentId);
      await this.db.runTransaction(async (tx) => {
        const current = (await tx.get(shipmentRef)).data() as ShipmentLite | undefined;
        refuseIf(deliveryObstacle(current ?? shipment));
        tx.set(proofRef, toPlain(proof), { merge: true });
        tx.set(
          shipmentRef,
          { ...patch, events: FieldValue.arrayUnion(toPlain(event)) },
          { merge: true },
        );
      });
      await this.auditDelivery(proof, actor);
    }

    const stop = stopFor(await this.stopsFor(shipmentId), agencyId) as Stop | null;
    if (stop) await this.patchStop(stop.id, { status: 'CLOSED', updatedAt: now });

    await this.enqueueEvent(await this.withRecipient(shipment), 'DELIVERED', { agencyId, actor });

    return { ...(await this.detailFor(shipmentId, actor)), proof };
  }

  /** Preuve de livraison, pour le personnel qui a accès au colis. */
  async proofOf(shipmentId: string, actor?: ShipmentActor | null) {
    const shipment = await this.loadShipment(shipmentId);
    assertShipmentInScope(shipment, actor);
    return {
      proof: await this.readProof(shipmentId),
      deliverable: deliveryObstacle(shipment) === null,
    };
  }

  /** La même, pour l'expéditeur ou le destinataire connecté. */
  async proofForCustomer(shipmentId: string, customerId: string) {
    const shipment = await this.loadShipment(shipmentId);
    if (shipment.senderId !== customerId && shipment.recipientId !== customerId) {
      throw new NotFoundException(`Expédition ${shipmentId} introuvable`);
    }
    const proof = await this.readProof(shipmentId);
    return proof ? proofForClient(proof) : null;
  }

  private async readProof(shipmentId: string): Promise<DeliveryProof | null> {
    if (isDemoMode()) return demoProofs.get(shipmentId) ?? null;
    return readOne<DeliveryProof>(this.db, COLLECTIONS.deliveryProofs, shipmentId);
  }

  /** Colis anciens : les coordonnées ne sont que sur la fiche du client. */
  private async withRecipient<T extends ShipmentLite>(shipment: T): Promise<T> {
    if (shipment.recipient?.phone || !shipment.recipientId || isDemoMode()) return shipment;
    const customer = await readOne<{ fullName?: string; email?: string | null; phone?: string }>(
      this.db,
      COLLECTIONS.customers,
      shipment.recipientId,
    ).catch(() => null);
    return customer ? { ...shipment, recipient: customer } : shipment;
  }

  private async auditDelivery(proof: DeliveryProof, actor?: ShipmentActor | null): Promise<void> {
    const id = newId();
    await this.db
      .collection(COLLECTIONS.audit)
      .doc(id)
      .set({
        id,
        action: 'shipment.deliver',
        target: proof.trackingNumber,
        fields: [proof.signature ? 'signature' : 'photo'],
        actorId: actor?.memberId ?? null,
        actorName: actor?.fullName ?? null,
        actorRole: actor?.role ?? null,
        createdAt: proof.deliveredAt,
      })
      .catch(() => undefined);
  }

  /** Marque le colis disponible au retrait (sans changement de statut). */
  async markAvailable(shipmentId: string, actor?: ShipmentActor | null) {
    const shipment = await this.loadShipment(shipmentId);
    assertShipmentInScope(shipment, actor);

    const agencyId = actor?.agencyId ?? shipment.destinationAgencyId ?? null;
    const stop = stopFor(await this.stopsFor(shipmentId), agencyId) as Stop | null;
    if (!stop || stop.status !== 'RECEIVED') {
      throw new BadRequestException(
        "Le colis doit d'abord être réceptionné physiquement dans votre bureau.",
      );
    }

    await this.persistShipment(shipmentId, {
      availableForPickup: true,
      updatedAt: new Date(),
    });
    await this.appendEvent(shipment, {
      status: shipment.status,
      event: 'READY_FOR_PICKUP',
      location: shipment.destinationCity ?? null,
      note: 'Colis disponible au retrait',
      agencyId,
      actor,
      now: new Date(),
    });
    await this.enqueueEvent(shipment, 'READY_FOR_PICKUP', { agencyId, actor });

    return this.detailFor(shipmentId, actor);
  }

  // -------------------------------------------------------------------------
  // Boîte de réception des bureaux
  // -------------------------------------------------------------------------

  async inbox(actor?: ShipmentActor | null) {
    const agencyId = actor?.agencyId ?? null;
    const messages = (await this.allInbox())
      .filter((message) => (agencyId ? message.agencyId === agencyId : true))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

    return {
      data: messages,
      unread: messages.filter((message) => !message.readAt).length,
      agencyId,
    };
  }

  async markInboxRead(dto: MarkInboxReadDto, actor?: ShipmentActor | null) {
    const agencyId = actor?.agencyId ?? null;
    const messages = (await this.allInbox()).filter(
      (message) => !agencyId || message.agencyId === agencyId,
    );
    const targets = dto.ids?.length
      ? messages.filter((message) => dto.ids!.includes(message.id))
      : messages.filter((message) => !message.readAt);

    const now = new Date();
    for (const message of targets) {
      await this.patchInbox(message.id, { readAt: now });
    }
    return { updated: targets.length, unread: 0 };
  }

  // -------------------------------------------------------------------------
  // Incidents
  // -------------------------------------------------------------------------

  async createIncident(dto: CreateIncidentDto, actor?: ShipmentActor | null) {
    let shipment: ShipmentLite | null = null;
    if (dto.shipmentId) {
      shipment = await this.loadShipment(dto.shipmentId);
      assertShipmentInScope(shipment, actor);
    }

    const now = new Date();
    const incident: Incident = {
      id: newId(),
      shipmentId: dto.shipmentId ?? null,
      trackingNumber: shipment?.trackingNumber ?? null,
      agencyId: dto.agencyId ?? actor?.agencyId ?? null,
      type: dto.type,
      severity: dto.severity ?? 'MEDIUM',
      status: IncidentStatus.OPEN,
      description: dto.description,
      photoUrls: dto.photoUrls ?? [],
      resolution: null,
      openedById: actor?.memberId ?? null,
      openedByName: actor?.fullName ?? null,
      createdAt: now,
      updatedAt: now,
    };
    await this.saveIncident(incident);

    if (shipment) {
      await this.appendEvent(shipment, {
        status: shipment.status as ShipmentStatus,
        event: 'INCIDENT',
        location: shipment.destinationCity ?? null,
        note: `Incident (${dto.type}) : ${dto.description}`,
        agencyId: incident.agencyId,
        actor,
        attachments: dto.photoUrls ?? [],
        now,
      });
      await this.enqueueEvent(shipment, 'INCIDENT', {
        agencyId: incident.agencyId,
        actor,
        note: dto.description,
      });
      await this.notifyOffices(shipment, {
        kind: 'INCIDENT',
        title: `Incident sur ${shipment.trackingNumber}`,
        body: dto.description,
        excludeOfficeId: incident.agencyId,
      });
    }

    return incident;
  }

  async incidents(query: ListIncidentsQueryDto, actor?: ShipmentActor | null) {
    let items = await this.allIncidents();

    if (query.status) items = items.filter((item) => item.status === query.status);
    if (query.type) items = items.filter((item) => item.type === query.type);
    if (query.shipmentId) items = items.filter((item) => item.shipmentId === query.shipmentId);

    // Un incident porte sur un colis : il suit le périmètre de la liste des
    // expéditions. Sans ce filtre, un agent de Chine lisait les réclamations
    // de tous les bureaux en passant par l'écran « Incidents ».
    const visible = new Set(
      (await this.shipmentsVisibleTo(actor)).map((shipment) => shipment.id),
    );
    items = items.filter(
      (item) => !item.shipmentId || visible.has(item.shipmentId),
    );

    const agencyId = query.agencyId ?? actor?.agencyId ?? null;
    if (agencyId) items = items.filter((item) => item.agencyId === agencyId);

    items.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

    const { page, pageSize } = parsePagination(
      query.page?.toString(),
      query.pageSize?.toString(),
    );
    return paginated(items.slice((page - 1) * pageSize, page * pageSize), items.length, page, pageSize);
  }

  async updateIncident(id: string, dto: UpdateIncidentDto, actor?: ShipmentActor | null) {
    const incident = (await this.allIncidents()).find((item) => item.id === id);
    if (!incident) throw new NotFoundException(`Incident ${id} introuvable`);

    const now = new Date();
    await this.saveIncident({
      ...incident,
      status: dto.status ?? incident.status,
      severity: dto.severity ?? incident.severity,
      resolution: dto.resolution ?? incident.resolution,
      updatedAt: now,
    });

    if (incident.shipmentId && dto.status === IncidentStatus.RESOLVED) {
      const shipment = await this.readShipmentSilently(incident.shipmentId);
      if (shipment) {
        await this.appendEvent(shipment, {
          status: shipment.status as ShipmentStatus,
          event: 'INCIDENT',
          location: shipment.destinationCity ?? null,
          note: `Incident résolu${dto.resolution ? ` : ${dto.resolution}` : ''}`,
          agencyId: incident.agencyId,
          actor,
          now,
        });
      }
    }

    return { ...incident, status: dto.status ?? incident.status, updatedAt: now };
  }

  // -------------------------------------------------------------------------
  // Conteneurs et groupage
  // -------------------------------------------------------------------------

  async createContainer(dto: CreateContainerDto, actor?: ShipmentActor | null) {
    const existing = await this.allContainers();
    if (existing.some((container) => container.number === dto.number.trim().toUpperCase())) {
      throw new ConflictException(`Le conteneur ${dto.number} existe déjà.`);
    }

    const now = new Date();
    const container: Container = {
      id: newId(),
      number: dto.number.trim().toUpperCase(),
      sealNumber: dto.sealNumber ?? null,
      billOfLading: dto.billOfLading ?? null,
      transportMode: dto.transportMode ?? 'SEA',
      departurePort: dto.departurePort ?? null,
      arrivalPort: dto.arrivalPort ?? null,
      originAgencyId: dto.originAgencyId ?? actor?.agencyId ?? null,
      destinationAgencyId: dto.destinationAgencyId ?? null,
      departureAt: dto.departureAt ? new Date(dto.departureAt) : null,
      arrivalAt: dto.arrivalAt ? new Date(dto.arrivalAt) : null,
      carrier: dto.carrier ?? null,
      notes: dto.notes ?? null,
      status: 'PLANNED',
      createdAt: now,
      updatedAt: now,
      createdById: actor?.memberId ?? null,
    };
    await this.saveContainer(container);
    return container;
  }

  async containers(actor?: ShipmentActor | null) {
    const [containers, shipments] = await Promise.all([
      this.allContainers(),
      this.shipmentsVisibleTo(actor),
    ]);

    return containers
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .map((container) => {
        const attached = shipments.filter(
          (shipment) => shipment.containerId === container.id,
        );
        return {
          ...container,
          shipments: attached.length,
          parcels: attached.reduce((sum, shipment) => sum + (shipment.quantity ?? 1), 0),
          weightKg:
            Math.round(
              attached.reduce((sum, shipment) => sum + (shipment.weightKg ?? 0), 0) * 100,
            ) / 100,
        };
      });
  }

  async updateContainer(id: string, dto: UpdateContainerDto) {
    const container = (await this.allContainers()).find((item) => item.id === id);
    if (!container) throw new NotFoundException(`Conteneur ${id} introuvable`);

    const updated: Container = {
      ...container,
      ...('sealNumber' in dto ? { sealNumber: dto.sealNumber ?? null } : {}),
      ...('billOfLading' in dto ? { billOfLading: dto.billOfLading ?? null } : {}),
      ...('departurePort' in dto ? { departurePort: dto.departurePort ?? null } : {}),
      ...('arrivalPort' in dto ? { arrivalPort: dto.arrivalPort ?? null } : {}),
      ...(dto.status ? { status: dto.status } : {}),
      ...(dto.notes !== undefined ? { notes: dto.notes ?? null } : {}),
      departureAt: dto.departureAt ? new Date(dto.departureAt) : container.departureAt,
      arrivalAt: dto.arrivalAt ? new Date(dto.arrivalAt) : container.arrivalAt,
      updatedAt: new Date(),
    };
    await this.saveContainer(updated);
    return updated;
  }

  async attachShipments(id: string, dto: AttachShipmentsDto, actor?: ShipmentActor | null) {
    const container = (await this.allContainers()).find((item) => item.id === id);
    if (!container) throw new NotFoundException(`Conteneur ${id} introuvable`);

    const shipments = await this.shipmentsVisibleTo(actor);
    const attached: string[] = [];
    const rejected: string[] = [];

    for (const shipmentId of dto.shipmentIds) {
      const shipment = shipments.find((item) => item.id === shipmentId);
      if (!shipment) {
        rejected.push(shipmentId);
        continue;
      }
      await this.persistShipment(shipmentId, {
        containerId: id,
        updatedAt: new Date(),
      });
      attached.push(shipmentId);
    }

    return { containerId: id, attached, rejected };
  }

  /**
   * Manifeste d'un conteneur.
   *
   * Un client ne voit que **ses** colis : le groupage ne doit pas révéler les
   * marchandises des autres clients (point 11 du cahier des charges).
   */
  async containerManifest(id: string, options: { customerId?: string | null } = {}) {
    const container = (await this.allContainers()).find((item) => item.id === id);
    if (!container) throw new NotFoundException(`Conteneur ${id} introuvable`);

    const shipments = await this.shipmentsVisibleTo(null);
    const attached = shipments.filter((shipment) => shipment.containerId === id);

    const scoped = options.customerId
      ? attached.filter(
          (shipment) =>
            shipment.senderId === options.customerId ||
            shipment.recipientId === options.customerId,
        )
      : attached;

    return {
      ...container,
      shipments: scoped.map((shipment) => ({
        id: shipment.id,
        trackingNumber: shipment.trackingNumber,
        description: shipment.description,
        quantity: shipment.quantity ?? 1,
        weightKg: shipment.weightKg ?? null,
        status: shipment.status,
        recipientName: shipment.recipient?.fullName ?? null,
      })),
      totals: {
        shipments: scoped.length,
        parcels: scoped.reduce((sum, shipment) => sum + (shipment.quantity ?? 1), 0),
        weightKg:
          Math.round(
            scoped.reduce((sum, shipment) => sum + (shipment.weightKg ?? 0), 0) * 100,
          ) / 100,
      },
    };
  }

  // -------------------------------------------------------------------------
  // Chronologie unique
  // -------------------------------------------------------------------------

  async timeline(shipmentId: string, actor?: ShipmentActor | null) {
    const shipment = await this.loadShipment(shipmentId);
    assertShipmentInScope(shipment, actor);
    const stops = (await this.stopsFor(shipmentId)).sort((a, b) => a.position - b.position);

    return {
      shipmentId,
      trackingNumber: shipment.trackingNumber,
      events: [...(shipment.events ?? [])]
        .sort(
          (a, b) =>
            new Date(a.createdAt as Date).getTime() -
            new Date(b.createdAt as Date).getTime(),
        )
        .map((event) => ({ ...event, immutable: true })),
      stops,
      itinerary: shipment.itinerary ?? [],
      officeIds: shipment.officeIds ?? [],
    };
  }

  // -------------------------------------------------------------------------
  // Internes : accès aux données
  // -------------------------------------------------------------------------

  private async loadShipment(id: string): Promise<ShipmentLite & { id: string; receivedAt?: Date }> {
    if (isDemoMode()) {
      const demo = demoDb();
      const record = demo.shipments.find((shipment) => shipment.id === id);
      if (!record) throw new NotFoundException(`Expédition ${id} introuvable`);
      // En production, `recipient`/`sender` sont dénormalisés dans le document
      // du colis (copie figée des coordonnées au moment du dépôt). En mode
      // démonstration, la fiche client fait foi : on la recopie pour que les
      // notifications (e-mail, SMS, WhatsApp) partent exactement comme en
      // production, sans dupliquer la donnée dans le magasin de démonstration.
      const withContact = record as unknown as Record<string, unknown>;
      const recipient = demo.customers.find(
        (customer) => customer.id === (record as { recipientId?: string }).recipientId,
      );
      const sender = demo.customers.find(
        (customer) => customer.id === (record as { senderId?: string }).senderId,
      );
      return {
        ...(record as unknown as ShipmentLite & { id: string }),
        recipient: recipient
          ? {
              fullName: recipient.fullName,
              email: recipient.email ?? null,
              phone: recipient.phone,
            }
          : ((withContact.recipient as ShipmentLite['recipient']) ?? null),
        sender: sender
          ? {
              fullName: sender.fullName,
              email: sender.email ?? null,
              phone: sender.phone,
            }
          : ((withContact.sender as ShipmentLite['sender']) ?? null),
      } as ShipmentLite & { id: string };
    }
    const doc = await readOne<ShipmentLite>(this.db, COLLECTIONS.shipments, id);
    if (!doc) throw new NotFoundException(`Expédition ${id} introuvable`);
    return doc;
  }

  private async readShipmentSilently(id: string): Promise<(ShipmentLite & { id: string }) | null> {
    try {
      return await this.loadShipment(id);
    } catch {
      return null;
    }
  }

  private async shipmentsVisibleTo(
    actor?: ShipmentActor | null,
  ): Promise<(ShipmentLite & { id: string })[]> {
    // Le type de site (siège, bureau international) élargit le service au pays
    // de l'agent ; il se lit sur sa fiche, pas dans la requête.
    const context: ShipmentActor = {
      ...(actor ?? { role: null }),
      agencyType: await this.agencyTypeOf(actor),
    };
    if (isDemoMode()) {
      const items = demoDb().shipments as unknown as (ShipmentLite & { id: string })[];
      return scopeShipments(items, context);
    }
    const items = await readAll<ShipmentLite>(this.db, COLLECTIONS.shipments);
    return scopeShipments(items, context);
  }

  /** Nature du site de rattachement de l'appelant (`SiteType`). */
  private async agencyTypeOf(
    actor?: ShipmentActor | null,
  ): Promise<string | null> {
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

  private async detailFor(shipmentId: string, actor?: ShipmentActor | null) {
    const shipment = await this.loadShipment(shipmentId);
    assertShipmentInScope(shipment, actor);
    return this.timeline(shipmentId, actor);
  }

  private async persistShipment(id: string, patch: Record<string, unknown>): Promise<void> {
    if (isDemoMode()) {
      const record = demoDb().shipments.find((shipment) => shipment.id === id);
      if (record) Object.assign(record, patch);
      return;
    }
    await patchOne(this.db, COLLECTIONS.shipments, id, patch);
  }

  /**
   * Ajoute un événement à la chronologie du colis.
   *
   * `FieldValue.arrayUnion` garantit un ajout atomique : deux agents qui
   * réceptionnent en même temps ne s'écrasent pas. Aucune méthode de l'API ne
   * modifie ni ne supprime un événement existant.
   */
  private async appendEvent(
    shipment: ShipmentLite & { id: string },
    event: {
      status: string;
      event: string;
      location: string | null;
      note: string | null;
      agencyId: string | null;
      actor?: ShipmentActor | null;
      attachments?: string[];
      now: Date;
    },
  ): Promise<void> {
    const entry = {
      status: event.status,
      event: event.event,
      location: event.location,
      note: event.note,
      agencyId: event.agencyId,
      createdById: event.actor?.memberId ?? null,
      actorName: event.actor?.fullName ?? null,
      attachments: event.attachments ?? [],
      createdAt: event.now,
    };

    if (isDemoMode()) {
      const record = demoDb().shipments.find((item) => item.id === shipment.id);
      if (record) record.events.push(entry as never);
      return;
    }

    await patchOne(this.db, COLLECTIONS.shipments, shipment.id, {
      events: FieldValue.arrayUnion(toPlain(entry)),
      updatedAt: event.now,
    });
  }

  /** Envoie un événement client à la file (jamais bloquant pour la requête). */
  private async enqueueEvent(
    shipment: ShipmentLite,
    event: string,
    options: {
      agencyId?: string | null;
      actor?: ShipmentActor | null;
      note?: string | null;
      extra?: Record<string, unknown>;
    },
  ): Promise<void> {
    void this.push?.parcel(shipment, event);

    const recipient = shipment.recipient;
    if (!recipient?.phone) return;

    const contact = {
      fullName: recipient.fullName ?? 'Client',
      email: recipient.email ?? null,
      phone: recipient.phone,
    };

    try {
      const prefs = await this.preferencesOf(shipment.recipientId);

      // WhatsApp part en parallèle de l'e-mail/SMS : même événement, même
      // instant, mais un journal séparé (statuts de distribution Meta).
      if (this.whatsapp) {
        await this.whatsapp.notify({
          shipment: this.whatsappOf(shipment, {
            agencyId: options.agencyId ?? null,
            extra: options.extra,
          }),
          event,
          customerId: shipment.recipientId,
          agencyId: options.agencyId ?? null,
          actor: options.actor ? { memberId: options.actor.memberId } : null,
        });
      }

      const result = await this.queue.enqueue({
        shipment: this.messageOf(shipment),
        contact,
        event,
        prefs,
        context: { note: options.note ?? null },
        agencyId: options.agencyId ?? null,
        createdById: options.actor?.memberId ?? null,
        extra: options.extra,
      });
      // Traitement immédiat : le client reçoit le message dans la seconde. Les
      // échecs restent dans la file pour le cron.
      if (result.created.length > 0) await this.queue.run({ limit: 10 });
    } catch (error) {
      this.logger.warn(
        `Notification ${event} non mise en file pour ${shipment.trackingNumber} : ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  /** Consentement du client (e-mail / SMS), s'il en a exprimé un. */
  private async preferencesOf(
    customerId?: string | null,
  ): Promise<{ email?: boolean; sms?: boolean } | null> {
    if (!customerId) return null;
    try {
      if (isDemoMode()) {
        const customer = demoDb().customers.find((item) => item.id === customerId) as
          | { notificationPrefs?: { email?: boolean; sms?: boolean } }
          | undefined;
        return customer?.notificationPrefs ?? null;
      }
      const customer = await readOne<{
        notificationPrefs?: { email?: boolean; sms?: boolean };
      }>(this.db, COLLECTIONS.customers, customerId);
      return customer?.notificationPrefs ?? null;
    } catch {
      return null;
    }
  }

  private messageOf(shipment: ShipmentLite): EventShipment {
    return {
      id: shipment.id,
      trackingNumber: shipment.trackingNumber,
      status: String(shipment.status),
      priority: shipment.priority ?? 'STANDARD',
      description: shipment.description ?? null,
      price: shipment.price ?? null,
      currency: shipment.currency ?? 'USD',
      paymentStatus: shipment.paymentStatus ?? 'UNPAID',
      quantity: shipment.quantity ?? 1,
      expectedAt: shipment.expectedAt ? new Date(shipment.expectedAt) : null,
      createdAt: new Date(shipment.createdAt),
      originCity: shipment.originCity ?? null,
      destinationCity: shipment.destinationCity ?? null,
      recipientName: shipment.recipient?.fullName ?? 'Client',
      recipientPhone: shipment.recipient?.phone ?? '',
      senderName: '—',
      transportMode: shipment.transportMode ?? null,
    };
  }

  /**
   * Contexte WhatsApp du colis (vague 5).
   *
   * Séparé de `messageOf` (e-mail/SMS) parce que WhatsApp a besoin du trajet
   * et du bureau — ville, téléphone, adresse — que les gabarits e-mail ne
   * lisent pas. Les deux partent pourtant du même dossier : aucun champ n'est
   * ressaisi par l'agent.
   */
  private whatsappOf(
    shipment: ShipmentLite,
    options: { agencyId?: string | null; extra?: Record<string, unknown> } = {},
  ): WhatsappShipment {
    const agencyId = options.agencyId ?? shipment.destinationAgencyId ?? null;
    const office = agencyId
      ? (shipment as unknown as { offices?: { id: string; name?: string }[] })
          .offices?.find((item) => item.id === agencyId)
      : null;

    return {
      id: shipment.id,
      trackingNumber: shipment.trackingNumber,
      status: String(shipment.status),
      description: shipment.description ?? null,
      weightKg:
        (shipment as unknown as { weightKg?: number | null }).weightKg ?? null,
      quantity: shipment.quantity ?? null,
      price: shipment.price ?? null,
      currency: shipment.currency ?? 'USD',
      paymentStatus: shipment.paymentStatus ?? 'UNPAID',
      expectedAt: shipment.expectedAt ? new Date(shipment.expectedAt) : null,
      createdAt: shipment.createdAt ? new Date(shipment.createdAt) : null,
      originCity: shipment.originCity ?? null,
      originCountry:
        (shipment as unknown as { originCountry?: string | null }).originCountry ?? null,
      destinationCity: shipment.destinationCity ?? null,
      destinationCountry:
        (shipment as unknown as { destinationCountry?: string | null })
          .destinationCountry ?? null,
      officeName: office?.name ?? null,
      officeCity: shipment.destinationCity ?? null,
      transportMode: shipment.transportMode ?? null,
      recipientName: shipment.recipient?.fullName ?? 'Client',
      recipientPhone: shipment.recipient?.phone ?? '',
      ...(options.extra ?? {}),
    } as WhatsappShipment;
  }

  private async notifyOffices(
    shipment: ShipmentLite,
    message: {
      kind: InboxMessage['kind'];
      title: string;
      body: string;
      onlyOfficeId?: string;
      excludeOfficeId?: string | null;
    },
  ): Promise<void> {
    const offices = computeOfficeIds({
      originAgencyId: shipment.originAgencyId,
      itinerary: shipment.itinerary,
      destinationAgencyId: shipment.destinationAgencyId,
    }).filter((agencyId) => {
      if (message.onlyOfficeId) return agencyId === message.onlyOfficeId;
      if (message.excludeOfficeId) return agencyId !== message.excludeOfficeId;
      return true;
    });

    const now = new Date();
    for (const agencyId of offices) {
      await this.saveInbox({
        id: newId(),
        agencyId,
        shipmentId: shipment.id,
        trackingNumber: shipment.trackingNumber,
        kind: message.kind,
        title: message.title,
        body: message.body,
        readAt: null,
        createdAt: now,
      });
    }
  }

  // --- Étapes ---------------------------------------------------------------

  private async stopsFor(shipmentId: string): Promise<Stop[]> {
    if (isDemoMode()) {
      return this.demoStops.filter((stop) => stop.shipmentId === shipmentId);
    }
    const all = await readAll<Stop>(this.db, COLLECTIONS.shipmentStops);
    return all.filter((stop) => stop.shipmentId === shipmentId);
  }

  private async allStops(): Promise<Stop[]> {
    if (isDemoMode()) return [...this.demoStops];
    return readAll<Stop>(this.db, COLLECTIONS.shipmentStops);
  }

  private async saveStop(stop: Stop): Promise<void> {
    if (isDemoMode()) {
      const index = this.demoStops.findIndex((item) => item.id === stop.id);
      if (index >= 0) this.demoStops[index] = stop;
      else this.demoStops.push(stop);
      return;
    }
    await this.db
      .collection(COLLECTIONS.shipmentStops)
      .doc(stop.id)
      .set(toPlain(stop) as Record<string, unknown>, { merge: true });
  }

  private async patchStop(id: string, patch: Record<string, unknown>): Promise<void> {
    if (isDemoMode()) {
      const stop = this.demoStops.find((item) => item.id === id);
      if (stop) Object.assign(stop, patch);
      return;
    }
    await patchOne(this.db, COLLECTIONS.shipmentStops, id, patch);
  }

  // --- Boîte de réception ---------------------------------------------------

  private async allInbox(): Promise<InboxMessage[]> {
    if (isDemoMode()) return [...this.demoInbox];
    return readAll<InboxMessage>(this.db, COLLECTIONS.officeInbox);
  }

  private async saveInbox(message: InboxMessage): Promise<void> {
    if (isDemoMode()) {
      this.demoInbox.push(message);
      return;
    }
    await this.db
      .collection(COLLECTIONS.officeInbox)
      .doc(message.id)
      .set(toPlain(message) as Record<string, unknown>, { merge: true });
  }

  private async patchInbox(id: string, patch: Record<string, unknown>): Promise<void> {
    if (isDemoMode()) {
      const message = this.demoInbox.find((item) => item.id === id);
      if (message) Object.assign(message, patch);
      return;
    }
    await patchOne(this.db, COLLECTIONS.officeInbox, id, patch);
  }

  // --- Incidents ------------------------------------------------------------

  private async allIncidents(): Promise<Incident[]> {
    if (isDemoMode()) return [...this.demoIncidents];
    return readAll<Incident>(this.db, COLLECTIONS.incidents);
  }

  private async saveIncident(incident: Incident): Promise<void> {
    if (isDemoMode()) {
      const index = this.demoIncidents.findIndex((item) => item.id === incident.id);
      if (index >= 0) this.demoIncidents[index] = incident;
      else this.demoIncidents.push(incident);
      return;
    }
    await this.db
      .collection(COLLECTIONS.incidents)
      .doc(incident.id)
      .set(toPlain(incident) as Record<string, unknown>, { merge: true });
  }

  // --- Conteneurs -----------------------------------------------------------

  private async allContainers(): Promise<Container[]> {
    if (isDemoMode()) return [...this.demoContainers];
    return readAll<Container>(this.db, COLLECTIONS.containers);
  }

  private async saveContainer(container: Container): Promise<void> {
    if (isDemoMode()) {
      const index = this.demoContainers.findIndex((item) => item.id === container.id);
      if (index >= 0) this.demoContainers[index] = container;
      else this.demoContainers.push(container);
      return;
    }
    await this.db
      .collection(COLLECTIONS.containers)
      .doc(container.id)
      .set({ ...toPlain(container), searchKey: searchKey(container.number) } as Record<string, unknown>, {
        merge: true,
      });
  }

  private async assertAgencyExists(agencyId: string): Promise<void> {
    if (isDemoMode()) {
      if (!demoDb().agencies.some((agency) => agency.id === agencyId)) {
        throw new NotFoundException(`Agence ${agencyId} introuvable`);
      }
      return;
    }
    const agency = await readOne(this.db, COLLECTIONS.agencies, agencyId);
    if (!agency) throw new NotFoundException(`Agence ${agencyId} introuvable`);
  }

  /** Utilisé par la fiche colis pour exposer les étapes sans second appel. */
  async stopsOf(shipmentId: string): Promise<Stop[]> {
    const stops = await this.stopsFor(shipmentId);
    return stops.sort((a, b) => a.position - b.position);
  }
}

/** Nouvel identifiant — exporté pour les tests qui fabriquent des étapes. */
export const transitId = (): string => newId();

/** Alias conservé pour le mode démonstration (mêmes identifiants UUID). */
export const demoTransitId = demoNewId;
