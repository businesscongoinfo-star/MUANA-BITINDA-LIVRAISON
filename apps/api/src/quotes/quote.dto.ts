import { Type } from 'class-transformer';
import {
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

/**
 * Demande de devis envoyée depuis la vitrine.
 *
 * Ce sont des **données de prospection**, pas des colis : rien n'est créé dans
 * les expéditions tant qu'un agent n'a pas transformé le devis en dossier.
 * Les champs reprennent exactement le formulaire public — un champ demandé au
 * client mais absent ici serait un formulaire qui ne transmet rien.
 */

/** Transports proposés au client. */
export const QUOTE_MODES = [
  'AIR',
  'SEA',
  'ROAD',
  'RAIL',
  'GROUPAGE',
  'CONTAINER',
  'LOCAL',
  'A_CONFIRMER',
] as const;
export type QuoteMode = (typeof QUOTE_MODES)[number];

/** Suites données par l'équipe commerciale. */
export const QUOTE_STATUSES = [
  'NEW',
  'IN_PROGRESS',
  'QUOTED',
  'WON',
  'LOST',
  'CANCELLED',
] as const;
export type QuoteStatus = (typeof QUOTE_STATUSES)[number];

export class CreateQuoteDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  fullName!: string;

  @IsString()
  @MinLength(6)
  @MaxLength(32)
  phone!: string;

  @IsEmail()
  @MaxLength(160)
  email!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(80)
  originCountry!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(80)
  originCity!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(80)
  destinationCountry!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(80)
  destinationCity!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  goodsType!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100000)
  packages?: number;

  /** Poids total en kilogrammes. */
  @IsOptional()
  @Type(() => Number)
  @Min(0)
  @Max(1000000)
  weightKg?: number;

  /** Volume total en mètres cubes. */
  @IsOptional()
  @Type(() => Number)
  @Min(0)
  @Max(10000)
  volumeM3?: number;

  @IsIn(QUOTE_MODES as unknown as string[])
  mode!: QuoteMode;

  /** Date souhaitée, au format `AAAA-MM-JJ` (champ `date` du navigateur). */
  @IsOptional()
  @IsString()
  @MaxLength(10)
  desiredDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  /** URLs de photos ou documents déjà envoyés via `POST /files/photo`. */
  @IsOptional()
  @IsString({ each: true })
  @MaxLength(2048, { each: true })
  attachments?: string[];

  /**
   * Champ piège invisible.
   *
   * Un robot remplit tous les champs qu'il trouve ; un humain ne voit pas
   * celui-ci. S'il est rempli, la demande est refusée en silence (200, mais
   * rien n'est enregistré) : signaler l'erreur aiderait le spammeur à adapter.
   */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  company?: string;
}

/** Mise à jour du suivi commercial (réservée à l'équipe). */
export class UpdateQuoteDto {
  @IsOptional()
  @IsIn(QUOTE_STATUSES as unknown as string[])
  status?: QuoteStatus;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  assignedTo?: string;

  /** Montant proposé au client (facultatif : un devis peut être « à étudier »). */
  @IsOptional()
  @Type(() => Number)
  @Min(0)
  quotedAmount?: number;

  @IsOptional()
  @IsString()
  @MaxLength(8)
  currency?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  internalNote?: string;
}

export class ListQuotesQueryDto {
  @IsOptional()
  @IsIn(QUOTE_STATUSES as unknown as string[])
  status?: QuoteStatus;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  search?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  pageSize?: number;
}
