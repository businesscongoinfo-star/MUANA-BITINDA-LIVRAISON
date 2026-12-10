import { ArrayNotEmpty, IsArray, IsString } from 'class-validator';

/**
 * Fusion de fiches client en double.
 *
 * `keepId` est la fiche conservée (celle qui porte l'historique) ; `mergeIds`
 * celles qui y sont absorbées. La fiche gardée est refusée dans `mergeIds` :
 * se fusionner dans soi-même effacerait la fiche.
 */
export class MergeCustomersDto {
  @IsString()
  keepId!: string;

  @IsArray()
  @ArrayNotEmpty()
  @IsString({ each: true })
  mergeIds!: string[];
}
