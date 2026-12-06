import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  ValidateNested,
  IsEnum,
  IsIn,
  IsInt,
  IsISO8601,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import {
  Currency,
  PaymentMethod,
  PaymentStatus,
  ShipmentPriority,
  ShipmentStatus,
} from '../common/enums.js';

/**
 * Coordonnées d'une partie (expéditeur ou destinataire), saisies au dépôt.
 *
 * Elles sont **toujours** recopiées sur l'expédition : le colis garde ainsi la
 * trace exacte du contact au moment de l'enregistrement, même si la fiche
 * client est modifiée plus tard (nouveau numéro, nouveau nom…).
 */
export class ShipmentPartyDto {
  @IsOptional()
  @IsString()
  @MaxLength(160)
  fullName?: string;

  @IsOptional()
  @IsString()
  @MinLength(6)
  @MaxLength(32)
  phone?: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(160)
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  address?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  city?: string;
}

export class CreateShipmentDto {
  /** Client existant ; ignoré si `sender` est fourni et créé au vol. */
  @IsOptional()
  @IsUUID()
  senderId?: string;

  /** Client existant ; ignoré si `recipient` est fourni et créé au vol. */
  @IsOptional()
  @IsUUID()
  recipientId?: string;

  /** Expéditeur saisi à l'enregistrement (client créé ou mis à jour). */
  @IsOptional()
  @ValidateNested()
  @Type(() => ShipmentPartyDto)
  sender?: ShipmentPartyDto;

  /** Destinataire saisi à l'enregistrement (client créé ou mis à jour). */
  @IsOptional()
  @ValidateNested()
  @Type(() => ShipmentPartyDto)
  recipient?: ShipmentPartyDto;

  @IsOptional()
  @IsUUID()
  originAgencyId?: string;

  @IsOptional()
  @IsUUID()
  destinationAgencyId?: string;

  @IsOptional()
  @IsUUID()
  courierId?: string;

  /** Pays de départ (ISO 3166-1 alpha-2). */
  @IsOptional()
  @IsString()
  @Length(2, 2)
  originCountry?: string;

  /** Pays d'arrivée (ISO 3166-1 alpha-2). */
  @IsOptional()
  @IsString()
  @Length(2, 2)
  destinationCountry?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  originCity?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  destinationCity?: string;

  @IsOptional()
  @IsEnum(ShipmentPriority)
  priority?: ShipmentPriority;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10_000)
  quantity?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  weightKg?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  lengthCm?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  widthCm?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  heightCm?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  declaredValue?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  price?: number;

  @IsOptional()
  @IsEnum(Currency)
  currency?: Currency;

  @IsOptional()
  @IsEnum(PaymentStatus)
  paymentStatus?: PaymentStatus;

  @IsOptional()
  @IsEnum(PaymentMethod)
  paymentMethod?: PaymentMethod;

  @IsOptional()
  @IsISO8601()
  expectedAt?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;

  /**
   * E-mail du **propriétaire du colis**, qui reçoit le reçu de dépôt.
   *
   * Il peut différer de l'e-mail de l'expéditeur (intermédiaire) et de celui du
   * destinataire (client final) : c'est l'adresse à qui l'on rend des comptes.
   * À défaut, `sender.email` puis `recipient.email` sont utilisés.
   */
  @IsOptional()
  @IsEmail()
  @MaxLength(160)
  ownerEmail?: string;

  /**
   * Prévenir le client par e-mail (et SMS si activé) dès l'enregistrement.
   * Par défaut : vrai. Passer `false` pour saisir un colis sans notification.
   */
  @IsOptional()
  @IsBoolean()
  notifyClient?: boolean;
}

export class UpdateShipmentDto {
  @IsOptional()
  @IsUUID()
  courierId?: string;

  @IsOptional()
  @IsUUID()
  originAgencyId?: string;

  @IsOptional()
  @IsUUID()
  destinationAgencyId?: string;

  @IsOptional()
  @IsString()
  @Length(2, 2)
  originCountry?: string;

  @IsOptional()
  @IsString()
  @Length(2, 2)
  destinationCountry?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  originCity?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  destinationCity?: string;

  @IsOptional()
  @IsEnum(ShipmentPriority)
  priority?: ShipmentPriority;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  quantity?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  weightKg?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  declaredValue?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  price?: number;

  @IsOptional()
  @IsEnum(Currency)
  currency?: Currency;

  @IsOptional()
  @IsEnum(PaymentStatus)
  paymentStatus?: PaymentStatus;

  @IsOptional()
  @IsEnum(PaymentMethod)
  paymentMethod?: PaymentMethod;

  @IsOptional()
  @IsISO8601()
  expectedAt?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}

export class UpdateShipmentStatusDto {
  @IsEnum(ShipmentStatus)
  status!: ShipmentStatus;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  location?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;

  /** Identifiant de l'utilisateur interne à l'origine du changement. */
  @IsOptional()
  @IsUUID()
  createdById?: string;
}

export class ListShipmentsQueryDto {
  @IsOptional()
  @IsEnum(ShipmentStatus)
  status?: ShipmentStatus;

  @IsOptional()
  @IsEnum(ShipmentPriority)
  priority?: ShipmentPriority;

  @IsOptional()
  @IsUUID()
  senderId?: string;

  @IsOptional()
  @IsUUID()
  recipientId?: string;

  @IsOptional()
  @IsUUID()
  courierId?: string;

  /** Expéditions où le client est expéditeur *ou* destinataire. */
  @IsOptional()
  @IsUUID()
  customerId?: string;

  @IsOptional()
  @IsUUID()
  agencyId?: string;

  /** Pays d'arrivée (ISO 3166-1 alpha-2). */
  @IsOptional()
  @IsString()
  @Length(2, 2)
  destinationCountry?: string;

  /** Pays de départ (ISO 3166-1 alpha-2). */
  @IsOptional()
  @IsString()
  @Length(2, 2)
  originCountry?: string;

  /** Recherche sur le numéro de suivi ou la description. */
  @IsOptional()
  @IsString()
  @MaxLength(80)
  search?: string;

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
