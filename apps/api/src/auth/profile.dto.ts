import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

/**
 * Modification de son propre profil.
 *
 * Un membre peut toujours changer son **nom** (affiché sur les reçus et dans
 * l'équipe) et sa **photo** (avatar). L'e-mail et le rôle restent du ressort de
 * l'administration : les modifier demande un nouveau compte Firebase.
 */
export class UpdateProfileDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  fullName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  phone?: string;

  /**
   * Avatar : URL `https://` ou image encodée en `data:` (≤ 100 ko), stockée
   * telle quelle dans la fiche membre. Chaîne vide = suppression.
   */
  @IsOptional()
  @IsString()
  @MaxLength(140_000)
  avatarUrl?: string;
}

/**
 * Changement de mot de passe de son propre compte.
 *
 * `currentPassword` est vérifié auprès de Firebase avant la mise à jour : un
 * jeton volé ne suffit donc pas à verrouiller le propriétaire hors de son
 * compte.
 */
export class ChangePasswordDto {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  currentPassword!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(200)
  newPassword!: string;
}

/** Vrai pour une URL `https:` ou une image `data:` acceptée comme avatar. */
export const isAvatarValue = (value: string): boolean =>
  /^https:\/\//i.test(value) || /^data:image\/(png|jpeg|webp);base64,/i.test(value);
