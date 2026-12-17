import {
  IsIn,
  IsISO8601,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

/** Types d'écriture de caisse manuelle. */
export type FinanceEntryType = 'RECETTE' | 'DEPENSE';

/**
 * Écriture de caisse manuelle (page Finance).
 *
 * Une recette est de l'argent reçu hors du circuit colis (versement,
 * règlement saisi au guichet) ; une dépense, un frais payé (transport,
 * douane, achat). Les deux alimentent les indicateurs de l'écran.
 */
export class CreateFinanceEntryDto {
  @IsIn(['RECETTE', 'DEPENSE'])
  type!: FinanceEntryType;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(1_000_000_000)
  amount!: number;

  /** Code devise ISO sur3 lettres (USD, XAF, CNY…), insensible à la casse. */
  @IsString()
  @Length(3, 3)
  currency!: string;

  /** Jour de l'écriture (`YYYY-MM-DD`). */
  @IsISO8601()
  date!: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;

  /** Agence d'attributon (facultative) : permet le filtre « par agence ». */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  agencyId?: string;
}

/**
 * Encaissement manuel d'un colis depuis l'écran Finance.
 *
 * Le rôle finance ne dispose pas de `shipments.update` : cette route dédiée,
 * gardée par `finance.manage`, suffit à encaisser sans ouvrir l'édition
 * complète des colis.
 */
export class RecordPaymentDto {
  @IsString()
  @MinLength(3)
  @MaxLength(64)
  trackingNumber!: string;

  /** Montant reçu ; omis = solde restant. */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(1_000_000_000)
  amount?: number;
}
