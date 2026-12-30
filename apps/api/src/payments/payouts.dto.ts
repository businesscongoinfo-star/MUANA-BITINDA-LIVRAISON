import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';
import type { MobileOperator } from './monerails.service.js';

/** Plus petit retrait accepté, en francs CFA. */
export const MIN_PAYOUT = 500;

/** Demande de retrait d'un vendeur : montant en francs CFA entiers. */
export class RequestPayoutDto {
  @IsInt()
  @Min(MIN_PAYOUT)
  @Max(10_000_000)
  amount!: number;

  @IsString()
  @MaxLength(24)
  phone!: string;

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

export class RefusePayoutDto {
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  note!: string;
}
