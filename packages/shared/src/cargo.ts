/**
 * Catégories de marchandise.
 *
 * Pourquoi une liste fixe et non un texte libre : les frais d'expédition ne
 * sont pas les mêmes pour des cosmétiques (fragiles, légers, taxés), des
 * médicaments (chaîne du froid, contrôles) et des vivres (périssables, densité
 * élevée). Un tarif par catégorie n'a de sens que si tout le monde écrit la
 * même chose — « Médicaments », « médicaments » et « pharma » doivent désigner
 * la même règle. On fige donc les codes, le libellé restant traduisible.
 *
 * La valeur stockée est le **code** ; l'affichage publie le libellé.
 */

export const CARGO_CATEGORIES = [
  'COSMETICS',
  'MEDICINES',
  'FOOD',
  'ELECTRONICS',
  'CLOTHING',
  'DOCUMENTS',
  'MACHINERY',
  'OTHER',
] as const;

export type CargoCategory = (typeof CARGO_CATEGORIES)[number];

/** `null`/`undefined` valent `OTHER` ; une valeur inconnue aussi (saisie ancienne). */
export function cargoCategory(value: string | null | undefined): CargoCategory {
  const code = (value ?? '').trim().toUpperCase();
  return (CARGO_CATEGORIES as readonly string[]).includes(code)
    ? (code as CargoCategory)
    : 'OTHER';
}

/** Vrai quand la valeur est une catégorie connue (sans repli). */
export function isCargoCategory(value: string | null | undefined): boolean {
  return (CARGO_CATEGORIES as readonly string[]).includes(
    (value ?? '').trim().toUpperCase(),
  );
}

/** Libellé français d'une catégorie. */
export const CARGO_LABELS: Record<CargoCategory, string> = {
  COSMETICS: 'Cosmétiques',
  MEDICINES: 'Médicaments',
  FOOD: 'Vivres et périssables',
  ELECTRONICS: 'Électronique',
  CLOTHING: 'Habillement',
  DOCUMENTS: 'Documents et courrier',
  MACHINERY: 'Machines et pièces',
  OTHER: 'Autres marchandises',
};

/** Libellé court en anglais (flux publics, API). */
export const CARGO_LABELS_EN: Record<CargoCategory, string> = {
  COSMETICS: 'Cosmetics',
  MEDICINES: 'Medicines',
  FOOD: 'Food and perishables',
  ELECTRONICS: 'Electronics',
  CLOTHING: 'Clothing',
  DOCUMENTS: 'Documents and mail',
  MACHINERY: 'Machinery and parts',
  OTHER: 'Other goods',
};

export function cargoLabel(
  value: string | null | undefined,
  language: 'fr' | 'en' = 'fr',
): string {
  const code = cargoCategory(value);
  return language === 'en' ? CARGO_LABELS_EN[code] : CARGO_LABELS[code];
}
