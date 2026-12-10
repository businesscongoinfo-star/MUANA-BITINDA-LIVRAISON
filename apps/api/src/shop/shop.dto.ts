import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

/**
 * Boutique : produits publiés et commandes.
 *
 * Les prix sont en **centimes** (entier) : un prix flottant finit toujours par
 * afficher 12,000000001 sur une facture. La devise accompagne le prix parce
 * qu'une boutique transfrontalière ne peut pas supposer une seule monnaie.
 */

export const SHOP_CURRENCIES = ['USD', 'EUR', 'CDF', 'XAF', 'XOF', 'NGN'] as const;

/** Suites données par l'équipe à une commande. */
export const ORDER_STATUSES = [
  'NEW',
  'CONFIRMED',
  'PREPARING',
  'READY',
  'DELIVERED',
  'CANCELLED',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export class CreateProductDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  /** Description libre affichée sur la fiche produit. */
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100_000_000)
  priceCents!: number;

  @IsOptional()
  @IsIn(SHOP_CURRENCIES)
  currency?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  imageUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  sku?: string;

  /** Stock restant ; `null` = stock non suivi (service, précommande). */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  stock?: number | null;

  /** L'équipe peut enregistrer un brouillon et publier plus tard. */
  @IsOptional()
  @IsBoolean()
  published?: boolean;

  /** Ordre d'affichage dans la vitrine (croissant). */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  sortOrder?: number;
}

export class UpdateProductDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100_000_000)
  priceCents?: number;

  @IsOptional()
  @IsIn(SHOP_CURRENCIES)
  currency?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  imageUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  sku?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  stock?: number | null;

  @IsOptional()
  @IsBoolean()
  published?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  sortOrder?: number;
}

/** Une ligne de commande : le produit et la quantité, rien de plus. */
export class OrderLineDto {
  @IsString()
  @MinLength(6)
  @MaxLength(64)
  productId!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(999)
  quantity!: number;
}

export class CreateOrderDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  fullName!: string;

  @IsString()
  @MinLength(6)
  @MaxLength(32)
  phone!: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(160)
  email?: string;

  /** Bureau de retrait souhaité (identifiant d'agence publiée). */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  pickupAgencyId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  address?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  city?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2)
  country?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;

  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => OrderLineDto)
  lines!: OrderLineDto[];

  /**
   * Clé d'idempotence produite par le navigateur.
   *
   * C'est elle qui rend la commande rejouable depuis le hors-ligne : si la
   * même clé arrive deux fois (envoi rejoué au retour du réseau), la commande
   * existante est renvoyée au lieu d'en créer une seconde.
   */
  @IsOptional()
  @IsString()
  @MaxLength(80)
  clientKey?: string;

  /** Champ piège anti-robot, comme le formulaire de devis. */
  @IsOptional()
  @IsString()
  @MaxLength(120)
  company?: string;
}

export class ListOrdersQueryDto {
  @IsOptional()
  @IsIn(ORDER_STATUSES)
  status?: OrderStatus;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  search?: string;
}

export class UpdateOrderDto {
  @IsOptional()
  @IsIn(ORDER_STATUSES)
  status?: OrderStatus;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  internalNote?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  totalCents?: number;
}
