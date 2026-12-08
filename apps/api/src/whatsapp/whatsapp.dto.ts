import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { WHATSAPP_TEXT_MAX } from './whatsapp.js';

/** Réglages modifiables par le Super Administrateur. */
export class UpdateWhatsappSettingsDto {
  @IsOptional() @IsBoolean() enabled?: boolean;
  @IsOptional() @IsBoolean() automaticEnabled?: boolean;
  @IsOptional() @IsBoolean() manualEnabled?: boolean;
  @IsOptional() @IsString() @MaxLength(64) phoneNumberId?: string;
  @IsOptional() @IsString() @MaxLength(64) businessAccountId?: string;
  @IsOptional() @IsString() @MaxLength(120) displayName?: string;
  @IsOptional() @IsString() @MaxLength(10) language?: string;
  @IsOptional() @IsString() @MaxLength(120) templateName?: string;
  @IsOptional() @IsArray() @IsString({ each: true }) allowedEvents?: string[];
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  allowedAgencyIds?: string[];
  @IsOptional()
  @IsObject()
  agencyOverrides?: Record<
    string,
    { enabled?: boolean; automaticEnabled?: boolean }
  >;
}

/** Aperçu du message avant envoi (aucun envoi). */
export class PreviewWhatsappDto {
  @IsUUID() shipmentId!: string;
  /** Événement choisi dans la liste (facultatif : texte par défaut sinon). */
  @IsOptional() @IsString() @MaxLength(40) event?: string;
  /** Texte déjà modifié par l'agent, s'il en a un. */
  @IsOptional() @IsString() @MaxLength(WHATSAPP_TEXT_MAX) body?: string;
}

/** Confirmation d'envoi manuel. */
export class SendWhatsappDto extends PreviewWhatsappDto {
  /** L'agent reconnaît avoir relu le message. */
  @IsOptional() @IsBoolean() confirmed?: boolean;
}

/** Relance d'un message en échec. */
export class RetryWhatsappDto {
  @IsUUID() id!: string;
}

/** Traitement de la file WhatsApp. */
export class RunWhatsappDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
}

/** Gestion du consentement d'un client. */
export class ConsentWhatsappDto {
  @IsUUID() customerId!: string;
  @IsBoolean() allowed!: boolean;
}

/** Filtres du centre de notifications. */
export class ListWhatsappQueryDto {
  @IsOptional() @IsString() @MaxLength(32) status?: string;
  @IsOptional() @IsUUID() shipmentId?: string;
  @IsOptional() @IsUUID() agencyId?: string;
  @IsOptional() @IsString() @MaxLength(40) event?: string;
  @IsOptional() @IsIn(['AUTOMATIC', 'MANUAL']) mode?: 'AUTOMATIC' | 'MANUAL';
  @IsOptional() @IsString() @MaxLength(80) search?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;
}

/** Statistiques du Super Administrateur. */
export class WhatsappStatsQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(365) days?: number;
  @IsOptional() @IsUUID() agencyId?: string;
}

/** Texte d'un message (envoi manuel direct, sans aperçu préalable). */
export class SendRawWhatsappDto {
  @IsUUID() shipmentId!: string;
  @IsString() @MinLength(1) @MaxLength(WHATSAPP_TEXT_MAX) body!: string;
  @IsOptional() @IsString() @MaxLength(40) event?: string;
}
