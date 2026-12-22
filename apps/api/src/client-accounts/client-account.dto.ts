import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { Type } from 'class-transformer';
import { Currency, CustomerType } from '../common/enums.js';

/**
 * Comptes clients.
 *
 * Un compte se crée **depuis l'extérieur** (`POST /api/public/register`), puis
 * le client retrouve ses colis dans son espace : le téléphone seul ne suffit
 * plus à lire un carnet d'adresses.
 */

/** Inscription d'un particulier ou d'une entreprise. */
export class RegisterCustomerDto {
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

  /** Numéro d'identification fiscale (entreprises). */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  taxId?: string;

  /**
   * Pays de rattachement choisi à l'inscription.
   *
   * Il détermine les agences proposées et l'agence de collecte par défaut. Il
   * est enregistré sur le compte, pas sur le colis.
   */
  @IsOptional()
  @IsString()
  @MaxLength(2)
  country?: string;
}

/**
 * Inscription depuis le formulaire public.
 *
 * Le mot de passe est exigé ici (et non dans `RegisterCustomerDto`) pour que
 * la création d'un client **au guichet** reste possible sans mot de passe.
 */
export class RegisterWithPasswordDto extends RegisterCustomerDto {
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password!: string;
}

/** Connexion : e-mail + mot de passe du compte Firebase du client. */
export class LoginCustomerDto {
  @IsEmail()
  @MaxLength(160)
  email!: string;

  @IsString()
  @MinLength(6)
  @MaxLength(128)
  password!: string;
}

/**
 * Demande de livraison.
 *
 * Le client décrit ce qu'il veut envoyer et où : l'agence reçoit la demande,
 * la chiffre et la transforme en expédition. Aucune expédition n'est créée
 * directement par le client — il ne connaît ni le tarif ni le poids facturé.
 */
export class CreateDeliveryRequestDto {
  /** Destinataire (nom + téléphone au minimum). */
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  recipientName!: string;

  @IsString()
  @MinLength(6)
  @MaxLength(32)
  recipientPhone!: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  recipientCity?: string;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  recipientAddress?: string;

  @IsString()
  @MinLength(2)
  @MaxLength(400)
  description!: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1000)
  @Type(() => Number)
  quantity?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1_000_000)
  @Type(() => Number)
  weightKg?: number;

  /** Ville de collecte (si la collecte se fait chez le client). */
  @IsOptional()
  @IsString()
  @MaxLength(80)
  pickupCity?: string;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  pickupAddress?: string;

  @IsOptional()
  @IsBoolean()
  pickupRequested?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  preferredDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(600)
  notes?: string;
}

/** Traitement d'une demande par l'agence. */
export class UpdateDeliveryRequestDto {
  @IsOptional()
  @IsEnum(['PENDING', 'REVIEWING', 'QUOTED', 'ACCEPTED', 'REJECTED', 'COMPLETED'])
  status?: 'PENDING' | 'REVIEWING' | 'QUOTED' | 'ACCEPTED' | 'REJECTED' | 'COMPLETED';

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Type(() => Number)
  quotedPrice?: number;

  @IsOptional()
  @IsEnum(Currency)
  quotedCurrency?: Currency;

  @IsOptional()
  @IsString()
  @MaxLength(600)
  reply?: string;
}

/**
 * Mise à jour de sa propre fiche client.
 *
 * Un client corrige ses coordonnées depuis son espace. Il ne touche ni à son
 * `uid`, ni à son statut, ni à son rôle : ces champs ne sont pas dans le DTO.
 */
export class UpdateOwnAccountDto {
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
  @IsString()
  @MaxLength(80)
  city?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2)
  country?: string;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  address?: string;

  @IsOptional()
  @IsEnum(CustomerType)
  type?: CustomerType;
}

/** Confirmation d'adresse e-mail par le code reçu par mail. */
export class VerifyEmailDto {
  @IsEmail()
  @MaxLength(160)
  email!: string;

  @IsString()
  @MinLength(6)
  @MaxLength(6)
  code!: string;
}

/** Renvoi d'un code de vérification. */
export class ResendVerificationDto {
  @IsEmail()
  @MaxLength(160)
  email!: string;
}
