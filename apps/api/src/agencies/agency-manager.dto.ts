import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';

/**
 * Nomination d'un responsable à une agence **déjà existante**.
 *
 * Jusqu'ici, un responsable ne pouvait exister qu'en créant l'agence : une
 * agence ouverte sans responsable restait une coquille, et le seul recours
 * était de recréer le site. C'est le manque constaté sur le terrain.
 *
 * Deux chemins, et un seul champ pour les distinguer :
 *
 *  - **rattacher un agent déjà enregistré** (`userId`) — le cas courant : le
 *    responsable travaille déjà dans l'entreprise, on ne crée pas un second
 *    compte pour lui ;
 *  - **nommer une nouvelle personne** (`fullName` + `email`) — un compte est
 *    alors créé, avec mot de passe initial si aucun n'est fourni.
 *
 * La validation de ces combinaisons est faite par le service, qui connaît les
 * fiches : un DTO ne peut pas vérifier qu'un `userId` existe.
 */
export class NominateManagerDto {
  /** Identifiant d'une fiche équipe déjà enregistrée, à rattacher. */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  userId?: string;

  /** Nom de la nouvelle personne (création de compte). */
  @IsOptional()
  @IsString()
  @MaxLength(120)
  fullName?: string;

  /** Adresse e-mail de la nouvelle personne (création de compte). */
  @IsOptional()
  @IsString()
  @MaxLength(160)
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  phone?: string;

  /** Mot de passe initial ; généré et renvoyé une seule fois s'il est absent. */
  @IsOptional()
  @IsString()
  @MaxLength(72)
  password?: string;

  /**
   * Retire la fonction de responsable sans toucher au compte.
   *
   * Pourquoi un drapeau plutôt qu'une route `DELETE` : le geste est le même
   * que nommer (changer qui gère le dépôt), l'écran n'a donc qu'un formulaire.
   */
  @IsOptional()
  @IsBoolean()
  revoke?: boolean;
}
