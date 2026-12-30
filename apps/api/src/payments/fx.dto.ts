import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Length,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { GATEWAY_COUNTRIES } from './gateway-countries.js';

export class CountryFeeDto {
  @IsIn(Object.keys(GATEWAY_COUNTRIES))
  code!: string;

  @IsBoolean()
  active!: boolean;

  /** Frais de transaction, en points de base (150 = 1,5 %). */
  @IsInt()
  @Min(0)
  @Max(3000)
  feeBps!: number;

  /** Frais fixe par paiement, en unités de la devise du pays. */
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  feeFixed!: number;

  /** Marge de change, appliquée seulement quand la devise change. */
  @IsInt()
  @Min(0)
  @Max(3000)
  conversionBps!: number;
}

export class UpdateFxDto {
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(60)
  @ValidateNested({ each: true })
  @Type(() => CountryFeeDto)
  countries?: CountryFeeDto[];

  /** Unités de chaque devise pour 1 dollar US. */
  @IsOptional()
  @IsObject()
  rates?: Record<string, number>;

  @IsOptional()
  @IsBoolean()
  autoRates?: boolean;
}

export class QuoteQueryDto {
  @IsString()
  @Length(2, 2)
  country!: string;

  @IsString()
  @Length(3, 3)
  currency!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100_000_000_000)
  cents!: number;
}
