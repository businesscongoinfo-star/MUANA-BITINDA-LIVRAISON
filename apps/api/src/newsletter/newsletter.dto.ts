import { IsArray, IsBoolean, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class NewsletterDto {
  @IsString() @MinLength(3) @MaxLength(160)
  subject!: string;

  @IsString() @MinLength(10) @MaxLength(8000)
  body!: string;

  /** Adresses ou identifiants de clients ; vide = tous les clients joignables. */
  @IsOptional() @IsArray() @IsString({ each: true })
  recipientIds?: string[];

  /** `true` pour un envoi réel ; absent = simulation (aucun message parti). */
  @IsOptional() @IsBoolean()
  send?: boolean;
}

type Recipient = { id: string; fullName: string; email: string };
