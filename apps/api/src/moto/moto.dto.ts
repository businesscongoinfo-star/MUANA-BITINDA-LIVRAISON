import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsDefined,
  IsEmail,
  IsIn,
  IsInt,
  IsLatitude,
  IsLongitude,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { SubscriptionDto } from '../notifications/push.controller.js';
import { CALL_OUTCOMES, PAYERS, SIZES, type CallOutcome, type Payer, type Size } from './moto.types.js';

const PHONE = /^\+?[\d\s().-]{6,24}$/;
const PHONE_MESSAGE = 'Ce numéro de téléphone n’est pas valable.';
const MAX_AMOUNT = 100_000_000;

export class PointDto {
  @IsLatitude() lat!: number;
  @IsLongitude() lng!: number;
}

export class StopDto {
  @IsString() @MinLength(3) @MaxLength(240) address!: string;
  @IsOptional() @IsString() @MaxLength(240) details?: string | null;
  @IsOptional() @IsLatitude() lat?: number | null;
  @IsOptional() @IsLongitude() lng?: number | null;
  @IsString() @MinLength(2) @MaxLength(120) contactName!: string;
  @Matches(PHONE, { message: PHONE_MESSAGE }) contactPhone!: string;
}

export class QuoteDto {
  @IsDefined() @ValidateNested() @Type(() => PointDto) pickup!: PointDto;
  @IsDefined() @ValidateNested() @Type(() => PointDto) dropoff!: PointDto;
  @IsIn(SIZES) size!: Size;
  @IsBoolean() express!: boolean;
  /** Ville choisie à l'écran : deux villes voisines se recouvrent. */
  @IsOptional() @IsString() @MaxLength(80) zoneId?: string | null;
}

/** Prix d'une livraison en cours de saisie, par l'équipe ou un e-commerçant. */
export class RideDraftDto {
  @IsOptional() @IsString() @MaxLength(80) merchantId?: string | null;
  @IsOptional() @IsString() @MaxLength(80) zoneId?: string | null;
  /** Absent : le colis part du dépôt. */
  @IsOptional() @ValidateNested() @Type(() => PointDto) pickup?: PointDto | null;
  @IsOptional() @ValidateNested() @Type(() => PointDto) dropoff?: PointDto | null;
  @IsIn(SIZES) size!: Size;
  @IsBoolean() express!: boolean;
  @IsOptional() @IsNumber() @Min(0) @Max(500) manualKm?: number | null;
}

class RideBaseDto {
  @IsDefined() @ValidateNested() @Type(() => StopDto) dropoff!: StopDto;
  @IsString() @MinLength(2) @MaxLength(300) description!: string;
  @IsIn(SIZES) size!: Size;
  @IsBoolean() express!: boolean;
  @IsOptional() @IsString() @MaxLength(600) note?: string | null;
  @IsOptional() @IsDateString() wantedAt?: string | null;
}

/** Commande passée depuis le site, sans compte. */
export class OrderRideDto extends RideBaseDto {
  @IsOptional() @IsString() @MaxLength(80) zoneId?: string | null;
  @IsDefined() @ValidateNested() @Type(() => StopDto) pickup!: StopDto;
  @IsString() @MinLength(2) @MaxLength(120) name!: string;
  @Matches(PHONE, { message: PHONE_MESSAGE }) phone!: string;
  @IsOptional() @IsEmail({}, { message: 'Cette adresse e-mail n’est pas valable.' }) @MaxLength(160) email?: string | null;
  @IsIn(['SENDER', 'RECIPIENT']) payer!: 'SENDER' | 'RECIPIENT';
  /** Prix affiché au client : s'il a changé entre-temps, on le lui redit. */
  @IsNumber() @Min(0) @Max(MAX_AMOUNT) expectedPrice!: number;
  @IsOptional() @IsIn(['fr', 'en', 'pt']) locale?: string;
}

export class RideItemDto {
  @IsString() @MaxLength(80) productId!: string;
  @IsInt() @Min(1) @Max(10_000) quantity!: number;
}

/** Course saisie par l'équipe, ou demandée par un e-commerçant. */
export class TeamRideDto extends RideBaseDto {
  @IsOptional() @IsString() @MaxLength(80) merchantId?: string | null;
  @IsOptional() @IsString() @MaxLength(80) zoneId?: string | null;
  /** Absent pour un e-commerçant quand le colis part de notre dépôt. */
  @IsOptional() @ValidateNested() @Type(() => StopDto) pickup?: StopDto;
  @IsOptional() @IsString() @MaxLength(120) name?: string;
  @IsOptional() @Matches(PHONE, { message: PHONE_MESSAGE }) phone?: string;
  @IsOptional() @IsEmail() @MaxLength(160) email?: string | null;
  @IsOptional() @IsIn(PAYERS) payer?: Payer;
  /** L'e-commerçant n'a pas l'adresse : l'équipe la demande au destinataire. */
  @IsOptional() @IsBoolean() addressMissing?: boolean;
  @IsOptional() @IsNumber() @Min(0) @Max(MAX_AMOUNT) goodsAmount?: number;
  @IsOptional() @IsArray() @ArrayMaxSize(40) @ValidateNested({ each: true }) @Type(() => RideItemDto) items?: RideItemDto[];
  /** Distance mesurée par l'équipe quand l'adresse n'est pas sur la carte. */
  @IsOptional() @IsNumber() @Min(0) @Max(500) manualKm?: number | null;
  /** Prix imposé : super administrateur seulement. */
  @IsOptional() @IsNumber() @Min(0) @Max(MAX_AMOUNT) price?: number | null;
}

export class RideEditDto {
  @IsOptional() @ValidateNested() @Type(() => StopDto) pickup?: StopDto;
  @IsOptional() @ValidateNested() @Type(() => StopDto) dropoff?: StopDto;
  @IsOptional() @IsString() @MaxLength(600) note?: string | null;
  @IsOptional() @IsNumber() @Min(0) @Max(MAX_AMOUNT) goodsAmount?: number;
  @IsOptional() @IsIn(PAYERS) payer?: Payer;
  @IsOptional() @IsNumber() @Min(0) @Max(500) manualKm?: number;
  /** Super administrateur seulement. */
  @IsOptional() @IsNumber() @Min(0) @Max(MAX_AMOUNT) price?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(100) riderPercent?: number;
}

export class AssignDto {
  @IsOptional() @IsString() @MaxLength(80) riderId?: string | null;
}

export class CallDto {
  @IsIn(CALL_OUTCOMES) outcome!: CallOutcome;
  @IsOptional() @IsString() @MaxLength(400) note?: string | null;
}

export class MoveDto {
  @IsIn(['ACCEPTED', 'PICKED_UP', 'DELIVERED', 'FAILED', 'CANCELLED', 'REOPENED'])
  status!: 'ACCEPTED' | 'PICKED_UP' | 'DELIVERED' | 'FAILED' | 'CANCELLED' | 'REOPENED';
  @IsOptional() @IsString() @MaxLength(400) reason?: string | null;
  @IsOptional() @IsString() @MaxLength(120) receivedBy?: string | null;
  @IsOptional() @IsNumber() @Min(0) @Max(MAX_AMOUNT) goodsCollected?: number;
  @IsOptional() @IsString() @MaxLength(8) code?: string;
}

export class TrackDto {
  @IsString() @Length(6, 20) reference!: string;
  /** Clé du lien reçu, ou quatre derniers chiffres du téléphone. */
  @IsString() @Length(4, 40) key!: string;
}

export class CancelDto extends TrackDto {
  @IsOptional() @IsString() @MaxLength(300) reason?: string;
}

export class FollowRideDto extends TrackDto {
  @IsDefined() @ValidateNested() @Type(() => SubscriptionDto) subscription!: SubscriptionDto;
  @IsOptional() @IsIn(['fr', 'en', 'pt']) locale?: string;
}

export class PositionDto extends PointDto {
  @IsOptional() @IsNumber() accuracy?: number;
}

export class AvailableDto {
  @IsBoolean() available!: boolean;
}

export class RiderDto {
  @IsString() @MinLength(2) @MaxLength(120) name!: string;
  @Matches(PHONE, { message: PHONE_MESSAGE }) phone!: string;
  @IsEmail({}, { message: 'Cette adresse e-mail n’est pas valable.' }) @MaxLength(160) email!: string;
  @IsOptional() @IsString() @MaxLength(40) plate?: string | null;
  @IsOptional() @IsString() @MaxLength(80) zoneId?: string | null;
  @IsOptional() @IsNumber() @Min(0) @Max(100) percent?: number | null;
}

export class RiderEditDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(120) name?: string;
  @IsOptional() @Matches(PHONE, { message: PHONE_MESSAGE }) phone?: string;
  @IsOptional() @IsString() @MaxLength(40) plate?: string | null;
  @IsOptional() @IsString() @MaxLength(80) zoneId?: string | null;
  @IsOptional() @IsNumber() @Min(0) @Max(100) percent?: number | null;
  @IsOptional() @IsBoolean() active?: boolean;
}

export class MerchantEditDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(120) name?: string;
  @IsOptional() @IsString() @MinLength(2) @MaxLength(120) contactName?: string;
  @IsOptional() @Matches(PHONE, { message: PHONE_MESSAGE }) phone?: string;
  @IsOptional() @IsString() @MaxLength(60) country?: string | null;
  @IsOptional() @IsString() @MaxLength(120) city?: string | null;
  @IsOptional() @IsString() @MaxLength(80) zoneId?: string | null;
  @IsOptional() @IsNumber() @Min(0) @Max(MAX_AMOUNT) flatFee?: number | null;
  @IsOptional() @IsIn(['RECIPIENT', 'MERCHANT']) feePayer?: 'RECIPIENT' | 'MERCHANT';
  @IsOptional() @IsBoolean() closing?: boolean;
  @IsOptional() @IsNumber() @Min(0) @Max(MAX_AMOUNT) closingFee?: number;
  @IsOptional() @IsString() @MaxLength(600) note?: string | null;
  @IsOptional() @IsBoolean() active?: boolean;
}

export class MerchantDto extends MerchantEditDto {
  @IsNotEmpty() declare name: string;
  @IsNotEmpty() declare contactName: string;
  @IsNotEmpty() declare phone: string;
  @IsEmail({}, { message: 'Cette adresse e-mail n’est pas valable.' }) @MaxLength(160) email!: string;
}

export class ProductDto {
  @IsString() @MinLength(2) @MaxLength(160) name!: string;
  @IsOptional() @IsString() @MaxLength(60) sku?: string | null;
  @IsOptional() @IsNumber() @Min(0) @Max(MAX_AMOUNT) price?: number;
  @IsOptional() @IsInt() @Min(0) @Max(1_000_000) alertAt?: number;
  /** Stock de départ, à la création seulement. */
  @IsOptional() @IsInt() @Min(0) @Max(1_000_000) quantity?: number;
  @IsOptional() @IsBoolean() active?: boolean;
}

export class MovementDto {
  @IsIn(['IN', 'OUT', 'ADJUST']) type!: 'IN' | 'OUT' | 'ADJUST';
  /** `ADJUST` : quantité comptée, pas l'écart. */
  @IsInt() @Min(0) @Max(1_000_000) quantity!: number;
  @IsOptional() @IsString() @MaxLength(300) note?: string | null;
}

export class SettlementDto {
  @IsIn(['RIDER', 'MERCHANT']) kind!: 'RIDER' | 'MERCHANT';
  @IsString() @MaxLength(80) partyId!: string;
  @Matches(/^[A-Z]{3}$/) currency!: string;
  /** Courses vues à l'écran : une livraison arrivée depuis attend la suivante. */
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(1000) @IsString({ each: true }) rideIds!: string[];
  @IsNumber() @Min(-MAX_AMOUNT) @Max(MAX_AMOUNT) paid!: number;
  /** L'argent va sur le portefeuille de la personne, qui le retire elle-même. */
  @IsOptional() @IsBoolean() toWallet?: boolean;
  @IsOptional() @IsNumber() @Min(-MAX_AMOUNT) @Max(MAX_AMOUNT) adjustment?: number;
  @IsOptional() @IsString() @MaxLength(160) adjustmentLabel?: string | null;
  @IsOptional() @IsString() @MaxLength(60) method?: string | null;
  @IsOptional() @IsString() @MaxLength(120) reference?: string | null;
  @IsOptional() @IsString() @MaxLength(400) note?: string | null;
}

/** Virement libre (prime, avance, correction) vers un portefeuille. */
export class TransferDto {
  @IsIn(['RIDER', 'MERCHANT']) kind!: 'RIDER' | 'MERCHANT';
  @IsString() @MaxLength(80) partyId!: string;
  @Matches(/^[A-Z]{3}$/) currency!: string;
  @IsNumber() @Min(1) @Max(MAX_AMOUNT) amount!: number;
  @IsString() @MinLength(2) @MaxLength(160) label!: string;
}

export class TierDto {
  @IsNumber() @Min(0.1) @Max(500) upToKm!: number;
  @IsNumber() @Min(0) @Max(MAX_AMOUNT) price!: number;
}

const COUNTRY = /^[A-Z]{2}$/;

/** Pays entiers ou villes précises confiés à un responsable. */
export class ManagerAreasDto {
  @IsArray() @ArrayMaxSize(60) @Matches(COUNTRY, { each: true }) countries!: string[];
  @IsArray() @ArrayMaxSize(200) @IsString({ each: true }) @MaxLength(80, { each: true }) zoneIds!: string[];
}

/** Nomination : un membre déjà dans l'équipe, ou une nouvelle personne. */
export class ManagerDto extends ManagerAreasDto {
  @IsOptional() @IsString() @MaxLength(80) memberId?: string;
  @IsOptional() @IsString() @MinLength(2) @MaxLength(120) fullName?: string;
  @IsOptional() @IsEmail({}, { message: 'Cette adresse e-mail n’est pas valable.' }) @MaxLength(160) email?: string;
  @IsOptional() @Matches(PHONE, { message: PHONE_MESSAGE }) phone?: string;
}

export class ServiceCountryDto {
  @Matches(COUNTRY) code!: string;
  @IsOptional() @Matches(PHONE, { message: PHONE_MESSAGE }) phone?: string | null;
  @IsOptional() @Matches(PHONE, { message: PHONE_MESSAGE }) whatsapp?: string | null;
}

export class ZoneDto {
  @IsString() @MinLength(2) @MaxLength(80) name!: string;
  @Matches(COUNTRY, { message: 'Choisissez le pays de cette ville.' }) country!: string;
  @Matches(/^[A-Z]{3}$/) currency!: string;
  @IsBoolean() active!: boolean;
  @IsString() @MinLength(3) @MaxLength(240) depotAddress!: string;
  @IsLatitude() depotLat!: number;
  @IsLongitude() depotLng!: number;
  @IsNumber() @Min(1) @Max(200) radiusKm!: number;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(30) @ValidateNested({ each: true }) @Type(() => TierDto) tiers!: TierDto[];
  @IsNumber() @Min(0) @Max(MAX_AMOUNT) extraPerKm!: number;
  @IsNumber() @Min(0) @Max(MAX_AMOUNT) mediumFee!: number;
  @IsNumber() @Min(0) @Max(MAX_AMOUNT) largeFee!: number;
  @IsNumber() @Min(0) @Max(MAX_AMOUNT) expressFee!: number;
  @IsNumber() @Min(0) @Max(300) nightPercent!: number;
  @IsInt() @Min(0) @Max(23) nightFrom!: number;
  @IsInt() @Min(0) @Max(23) nightTo!: number;
  @IsNumber() @Min(0) @Max(10_000) roundTo!: number;
}

export class MotoSettingsDto {
  @IsOptional() @IsArray() @ArrayMaxSize(60) @ValidateNested({ each: true }) @Type(() => ServiceCountryDto) countries?: ServiceCountryDto[];
  @IsOptional() @IsNumber() @Min(0) @Max(100) riderPercent?: number;
  @IsOptional() @IsArray() @ArrayMaxSize(10) @IsEmail({}, { each: true, message: 'Une adresse e-mail n’est pas valable.' }) notifyEmails?: string[];
  @IsOptional() @IsArray() @ArrayMaxSize(10) @Matches(PHONE, { each: true, message: PHONE_MESSAGE }) notifyPhones?: string[];
  @IsOptional() @IsBoolean() requireCode?: boolean;
  @IsOptional() @IsBoolean() smsCustomers?: boolean;
  @IsOptional() @IsBoolean() instantPayouts?: boolean;
  @IsOptional() @IsInt() @Min(0) @Max(10_000_000) instantLimit?: number;
}
