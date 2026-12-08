import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { SiteType } from '../common/enums.js';

/** Types de site acceptés (miroir de `SiteType`). */
const SITE_TYPES = Object.values(SiteType);

/**
 * Pays du réseau.
 *
 * La liste des pays est une **donnée**, pas une constante de code : le
 * Super Administrateur ouvre un pays depuis le tableau de bord, sans
 * redéploiement. Le code suit ISO 3166-1 alpha-2 (repris du sélecteur de pays
 * déjà utilisé partout), ce qui garde la compatibilité avec les agences et les
 * colis existants qui stockent déjà `country: 'CG'`.
 */
export class CreateCountryDto {
  @IsString()
  @Length(2, 2, { message: 'Le code pays doit compter 2 lettres (ISO 3166-1).' })
  code!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name!: string;

  /** Indicatif téléphonique international (« +242 », « +228 »…). */
  @IsOptional()
  @IsString()
  @MaxLength(6)
  dialCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(3)
  currency?: string;

  /** Pays d'opération actif (sinon simple référence). */
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  notes?: string;
}

export class UpdateCountryDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name?: string;

  /** Indicatif téléphonique international (« +242 », « +228 »…). */
  @IsOptional()
  @IsString()
  @MaxLength(6)
  dialCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(3)
  currency?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  notes?: string;
}

/** Ville rattachée à un pays (et éventuellement à une zone). */
export class CreateCityDto {
  @IsString()
  @Length(2, 2)
  country!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  region?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateCityDto {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  region?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

/**
 * Site du réseau : siège, bureau international, agence, entrepôt, point de
 * collecte ou centre de transit.
 *
 * 👉 Compatibilité ascendante : les agences existantes vivent déjà dans la
 * collection `agencies` (utilisée par les colis, l'équipe et le site public).
 * On ne crée donc pas une seconde collection concurrente : le réseau **étend**
 * l'agence existante avec un `type`, des coordonnées et un rattachement pays.
 * Un site de type AGENCY *est* une agence.
 */
export class CreateSiteDto {
  @IsString()
  @MinLength(2)
  @MaxLength(16)
  code!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @IsIn(SITE_TYPES)
  type!: string;

  @IsString()
  @Length(2, 2)
  country!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(80)
  city!: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  region?: string;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  address?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  email?: string;

  /** Personne responsable du site (fiche équipe). */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  managerId?: string;

  /** Site parent (un entrepôt dépend souvent d'une agence). */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  parentId?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateSiteDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(16)
  code?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsIn(SITE_TYPES)
  type?: string;

  @IsOptional()
  @IsString()
  @Length(2, 2)
  country?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  city?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  region?: string;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  address?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  managerId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  parentId?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

/**
 * Zone de livraison.
 *
 * Sert à l'attribution des livreurs et, plus tard, à la tarification par
 * zone : une zone couvre une ville (ou une partie) et peut porter un
 * supplément. Les montants restent facultatifs à ce stade.
 */
export class CreateZoneDto {
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name!: string;

  @IsString()
  @Length(2, 2)
  country!: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  city?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  agencyId?: string;

  /** Supplément appliqué aux livraisons de cette zone (même devise que l'agence). */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  surcharge?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateZoneDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  city?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  agencyId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  surcharge?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class ListNetworkQueryDto {
  @IsOptional()
  @IsString()
  @Length(2, 2)
  country?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  city?: string;

  @IsOptional()
  @IsIn(SITE_TYPES)
  type?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  pageSize?: number;
}
