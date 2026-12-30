import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import type { MobileOperator } from './monerails.service.js';

/** Plus petit retrait Mobile Money accepté, en francs CFA. */
export const MIN_PAYOUT = 500;

/**
 * `MOBILE` : Mobile Money au Congo, envoyé par MonéRails. `BANK` : virement
 * fait par l'entreprise hors du site, puis enregistré avec sa référence.
 */
export type PayoutMethod = 'MOBILE' | 'BANK';

/** Demande de retrait d'un vendeur : montant en unités entières. */
export class RequestPayoutDto {
  @IsInt()
  @Min(1)
  @Max(1_000_000_000)
  amount!: number;

  /** Devise du solde retiré (défaut : franc CFA). */
  @IsOptional()
  @IsString()
  @Length(3, 3)
  currency?: string;

  @IsOptional()
  @IsIn(['MOBILE', 'BANK'])
  method?: PayoutMethod;

  @ValidateIf((dto: RequestPayoutDto) => dto.method !== 'BANK')
  @IsString()
  @MaxLength(24)
  phone!: string;

  /** Banque et numéro de compte, pour un virement. */
  @ValidateIf((dto: RequestPayoutDto) => dto.method === 'BANK')
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  bankName?: string;

  @ValidateIf((dto: RequestPayoutDto) => dto.method === 'BANK')
  @IsString()
  @MinLength(5)
  @MaxLength(40)
  accountNumber?: string;

  /** Nom du titulaire du compte Mobile Money. */
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  recipientName!: string;

  @IsOptional()
  @IsIn(['MTN', 'AIRTEL'])
  operator?: MobileOperator;

  /** Clé du formulaire : un double clic ne crée qu'une demande. */
  @IsString()
  @MinLength(8)
  @MaxLength(80)
  clientKey!: string;
}

/** Décaissement saisi par la direction (fournisseur, employé, remboursement…). */
export class CreatePayoutDto extends RequestPayoutDto {
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  reason!: string;
}

/** Virement fait : la référence de la banque sert de preuve. */
export class SettlePayoutDto {
  @IsString()
  @MinLength(3)
  @MaxLength(80)
  reference!: string;
}

export class RefusePayoutDto {
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  note!: string;
}
