import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  Min,
} from 'class-validator';

/**
 * Questions fréquentes, administrables.
 *
 * Elles vivent en base (collection `faq`) et non dans le code : ajouter «
 * Comment transporter un conteneur ? » ne doit pas demander un déploiement.
 * La réponse est du texte simple ; le HTML n'est jamais rendu tel quel.
 */
export class CreateFaqDto {
  @IsString()
  @MinLength(3)
  @MaxLength(200)
  question!: string;

  @IsString()
  @MinLength(3)
  @MaxLength(2000)
  answer!: string;

  /**
   * Traductions facultatives (anglais, portugais).
   *
   * Le champ est volontairement libre : l'administration peut n'en fournir
   * qu'une, l'autre langue retombe sur le français.
   */
  @IsOptional()
  translations?: Record<string, { question?: string; answer?: string }>;

  /** Regroupement affiché sur le site (« Suivi », « Import », « Devis »…). */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  category?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  order?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateFaqDto {
  /** Traductions facultatives (voir `CreateFaqDto`). */
  @IsOptional()
  translations?: Record<string, { question?: string; answer?: string }>;

  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(200)
  question?: string;

  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(2000)
  answer?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  category?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  order?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
