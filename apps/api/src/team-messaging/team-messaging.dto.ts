import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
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
 * Objets d'entrée de la messagerie interne.
 *
 * Deux façons de joindre un collègue, et elles se valent :
 *  - **directement** (`recipientId`) : la conversation privée à deux ;
 *  - **par groupe** (`participantIds`) : un groupe de travail nommé, pour une
 *    rotation d'équipe ou un dossier partagé.
 *
 * Le modèle est volontairement plat (une conversation = des participants +
 * des messages) : il n'y a pas de « serveur » à administrer, et ajouter un
 * membre à un groupe ne demande aucune migration.
 */

/** Nature d'un message : un mot d'équipe, ou un dossier de colis à traiter. */
export const INTERNAL_MESSAGE_KINDS = ['MESSAGE', 'SHIPMENT', 'URGENT'] as const;
export type InternalMessageKind = (typeof INTERNAL_MESSAGE_KINDS)[number];

export class CreateInternalThreadDto {
  /** Collègue joint en direct. Ignoré si `participantIds` est fourni. */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  recipientId?: string;

  /** Groupe : plusieurs collègues d'un coup. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  participantIds?: string[];

  /** Titre du groupe (« Rotation Douala », « Dossier conteneur 12 »). */
  @IsOptional()
  @IsString()
  @MaxLength(120)
  subject?: string;

  @IsOptional()
  @IsIn(INTERNAL_MESSAGE_KINDS as unknown as string[])
  kind?: InternalMessageKind;

  /** Colis dont on parle, quand le message porte sur un dossier précis. */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  shipmentId?: string;

  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  message!: string;
}

export class ReplyInternalThreadDto {
  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  message!: string;
}

/** Membres que l'on peut ajouter à une conversation. */
export class ListColleaguesQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  search?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  agencyId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  limit?: number;
}
