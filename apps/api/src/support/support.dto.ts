import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { Currency } from '../common/enums.js';

/**
 * Support client : fils de discussion et réclamations.
 *
 * Un client écrit depuis son espace ; l'équipe répond depuis le tableau de
 * bord. Le fil est borné au titulaire (règle 404, jamais 403) : un identifiant
 * deviné ne permet pas de lire la conversation d'un autre client.
 */

/** Motifs proposés par le formulaire (une liste figée évite le texte libre). */
export const SUPPORT_TOPICS = [
  'COLIS',
  'RECLAMATION',
  'DEVIS',
  'PAIEMENT',
  'LIVRAISON',
  'AUTRE',
] as const;

export type SupportTopic = (typeof SUPPORT_TOPICS)[number];

export const SUPPORT_TOPIC_LABELS: Record<SupportTopic, string> = {
  COLIS: 'Question sur un colis',
  RECLAMATION: 'Réclamation',
  DEVIS: 'Devis et tarifs',
  PAIEMENT: 'Paiement',
  LIVRAISON: 'Livraison et collecte',
  AUTRE: 'Autre demande',
};

/** Statuts d'un fil : le client voit où en est sa demande. */
export const SUPPORT_STATUSES = ['OPEN', 'PENDING', 'RESOLVED'] as const;
export type SupportStatus = (typeof SUPPORT_STATUSES)[number];

export const SUPPORT_STATUS_LABELS: Record<SupportStatus, string> = {
  OPEN: 'Ouverte',
  PENDING: 'En attente du client',
  RESOLVED: 'Résolue',
};

/** Gravité d'une réclamation : sert à l'équipe à prioriser, pas au client. */
export const CLAIM_SEVERITIES = ['LOW', 'NORMAL', 'HIGH'] as const;
export type ClaimSeverity = (typeof CLAIM_SEVERITIES)[number];

/** Ouverture d'un fil de support. */
export class CreateSupportThreadDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  subject!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(4000)
  message!: string;

  @IsOptional()
  @IsIn(SUPPORT_TOPICS as unknown as string[])
  topic?: SupportTopic;

  /** Colis concerné (facultatif) : vérifié comme appartenant au client. */
  @IsOptional()
  @IsString()
  @MaxLength(60)
  shipmentId?: string;

  /** Vrai quand le message ouvre une **réclamation** (litige). */
  @IsOptional()
  @IsBoolean()
  claim?: boolean;

  @IsOptional()
  @IsIn(CLAIM_SEVERITIES as unknown as string[])
  severity?: ClaimSeverity;

  /** Montant réclamé, quand il est connu (remboursement partiel, avarie). */
  @IsOptional()
  @IsString()
  @MaxLength(32)
  claimedAmount?: string;

  @IsOptional()
  @IsIn(['XAF', 'XOF', 'CDF', 'USD', 'EUR', 'CNY', 'AED', 'TRY', 'NGN', 'GBP', 'ZAR', 'AOA', 'RWF', 'KES', 'MAD'])
  currency?: Currency;
}

/** Réponse du client dans un fil existant. */
export class ReplySupportThreadDto {
  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  message!: string;
}

/** Réponse de l'équipe (route réservée à la permission `support.manage`). */
export class StaffReplyDto extends ReplySupportThreadDto {
  @IsOptional()
  @IsIn(SUPPORT_STATUSES as unknown as string[])
  status?: SupportStatus;

  /** Note interne : jamais renvoyée au client. */
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  internalNote?: string;
}
