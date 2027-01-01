import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsISO8601,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { GoodsCondition, IncidentType, QueueStatus } from '../common/enums.js';
import { TransportMode } from '../common/transit.js';
import {
  NO_SIGNATURE_REASONS,
  RECEIVER_RELATIONS,
  SIGNATURE_MAX,
  SIGNATURE_PATTERN,
} from './delivery-proof.js';

/**
 * Objets d'entrée du module inter-bureaux.
 *
 * Ils sont séparés du DTO de création de colis pour que la fiche « réception »
 * et la fiche « transfert » restent lisibles : ce sont deux gestes métier
 * différents faits par deux personnes différentes, dans deux bureaux différents.
 */

/** État constaté à la réception physique. */
export type { GoodsCondition };
export const GOODS_CONDITION = Object.values(GoodsCondition);

export class ReceiveShipmentDto {
  /**
   * Numéro de suivi scanné (QR / code-barres).
   *
   * Facultatif quand l'appel vise déjà `/shipments/:id/receive` ; quand il est
   * fourni, il doit correspondre : c'est le garde-fou contre le scan d'une
   * étiquette appartenant à un autre colis.
   */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  trackingNumber?: string;

  /** Poids réellement pesé à l'arrivée (kg), pour détecter un écart. */
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100_000)
  weightKg?: number;

  /** Volume réellement mesuré (m³). */
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  @Max(10_000)
  volumeM3?: number;

  @IsOptional()
  @IsIn(GOODS_CONDITION)
  condition?: GoodsCondition;

  /** Le colis est-il prêt à être remis au client ? */
  @IsOptional()
  @IsBoolean()
  availableForPickup?: boolean;

  /** Même information, nommée comme le bouton de l'interface. */
  @IsOptional()
  @IsBoolean()
  availability?: boolean;

  /** Affectation à un livreur pour la livraison locale. */
  @IsOptional()
  @IsUUID()
  courierId?: string;

  /** Photos prises à la réception (URL d'images hébergées). */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @MaxLength(500, { each: true })
  photoUrls?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;

  /** Date et heure de la réception physique (par défaut : maintenant). */
  @IsOptional()
  @IsISO8601()
  receivedAt?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  location?: string;
}

export class TransferShipmentDto {
  /** Bureau qui reçoit le colis (étape suivante). */
  @IsUUID(undefined, { message: 'Choisissez le bureau de destination du transfert.' })
  toAgencyId!: string;

  @IsOptional()
  @IsEnum(TransportMode)
  transportMode?: TransportMode;

  /** Numéro de vol / navire / connaissement du transfert. */
  @IsOptional()
  @IsString()
  @MaxLength(80)
  reference?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;

  /** Le colis a-t-il quitté physiquement le bureau ? (défaut : oui) */
  @IsOptional()
  @IsBoolean()
  departed?: boolean;

  @IsOptional()
  @IsISO8601()
  departedAt?: string;
}

export class MarkDepartedDto {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  reference?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;

  @IsOptional()
  @IsISO8601()
  departedAt?: string;
}

export class ConfirmPickupDto {
  /** Nom de la personne qui reçoit le colis : sans lui, pas de preuve. */
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(2, { message: 'Indiquez le nom de la personne qui reçoit le colis.' })
  @MaxLength(160)
  pickedUpBy!: string;

  @IsOptional()
  @IsIn(RECEIVER_RELATIONS)
  relation?: (typeof RECEIVER_RELATIONS)[number];

  @IsOptional()
  @IsString()
  @MaxLength(40)
  pieceId?: string;

  /** Tracé de la signature (voir `delivery-proof.ts`). */
  @IsOptional()
  @IsString()
  @MaxLength(SIGNATURE_MAX, { message: 'Signature trop longue : effacez-la et recommencez.' })
  @Matches(SIGNATURE_PATTERN, { message: 'Signature illisible : effacez-la et recommencez.' })
  signature?: string;

  @IsOptional()
  @IsIn(NO_SIGNATURE_REASONS)
  noSignatureReason?: (typeof NO_SIGNATURE_REASONS)[number];

  /** Photo de la remise (URL). Affichée en lien : jamais un autre protocole. */
  @IsOptional()
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true, require_tld: false })
  @MaxLength(500)
  photoUrl?: string;

  /** Note interne : elle n'apparaît pas dans le suivi public. */
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

/** Déclaration d'incident ou de réclamation. */
export class CreateIncidentDto {
  @IsOptional()
  @IsUUID()
  shipmentId?: string;

  @IsEnum(IncidentType)
  type!: IncidentType;

  @IsOptional()
  @IsIn(['LOW', 'MEDIUM', 'HIGH'])
  severity?: 'LOW' | 'MEDIUM' | 'HIGH';

  @IsString()
  @MinLength(5)
  @MaxLength(1000)
  description!: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @MaxLength(500, { each: true })
  photoUrls?: string[];

  /** Bureau qui ouvre l'incident (par défaut : celui de l'agent). */
  @IsOptional()
  @IsUUID()
  agencyId?: string;
}

export class UpdateIncidentDto {
  @IsOptional()
  @IsIn(['OPEN', 'IN_PROGRESS', 'RESOLVED', 'REJECTED'])
  status?: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'REJECTED';

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  resolution?: string;

  @IsOptional()
  @IsIn(['LOW', 'MEDIUM', 'HIGH'])
  severity?: 'LOW' | 'MEDIUM' | 'HIGH';
}

export class ListIncidentsQueryDto {
  @IsOptional()
  @IsIn(['OPEN', 'IN_PROGRESS', 'RESOLVED', 'REJECTED'])
  status?: string;

  @IsOptional()
  @IsEnum(IncidentType)
  type?: IncidentType;

  @IsOptional()
  @IsUUID()
  shipmentId?: string;

  @IsOptional()
  @IsUUID()
  agencyId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;
}

/** Conteneur / groupage. */
export class CreateContainerDto {
  @IsString()
  @MinLength(2)
  @MaxLength(40)
  number!: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  sealNumber?: string;

  /** Numéro de connaissement (B/L) ou de lettre de transport aérien (AWB). */
  @IsOptional()
  @IsString()
  @MaxLength(60)
  billOfLading?: string;

  @IsOptional()
  @IsEnum(TransportMode)
  transportMode?: TransportMode;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  departurePort?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  arrivalPort?: string;

  @IsOptional()
  @IsUUID()
  originAgencyId?: string;

  @IsOptional()
  @IsUUID()
  destinationAgencyId?: string;

  @IsOptional()
  @IsISO8601()
  departureAt?: string;

  @IsOptional()
  @IsISO8601()
  arrivalAt?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  carrier?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}

export class UpdateContainerDto {
  @IsOptional()
  @IsString()
  @MaxLength(40)
  sealNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  billOfLading?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  departurePort?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  arrivalPort?: string;

  @IsOptional()
  @IsIn(['PLANNED', 'LOADING', 'IN_TRANSIT', 'ARRIVED', 'CLEARED', 'CLOSED'])
  status?: string;

  @IsOptional()
  @IsISO8601()
  departureAt?: string;

  @IsOptional()
  @IsISO8601()
  arrivalAt?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}

export class AttachShipmentsDto {
  @IsArray()
  @ArrayMaxSize(200)
  @IsUUID(undefined, { each: true })
  shipmentIds!: string[];
}

/** Déclenchement du worker de la file d'envoi (cron serveur). */
export class RunQueueDto {
  /** Nombre maximum de messages traités dans cet appel. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  @IsOptional()
  @IsIn(['email', 'sms', 'both'])
  channel?: 'email' | 'sms' | 'both';
}

export class ListQueueQueryDto {
  @IsOptional()
  @IsEnum(QueueStatus)
  status?: QueueStatus;

  @IsOptional()
  @IsUUID()
  shipmentId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;
}

/** Filtres du tableau de bord bureau (9 rubriques). */
export class OfficeBoardQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(30)
  bucket?: string;

  /** Bureau observé (par défaut : celui de l'appelant). */
  @IsOptional()
  @IsUUID()
  agencyId?: string;

  @IsOptional()
  @IsUUID()
  originAgencyId?: string;

  @IsOptional()
  @IsUUID()
  destinationAgencyId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  destinationCity?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  originCity?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2)
  originCountry?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2)
  destinationCountry?: string;

  @IsOptional()
  @IsEnum(TransportMode)
  transportMode?: TransportMode;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  search?: string;

  @IsOptional()
  @IsISO8601()
  createdFrom?: string;

  @IsOptional()
  @IsISO8601()
  createdTo?: string;

  @IsOptional()
  @IsISO8601()
  etaFrom?: string;

  @IsOptional()
  @IsISO8601()
  etaTo?: string;

  @IsOptional()
  @IsIn(['asc', 'desc'])
  order?: 'asc' | 'desc';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;
}

/** Notification interne adressée à un bureau (accusé de lecture). */
export class MarkInboxReadDto {
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsUUID(undefined, { each: true })
  ids?: string[];
}

/** Envoi d'un message client à la demande (étape ou événement choisi). */
export class NotifyEventDto {
  @IsString()
  @MaxLength(40)
  event!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;

  @IsOptional()
  @IsIn(['email', 'sms', 'both'])
  channel?: 'email' | 'sms' | 'both';

  @IsOptional()
  @ValidateNested()
  @Type(() => Object)
  extra?: Record<string, string | number>;
}
