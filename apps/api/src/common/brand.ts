/**
 * Nom et logo de la plateforme, tels que l'administrateur les a réglés.
 *
 * Les modèles d'e-mails, de SMS et de reçus sont de simples fonctions, sans
 * injection : ils lisent l'identité ici. `SiteService` la met à jour au
 * démarrage, à chaque lecture des Réglages et à chaque enregistrement. Une
 * seule entreprise par installation : cette valeur partagée ne mélange rien.
 */
export const DEFAULT_BRAND = 'NATAPHIL GLOBAL LOGISTICS';
export const DEFAULT_SHORT_BRAND = 'NATAPHIL';

let current = { name: DEFAULT_BRAND, short: DEFAULT_SHORT_BRAND, logoVersion: '' };

export const brandName = (): string => current.name;
export const brandShort = (): string => current.short;

/** Chemin public du logo enregistré, ou `null` : le logo d'origine sert alors. */
export const brandLogoPath = (): string | null => logoPath(current.logoVersion);

export const logoPath = (version: string): string | null =>
  version ? `/api-proxy/site/logo?v=${encodeURIComponent(version)}` : null;

/** Sans nom court choisi, le premier mot du nom complet en tient lieu. */
export function shortBrand(name: string, short?: string): string {
  return short?.trim() || name.trim().split(/\s+/)[0] || DEFAULT_SHORT_BRAND;
}

export function setBrand(brand: { name: string; short?: string; logoVersion?: string }): void {
  const name = brand.name.trim() || DEFAULT_BRAND;
  current = {
    name,
    short: shortBrand(name, brand.short),
    logoVersion: brand.logoVersion ?? '',
  };
}
