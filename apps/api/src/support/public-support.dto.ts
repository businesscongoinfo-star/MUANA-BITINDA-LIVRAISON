import {
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { SUPPORT_TOPICS, SUPPORT_STATUSES, type SupportTopic, type SupportStatus } from './support.dto.js';

/**
 * Contractes du support **public** (sans compte).
 *
 * Le visiteur saisit lui-même son nom et son e-mail : ils sont donc bornés et
 * validés ici, et jamais réutilisés pour retrouver une fiche client existante.
 * Un ticket public n'ouvre aucun accès à un compte.
 */

/** Question posée à l'assistant public. */
export class PublicAssistantQueryDto {
  @IsString()
  @MinLength(2)
  @MaxLength(1000)
  question!: string;
}

/** Ouverture d'un ticket depuis le site, sans compte. */
export class CreatePublicTicketDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  fullName!: string;

  @IsEmail({}, { message: 'Indiquez une adresse e-mail valide : c’est là que la réponse arrive.' })
  @MaxLength(180)
  email!: string;

  /** Facultatif, mais c'est le moyen le plus rapide de rappeler un client. */
  @IsOptional()
  @IsString()
  @MaxLength(32)
  phone?: string;

  @IsString()
  @MinLength(3)
  @MaxLength(140)
  subject!: string;

  @IsString()
  @MinLength(10)
  @MaxLength(4000)
  message!: string;

  @IsOptional()
  @IsIn(SUPPORT_TOPICS as unknown as string[])
  topic?: SupportTopic;

  /** Question de l'assistant restée sans réponse, conservée pour le contexte. */
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  question?: string;
}

/** Réponse de l'équipe à un ticket public. */
export class StaffPublicReplyDto {
  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  message!: string;

  @IsOptional()
  @IsIn(SUPPORT_STATUSES as unknown as string[])
  status?: SupportStatus;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  internalNote?: string;
}
