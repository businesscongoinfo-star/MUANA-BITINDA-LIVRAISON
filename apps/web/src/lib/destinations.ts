/**
 * Destinations desservies par le réseau.
 *
 * Source unique : la page publique, le formulaire d'expédition et les e-mails
 * parlent donc des mêmes pays. Les drapeaux sont des emoji dérivés du code ISO
 * (aucune image à charger), et les délais sont **indicatifs** : ils décrivent le
 * transport, pas la promesse commerciale signée au dépôt.
 */

export type DestinationMode = "AIR" | "MER" | "ROUTE" | "LOCAL";

export type Destination = {
  /** Code ISO 3166-1 alpha-2. */
  code: string;
  name: string;
  /** Villes de destination proposées au guichet. */
  cities: string[];
  /** Zone d'affichage (Asie, Afrique de l'Ouest…). */
  region: string;
  mode: DestinationMode;
  /** Délai indicatif d'acheminement, tel qu'affiché. */
  transit: string;
  /** Chapitre de la page publique. */
  group: "MONDE" | "AFRIQUE" | "CONGO";
  /** Quelques produits qui circulent sur ce couloir. */
  highlights: string[];
};

export const DESTINATIONS: Destination[] = [
  {
    code: "CN",
    name: "Chine",
    cities: ["Guangzhou", "Yiwu", "Shenzhen", "Hong Kong"],
    region: "Asie de l’Est",
    mode: "AIR",
    transit: "12 à 20 jours",
    group: "MONDE",
    highlights: ["Électronique", "Textile", "Pièces détachées"],
  },
  {
    code: "TR",
    name: "Turquie",
    cities: ["Istanbul", "Ankara", "Izmir"],
    region: "Europe / Asie",
    mode: "AIR",
    transit: "8 à 14 jours",
    group: "MONDE",
    highlights: ["Cosmétiques", "Mobilier", "Prêt-à-porter"],
  },
  {
    code: "AE",
    name: "Émirats arabes unis",
    cities: ["Dubaï", "Abou Dabi", "Charjah"],
    region: "Golfe",
    mode: "AIR",
    transit: "8 à 14 jours",
    group: "MONDE",
    highlights: ["Électronique", "Parfums", "Pièces automobiles"],
  },
  {
    code: "FR",
    name: "France",
    cities: ["Paris", "Marseille", "Lyon"],
    region: "Europe",
    mode: "AIR",
    transit: "5 à 10 jours",
    group: "MONDE",
    highlights: ["Colis familiaux", "Documents", "Mode"],
  },
  {
    code: "BE",
    name: "Belgique",
    cities: ["Bruxelles", "Anvers", "Liège"],
    region: "Europe",
    mode: "AIR",
    transit: "5 à 10 jours",
    group: "MONDE",
    highlights: ["Colis familiaux", "Pièces détachées"],
  },
  {
    code: "NG",
    name: "Nigeria",
    cities: ["Lagos", "Abuja", "Kano"],
    region: "Afrique de l’Ouest",
    mode: "ROUTE",
    transit: "10 à 16 jours",
    group: "AFRIQUE",
    highlights: ["Commerces", "Textile", "Matériel"],
  },
  {
    code: "CM",
    name: "Cameroun",
    cities: ["Douala", "Yaoundé", "Garoua"],
    region: "Afrique centrale",
    mode: "ROUTE",
    transit: "6 à 12 jours",
    group: "AFRIQUE",
    highlights: ["Denrées", "Équipements", "Colis familiaux"],
  },
  {
    code: "GA",
    name: "Gabon",
    cities: ["Libreville", "Port-Gentil"],
    region: "Afrique centrale",
    mode: "AIR",
    transit: "4 à 8 jours",
    group: "AFRIQUE",
    highlights: ["Matériel médical", "Fournitures"],
  },
  {
    code: "CD",
    name: "RD Congo",
    cities: ["Kinshasa", "Lubumbashi", "Goma"],
    region: "Afrique centrale",
    mode: "AIR",
    transit: "3 à 7 jours",
    group: "AFRIQUE",
    highlights: ["Négoce", "Construction", "Alimentaire"],
  },
  {
    code: "CG",
    name: "Congo-Brazzaville",
    cities: ["Brazzaville", "Pointe-Noire", "Dolisie"],
    region: "Congo",
    mode: "LOCAL",
    transit: "24 à 72 heures",
    group: "CONGO",
    highlights: ["Livraison urbaine", "Inter-villes", "Retrait en agence"],
  },
  {
    code: "AO",
    name: "Angola",
    cities: ["Luanda", "Cabinda"],
    region: "Afrique australe",
    mode: "AIR",
    transit: "5 à 9 jours",
    group: "AFRIQUE",
    highlights: ["Pièces industrielles", "Alimentaire"],
  },
  {
    code: "ZA",
    name: "Afrique du Sud",
    cities: ["Johannesburg", "Le Cap", "Durban"],
    region: "Afrique australe",
    mode: "AIR",
    transit: "6 à 12 jours",
    group: "AFRIQUE",
    highlights: ["Pièces automobiles", "Électronique"],
  },
];

/** Drapeau emoji dérivé du code ISO (aucun asset à charger). */
export function destinationFlag(code: string): string {
  if (!code || code.length !== 2) return "🌍";
  return String.fromCodePoint(
    ...code
      .toUpperCase()
      .split("")
      .map((char) => 127397 + char.charCodeAt(0)),
  );
}

export const MODE_LABELS: Record<DestinationMode, string> = {
  AIR: "Fret aérien",
  MER: "Fret maritime",
  ROUTE: "Transport routier",
  LOCAL: "Livraison locale",
};

/** Tous les pays desservis, pour les filtres et les compteurs. */
export const DESTINATION_COUNT = DESTINATIONS.length;

/** Recherche par code ISO, pour le formulaire d'expédition. */
export function destinationOf(code: string | null | undefined): Destination | undefined {
  if (!code) return undefined;
  return DESTINATIONS.find((item) => item.code === code.toUpperCase());
}

/** Villes proposées pour un pays (vide si le pays n'est pas desservi). */
export function destinationCities(code: string | null | undefined): string[] {
  return destinationOf(code)?.cities ?? [];
}
