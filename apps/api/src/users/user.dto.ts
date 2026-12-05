import { Type } from 'class-transformer';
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
  Length,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { Role } from '../generated/prisma/enums.js';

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
  @IsUUID()
  agencyId?: string;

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

  @IsOptional()
  @IsUUID()
  agencyId?: string;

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
