import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';

/** Listes de diffusion : clients, boutiques ouvertes, visiteurs inscrits. */
export const AUDIENCES = ['customers', 'shops', 'subscribers'] as const;
export type Audience = (typeof AUDIENCES)[number];

export class NewsletterDto {
  @IsString() @MinLength(3) @MaxLength(160)
  subject!: string;

  @IsString() @MinLength(10) @MaxLength(8000)
  body!: string;

  /** À qui écrire ; absent = les clients. */
  @IsOptional() @IsArray() @ArrayMinSize(1, { message: 'Choisissez au moins une liste.' })
  @IsIn(AUDIENCES, { each: true })
  audiences?: Audience[];

  /** Identifiants précis ; vide = toute la liste choisie. */
  @IsOptional() @IsArray() @IsString({ each: true })
  recipientIds?: string[];

  /** Bouton du message ; sans lien, il mène au site. */
  @IsOptional() @IsString() @MaxLength(60)
  buttonLabel?: string;

  @ValidateIf((_, value) => value !== undefined && value !== '')
  @IsUrl({ protocols: ['https'], require_protocol: true }, { message: 'Le lien du bouton doit commencer par https://' })
  @MaxLength(500)
  buttonUrl?: string;

  /** Afficher aussi le message en annonce sur le site (oui par défaut). */
  @IsOptional() @IsBoolean()
  announce?: boolean;

  /** `true` pour un envoi réel ; absent = simulation (aucun message parti). */
  @IsOptional() @IsBoolean()
  send?: boolean;
}

export class NewsletterTestDto extends NewsletterDto {
  @IsEmail({}, { message: 'Adresse e-mail invalide.' }) @MaxLength(160)
  to!: string;
}

export class AnnounceDto {
  @IsBoolean() announce!: boolean;
}

export class SubscribeDto {
  @IsEmail({}, { message: 'Adresse e-mail invalide.' }) @MaxLength(160)
  email!: string;
}

export class ConfirmDto {
  @IsString() @MaxLength(64) id!: string;
  @IsString() @MaxLength(64) code!: string;
}
