import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { CustomerType } from '../common/enums.js';

/**
 * Préférences de contact d'un client (vague 5, point 6 du cahier des charges).
 *
 * WhatsApp s'ajoute aux deux canaux existants. La règle de consentement est
 * simple : **absent = accepté** (un client qui n'a rien dit reçoit ses
 * notifications), `false` = refus explicite. Un « STOP » reçu sur WhatsApp
 * écrit `whatsapp: false` ici, et l'envoi manuel comme l'automatique
 * respectent immédiatement le choix.
 */
export class NotificationPrefsDto {
  @IsOptional()
  @IsBoolean()
  whatsapp?: boolean;

  @IsOptional()
  @IsBoolean()
  sms?: boolean;

  @IsOptional()
  @IsBoolean()
  email?: boolean;
}

export class CreateCustomerDto {
  @IsOptional()
  @IsEnum(CustomerType)
  type?: CustomerType;

  @IsString()
  @MinLength(2)
  @MaxLength(160)
  fullName!: string;

  @IsString()
  @MinLength(6)
  @MaxLength(32)
  phone!: string;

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

  /**
   * Pays du client (ISO 3166-1 alpha-2).
   *
   * Pourquoi c'est structurant : sans pays, deux clients homonymes de deux
   * pays voisins étaient indiscernables au téléphone, et l'indicatif affiché
   * au guichet ne correspondait pas toujours au numéro saisi. Le pays porte
   * donc aussi la langue d'échange (voir `preferredLocale`).
   */
  @IsOptional()
  @IsString()
  @MaxLength(2)
  country?: string;

  /**
   * Langue de correspondance : `fr`, `en` ou `pt`.
   *
   * Un client de Luanda ne reçoit pas ses avis en français. Le champ reste
   * facultatif : à défaut, la langue se déduit du pays.
   */
  @IsOptional()
  @IsString()
  @MaxLength(5)
  preferredLocale?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  taxId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;

  /** Accepte ou refuse chaque canal de notification. */
  @IsOptional()
  notificationPrefs?: NotificationPrefsDto;
}

export class UpdateCustomerDto {
  @IsOptional()
  @IsEnum(CustomerType)
  type?: CustomerType;

  @IsOptional()
  @IsString()
  @MinLength(2)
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

  /**
   * Pays du client (ISO 3166-1 alpha-2).
   *
   * Pourquoi c'est structurant : sans pays, deux clients homonymes de deux
   * pays voisins étaient indiscernables au téléphone, et l'indicatif affiché
   * au guichet ne correspondait pas toujours au numéro saisi. Le pays porte
   * donc aussi la langue d'échange (voir `preferredLocale`).
   */
  @IsOptional()
  @IsString()
  @MaxLength(2)
  country?: string;

  /**
   * Langue de correspondance : `fr`, `en` ou `pt`.
   *
   * Un client de Luanda ne reçoit pas ses avis en français. Le champ reste
   * facultatif : à défaut, la langue se déduit du pays.
   */
  @IsOptional()
  @IsString()
  @MaxLength(5)
  preferredLocale?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  taxId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  /** Accepte ou refuse chaque canal de notification. */
  @IsOptional()
  notificationPrefs?: NotificationPrefsDto;
}

export class ListCustomersQueryDto {
  /** Recherche sur le nom, le téléphone ou l'email. */
  @IsOptional()
  @IsString()
  @MaxLength(80)
  search?: string;

  /**
   * Recherche exacte par téléphone (9 derniers chiffres comparés).
   *
   * Utilisée par l'espace client public : parcourir les pages ne suffirait
   * pas, la recherche doit porter sur **tous** les clients, pas seulement sur
   * la première page.
   */
  @IsOptional()
  @IsString()
  @MaxLength(32)
  phone?: string;

  @IsOptional()
  @IsEnum(CustomerType)
  type?: CustomerType;

  /** Restreint à un pays (ISO 3166-1 alpha-2). */
  @IsOptional()
  @IsString()
  @MaxLength(2)
  country?: string;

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
