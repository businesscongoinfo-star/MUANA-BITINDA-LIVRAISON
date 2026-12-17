import { Type } from 'class-transformer';
import { CARGO_CATEGORIES, type CargoCategory } from '../common/cargo.js';
import {
  IsArray,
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
  IncidentType,
  PaymentMethod,
  PaymentStatus,
  ShipmentPriority,
  ShipmentStatus,
} from '../common/enums.js';
import { ServiceLevel, TransportMode } from '../common/transit.js';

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

/**
 * Ligne de frais supplémentaire (taxes, manutention, kilos supplémentaires…).
 *
 * `price` reçu par l'API reste le **prix de base** : le total enregistré est
 * calculé côté serveur (`base + somme des lignes`), jamais ressaisi.
 */
export class ShipmentExtraDto {
  @IsString()
  @MaxLength(120)
  label!: string;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  amount!: number;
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

  /** Entrepôt / bureau d'origine (facultatif : le colis peut venir d'un fournisseur). */
  @IsOptional()
  @IsUUID()
  originAgencyId?: string;

  /**
   * Bureau de destination — **obligatoire**.
   *
   * C'est la règle centrale de la vague 4 : un colis sans bureau d'arrivée
   * n'apparaît dans le tableau de bord de personne à l'arrivée, et le client
   * n'a aucun interlocuteur local. On refuse donc la saisie plutôt que de créer
   * un dossier orphelin. L'erreur explique quoi choisir.
   */
  @IsUUID(undefined, {
    message:
      'Choisissez le bureau de destination : c\'est lui qui recevra le colis ' +
      'et le remettra au client.',
  })
  destinationAgencyId!: string;

  @IsOptional()
  @IsUUID()
  courierId?: string;

  /**
   * Bureaux de transit, dans l'ordre (ex. Dubaï entre la Chine et le Congo).
   * Chacun voit le dossier et doit confirmer la réception physique.
   */
  @IsOptional()
  @IsUUID(undefined, { each: true })
  itinerary?: string[];

  /** Mode de transport (maritime, aérien, routier, ferroviaire). */
  @IsOptional()
  @IsEnum(TransportMode)
  transportMode?: TransportMode;

  /** Niveau de service. */
  @IsOptional()
  @IsEnum(ServiceLevel)
  serviceLevel?: ServiceLevel;

  /** Conteneur / groupage auquel le colis est rattaché. */
  @IsOptional()
  @IsUUID()
  containerId?: string;

  /** Fournisseur chez qui la marchandise a été achetée (sourcing Chine…). */
  @IsOptional()
  @IsString()
  @MaxLength(160)
  supplier?: string;

  /** Référence commerciale du client (n° de commande, code interne). */
  @IsOptional()
  @IsString()
  @MaxLength(80)
  clientRef?: string;

  /** Volume déclaré, en mètres cubes. */
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  volumeM3?: number;

  /**
   * Photo du colis.
   *
   * Envoyée par `POST /api/files/photo` (appareil photo ou galerie) : c'est
   * l'URL signée renvoyée par notre stockage qui est enregistrée ici. La
   * longueur est généreuse parce qu'une URL signée porte sa signature.
   */
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  photoUrl?: string;

  /** Date de réception physique chez l'expéditeur / à l'entrepôt. */
  @IsOptional()
  @IsISO8601()
  receivedAt?: string;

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

  /**
   * Nature de la marchandise (`COSMETICS`, `MEDICINES`, `FOOD`…).
   *
   * Elle ne change pas le colis lui-même, mais le **prix** : cosmétiques,
   * médicaments et vivres portent un supplément réglé dans la grille. Un
   * `PATCH` sans ce champ conserve la valeur déjà enregistrée.
   */
  @IsOptional()
  @IsIn(CARGO_CATEGORIES)
  cargoCategory?: CargoCategory;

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

  /** Frais en plus du prix de base (taxes, kilos, manutention…). */
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ShipmentExtraDto)
  extras?: ShipmentExtraDto[];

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

  /**
   * Nature de la marchandise (`COSMETICS`, `MEDICINES`, `FOOD`…).
   *
   * Elle ne change pas le colis lui-même, mais le **prix** : cosmétiques,
   * médicaments et vivres portent un supplément réglé dans la grille. Un
   * `PATCH` sans ce champ conserve la valeur déjà enregistrée.
   */
  @IsOptional()
  @IsIn(CARGO_CATEGORIES)
  cargoCategory?: CargoCategory;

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

  /** Lignes de frais : si fournies, le total est recalculé avec le prix de base. */
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ShipmentExtraDto)
  extras?: ShipmentExtraDto[];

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

  /** Bureaux de transit, dans l'ordre. */
  @IsOptional()
  @IsUUID(undefined, { each: true })
  itinerary?: string[];

  @IsOptional()
  @IsEnum(TransportMode)
  transportMode?: TransportMode;

  @IsOptional()
  @IsEnum(ServiceLevel)
  serviceLevel?: ServiceLevel;

  @IsOptional()
  @IsUUID()
  containerId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  supplier?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  clientRef?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  volumeM3?: number;

  /** Photo du colis (URL signée du stockage, jamais un lien saisi à la main). */
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  photoUrl?: string;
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
  /** Mode de transport (filtre du tableau de bord). */
  @IsOptional()
  @IsEnum(TransportMode)
  transportMode?: TransportMode;

  /** Colis d'un conteneur / groupage donné. */
  @IsOptional()
  @IsUUID()
  containerId?: string;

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
