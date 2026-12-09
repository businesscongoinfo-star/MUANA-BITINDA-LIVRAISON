/**
 * Langues proposées aux visiteurs du site public.
 *
 * Trois langues, choisies parce qu'elles servent des publics réels du réseau :
 * le français (Congo, RDC), l'anglais (partenaires, importateurs anglophones,
 * diaspora) et le portugais (Angola, voisin direct et couloir commercial).
 *
 * L'administration n'est pas traduite : elle sert des personnels qui travaillent
 * en français, et une interface à moitié traduite serait pire que pas de
 * traduction. Ce module ne concerne donc que la vitrine.
 */
export const LOCALES = ['fr', 'en', 'pt'] as const;

export type Locale = (typeof LOCALES)[number];

/** Langue utilisée quand rien n'est choisi (réglage par défaut du site). */
export const DEFAULT_LOCALE: Locale = 'fr';

export const LOCALE_LABELS: Record<Locale, string> = {
  fr: 'Français',
  en: 'English',
  pt: 'Português',
};

/** Nom court affiché sur la pastille du sélecteur. */
export const LOCALE_SHORT: Record<Locale, string> = {
  fr: 'FR',
  en: 'EN',
  pt: 'PT',
};

/** Attribut `lang` du document. */
export const LOCALE_TAGS: Record<Locale, string> = {
  fr: 'fr-FR',
  en: 'en',
  pt: 'pt-BR',
};

/** Forme acceptée dans un cookie ou un paramètre d'URL. */
export type LocalePreference = 'site' | Locale;

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (LOCALES as readonly string[]).includes(value);
}

/** Accepte « site » (suivre le réglage) ou une langue connue. */
export function isLocalePreference(value: unknown): value is LocalePreference {
  return value === 'site' || isLocale(value);
}
