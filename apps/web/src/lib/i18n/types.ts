/**
 * Contrat de traduction de la vitrine.
 *
 * La langue et les libellés de sélecteur viennent de `@mb/shared` (l'API les
 * connaît aussi, pour valider le réglage « langue par défaut »). Ce fichier ne
 * fait que définir la forme du dictionnaire, déduite du français.
 */
export type { Locale } from "@mb/shared";

/**
 * Dictionnaire : une entrée par phrase, calquée sur le français.
 *
 * Une clé ajoutée dans `fr.ts` casse la compilation de `en.ts` et `pt.ts` tant
 * qu'elle n'est pas traduite — c'est volontaire : une phrase manquante doit
 * être une erreur de compilation, pas un écran à moitié traduit.
 */
export type Dictionary = typeof import("./dictionaries/fr").fr;
