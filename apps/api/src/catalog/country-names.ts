/**
 * Noms de pays par code ISO 3166-1 alpha-2.
 *
 * Pourquoi cette table existe alors que le pays est un document `countries` :
 * le catalogue public bouclait sur les **documents pays** pour construire la
 * liste des destinations. Une agence ouverte dans un pays dont le document
 * n'existe pas — c'est le cas de la RDC et du Nigeria en production — était
 * donc purement et simplement absente de la page Destinations, alors que ses
 * bureaux, eux, étaient publiés. Un visiteur lisait « Nigeria » pour son
 * agence de Lagos mais aucun Congo, où se trouve le siège.
 *
 * La règle est désormais : **un pays apparaît dès qu'un site y est actif**.
 * Son nom vient du document s'il existe, sinon de cette table ; en dernier
 * recours, le code est affiché tel quel plutôt que d'inventer un nom.
 */
const COUNTRY_NAMES: Record<string, string> = {
  AO: 'Angola',
  BE: 'Belgique',
  BJ: 'Bénin',
  BW: 'Botswana',
  CA: 'Canada',
  CD: 'République démocratique du Congo',
  CF: 'République centrafricaine',
  CG: 'Congo',
  CI: "Côte d'Ivoire",
  CM: 'Cameroun',
  CN: 'Chine',
  DE: 'Allemagne',
  DZ: 'Algérie',
  EG: 'Égypte',
  ES: 'Espagne',
  FR: 'France',
  GA: 'Gabon',
  GB: 'Royaume-Uni',
  GH: 'Ghana',
  GQ: 'Guinée équatoriale',
  IN: 'Inde',
  IT: 'Italie',
  KE: 'Kenya',
  KM: 'Comores',
  MA: 'Maroc',
  MU: 'Maurice',
  MW: 'Malawi',
  MZ: 'Mozambique',
  NA: 'Namibie',
  NG: 'Nigeria',
  PT: 'Portugal',
  RW: 'Rwanda',
  SA: 'Arabie saoudite',
  SN: 'Sénégal',
  ST: 'Sao Tomé-et-Principe',
  TD: 'Tchad',
  TG: 'Togo',
  TR: 'Turquie',
  TZ: 'Tanzanie',
  UG: 'Ouganda',
  US: 'États-Unis',
  ZA: 'Afrique du Sud',
  ZM: 'Zambie',
  ZW: 'Zimbabwe',
};

/** Nom lisible d'un pays, ou le code lui-même quand il est inconnu. */
export function countryLabel(code: string): string {
  const upper = code.trim().toUpperCase();
  return COUNTRY_NAMES[upper] ?? upper;
}
