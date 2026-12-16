/**
 * Clés de contenus publics éditables depuis `/admin/contenus`.
 *
 * Chaque clé correspond à un texte de l'accueil lu par `app/page.tsx` : la
 * surcharge enregistrée remplace la valeur du dictionnaire i18n, une valeur
 * vide repasse au texte d'origine. Ajouter une ligne ici suffit à la rendre
 * éditable **et** à l'afficher dans le formulaire.
 */

export const CONTENT_LOCALES = ["fr", "en", "pt"] as const;
export type ContentLocale = (typeof CONTENT_LOCALES)[number];

export const CONTENT_KEYS = [
  "hero.eyebrow",
  "hero.titleTop",
  "hero.titleHighlight",
  "hero.text",
  "hero.quote",
  "hero.track",
] as const;
export type ContentKey = (typeof CONTENT_KEYS)[number];

/** Libellés de champ (français — l'administration travaille en français). */
export const CONTENT_LABELS: Record<ContentKey, string> = {
  "hero.eyebrow": "Sur-titre (étiquette au-dessus du titre)",
  "hero.titleTop": "Titre — première ligne",
  "hero.titleHighlight": "Titre — seconde ligne (en jaune)",
  "hero.text": "Paragraphe d'introduction",
  "hero.quote": "Bouton « Devis »",
  "hero.track": "Bouton « Suivi »",
};

/** Champs longs : affichés en zone de texte. */
export const CONTENT_MULTILINE: readonly ContentKey[] = ["hero.text"];

export const CONTENT_LOCALE_LABELS: Record<ContentLocale, string> = {
  fr: "Français",
  en: "English",
  pt: "Português",
};
