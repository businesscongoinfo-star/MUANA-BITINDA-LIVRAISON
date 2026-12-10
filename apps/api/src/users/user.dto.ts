import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  ValidateIf,
  Length,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { Role } from '../common/enums.js';

/** Permissions connues (miroir de packages/shared). */
export const PERMISSIONS = [
  'shipments.create',
  'shipments.status',
  'shipments.update',
  'customers.manage',
  'agencies.manage',
  'users.manage',
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export class CreateUserDto {
  @IsEmail()
  @MaxLength(160)
  email!: string;

  /**
   * Mot de passe initial, facultatif.
   *
   * S'il est absent, l'API en génère un et le renvoie **une seule fois** dans la
   * réponse de création : sans lui, le membre ne pouvait pas se connecter.
   */
  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  password?: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  fullName!: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  phone?: string;

  @IsOptional()
  @IsEnum(Role)
  role?: Role;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsUUID()
  agencyId?: string | null;

  /** Pays de travail (ISO 3166-1 alpha-2). Vide = tous les pays. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(249)
  @IsString({ each: true })
  @Length(2, 2, { each: true })
  countries?: string[];

  /** Permissions supplémentaires accordées au membre. */
  @IsOptional()
  @IsArray()
  @IsIn(PERMISSIONS as unknown as string[], { each: true })
  permissions?: Permission[];

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateUserDto {
  @IsOptional()
  @IsEmail()
  @MaxLength(160)
  email?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  fullName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  phone?: string;

  @IsOptional()
  @IsEnum(Role)
  role?: Role;

  /**
   * Agence de rattachement. `null` détache la fiche — c'est ce qu'utilise le
   * retrait d'un responsable d'agence, qui garde son compte mais quitte le
   * dépôt.
   */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsUUID()
  agencyId?: string | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(249)
  @IsString({ each: true })
  @Length(2, 2, { each: true })
  countries?: string[];

  @IsOptional()
  @IsArray()
  @IsIn(PERMISSIONS as unknown as string[], { each: true })
  permissions?: Permission[];

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class ListUsersQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  search?: string;

  @IsOptional()
  @IsEnum(Role)
  role?: Role;

  @IsOptional()
  @IsUUID()
  agencyId?: string;

  /** Filtre sur un pays de travail. */
  @IsOptional()
  @IsString()
  @Length(2, 2)
  country?: string;

  /**
   * `active=true` : seulement les membres qui peuvent se connecter.
   *
   * Sert aux écrans où une personne retirée n'a plus sa place : affectation
   * d'un colis, liste des responsables d'une agence.
   */
  @IsOptional()
  // Les paramètres d'URL arrivent en texte : `?active=true` doit être accepté
  // (la validation globale n'active pas la conversion implicite).
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  active?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;
}
