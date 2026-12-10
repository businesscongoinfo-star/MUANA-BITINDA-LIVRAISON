import type { PublicOffice } from "@/lib/api";
import {
  GLOBE_SHAPES,
  GLOBE_VIEW,
  WORLD_SHAPES,
  WORLD_VIEW,
  type WorldShape,
} from "@/data/world-map";

/**
 * Carte du réseau : les agences placées sur une vraie carte du monde.
 *
 * Trois principes, tirés des erreurs précédentes :
 *
 * 1. **Ce qui est dessiné est publié.** Aucune épingle n'est inventée : chaque
 *    point vient d'une agence réellement ouverte (`/public/offices`). Une ville
 *    dont on ne connaît pas la position est listée sous la carte, jamais
 *    approximée sur le dessin.
 * 2. **Pas de tuile distante.** Le fond est vectoriel (Natural Earth, domaine
 *    public, figé dans `@/data/world-map`), donc la carte s'affiche sans clé
 *    d'API et sans dépendre d'un service tiers.
 * 3. **Un cadre stable.** La carte ne zoome pas sur les épingles : un cadre qui
 *    se resserre à chaque nouvelle agence rend les cartes incomparables d'une
 *    visite à l'autre, et coupe le continent quand le réseau est concentré.
 */

type Coordinates = { lon: number; lat: number };

type View = {
  west: number;
  east: number;
  south: number;
  north: number;
  height: number;
};

/** Cadre de la carte : le continent, pas seulement les épingles. */
export const VIEW: View = WORLD_VIEW;

/**
 * Positions des villes où nous avons des agences.
 *
 * Ce sont des coordonnées de ville, pas de rue : l'épingle doit tomber sur la
 * bonne ville à l'échelle du continent. Une ville absente de cette table n'est
 * **pas** placée approximativement — elle est listée sous la carte, ce qui
 * reste honnête et visible.
 */
const CITY_COORDINATES: Record<string, Coordinates> = {
  // Congo
  brazzaville: { lon: 15.2832, lat: -4.2634 },
  "pointe noire": { lon: 11.8635, lat: -4.7692 },
  dolisie: { lon: 12.6667, lat: -4.2 },
  owando: { lon: 15.9, lat: -0.4833 },
  // République démocratique du Congo
  kinshasa: { lon: 15.2663, lat: -4.4419 },
  lubumbashi: { lon: 27.4794, lat: -11.6647 },
  goma: { lon: 29.2218, lat: -1.6792 },
  matadi: { lon: 13.45, lat: -5.8167 },
  bukavu: { lon: 29.1961, lat: -2.5072 },
  kolwezi: { lon: 25.4667, lat: -10.7167 },
  // Nigeria
  lagos: { lon: 3.3792, lat: 6.5244 },
  abuja: { lon: 7.3986, lat: 9.0765 },
  kano: { lon: 8.5167, lat: 12.0022 },
  // Afrique centrale
  libreville: { lon: 9.4544, lat: 0.4162 },
  douala: { lon: 9.7679, lat: 4.0511 },
  yaounde: { lon: 11.5021, lat: 3.848 },
  malabo: { lon: 8.7833, lat: 3.75 },
  bangui: { lon: 18.5582, lat: 4.3947 },
  n_djamena: { lon: 15.0444, lat: 12.1067 },
  "n djamena": { lon: 15.0444, lat: 12.1067 },
  // Afrique de l'Ouest
  cotonou: { lon: 2.3912, lat: 6.3703 },
  lome: { lon: 1.2223, lat: 6.1319 },
  accra: { lon: -0.187, lat: 5.6037 },
  abidjan: { lon: -4.0083, lat: 5.3599 },
  dakar: { lon: -17.4467, lat: 14.7167 },
  bamako: { lon: -8.0029, lat: 12.6392 },
  // Afrique de l'Est et australe
  kampala: { lon: 32.5825, lat: 0.3476 },
  nairobi: { lon: 36.8219, lat: -1.2921 },
  kigali: { lon: 30.0619, lat: -1.9441 },
  bujumbura: { lon: 29.3599, lat: -3.3614 },
  "dar es salaam": { lon: 39.2083, lat: -6.7924 },
  luanda: { lon: 13.2343, lat: -8.8383 },
  johannesburg: { lon: 28.0473, lat: -26.2041 },
  // Maghreb, Proche-Orient
  casablanca: { lon: -7.5898, lat: 33.5731 },
  alger: { lon: 3.0588, lat: 36.7538 },
  tunis: { lon: 10.1815, lat: 36.8065 },
  "le caire": { lon: 31.2357, lat: 30.0444 },
  doha: { lon: 51.531, lat: 25.2854 },
  dubai: { lon: 55.2708, lat: 25.2048 },
  "abu dhabi": { lon: 54.3773, lat: 24.4539 },
  istanbul: { lon: 28.9784, lat: 41.0082 },
  // Asie — nos approvisionnements
  guangzhou: { lon: 113.2644, lat: 23.1291 },
  yiwu: { lon: 120.0749, lat: 29.3068 },
  shenzhen: { lon: 114.0579, lat: 22.5431 },
  pekin: { lon: 116.4074, lat: 39.9042 },
  "hong kong": { lon: 114.1694, lat: 22.3193 },
  bangkok: { lon: 100.5018, lat: 13.7563 },
  mumbai: { lon: 72.8777, lat: 19.076 },
  "new delhi": { lon: 77.209, lat: 28.6139 },
  // Europe
  paris: { lon: 2.3522, lat: 48.8566 },
  bruxelles: { lon: 4.3517, lat: 50.8503 },
  londres: { lon: -0.1276, lat: 51.5072 },
  madrid: { lon: -3.7038, lat: 40.4168 },
  lisbonne: { lon: -9.1393, lat: 38.7223 },
  rome: { lon: 12.4964, lat: 41.9028 },
  milan: { lon: 9.19, lat: 45.4642 },
};

/** Clé de recherche : sans accents, en minuscules, ponctuation aplatie. */
function key(city: string): string {
  return city
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Position d'une ville, ou `null` si elle n'est pas connue. */
export function cityCoordinates(city: string): Coordinates | null {
  return CITY_COORDINATES[key(city)] ?? null;
}

/** Projection lon/lat → repère SVG, largeur 100 et hauteur de la fenêtre. */
export function project(point: Coordinates, view: View = VIEW) {
  return {
    x: ((point.lon - view.west) / (view.east - view.west)) * 100,
    y: ((view.north - point.lat) / (view.north - view.south)) * view.height,
  };
}

/** Vrai si le point tombe dans la fenêtre (donc s'il est dessinable). */
export function inView(point: Coordinates, view: View = VIEW): boolean {
  return (
    point.lon >= view.west &&
    point.lon <= view.east &&
    point.lat >= view.south &&
    point.lat <= view.north
  );
}

export type MapPoint = {
  id: string;
  city: string;
  country: string;
  label: string;
  kind: "agence" | "siège";
  x: number;
  y: number;
  /** Coordonnées réelles, pour le médaillon de situation. */
  lon: number;
  lat: number;
  /** Décalage du libellé par rapport à l'épingle, en unités de la carte. */
  labelDx: number;
  labelDy: number;
  anchor: "start" | "middle" | "end";
};

/**
 * Écarte les points d'une même ville et range les libellés.
 *
 * Deux problèmes réglés ici, tous deux constatés à l'écran :
 *  - **épingles superposées** : deux bureaux à Brazzaville n'en affichaient
 *    qu'un, sans que rien ne le signale ;
 *  - **libellés qui se chevauchent** : « Brazzaville », « Kinshasa » et
 *    « Pointe-Noire » se marchaient dessus au centre du Congo.
 *
 * Les libellés sont donc testés un par un contre les épingles déjà posées et
 * les libellés déjà écrits ; en cas de collision, on essaie successivement la
 * droite, la gauche, le dessus, le dessous, puis des positions plus éloignées.
 */
function layout(points: Omit<MapPoint, "labelDx" | "labelDy" | "anchor">[]): MapPoint[] {
  const placed: MapPoint[] = [];
  const taken: { x: number; y: number; w: number; h: number }[] = [];

  // Largeur approximative d'un libellé : 0,75 unité par caractère à 2,6 px.
  const widthOf = (text: string) => Math.max(6, text.length * 0.78);

  const collides = (box: { x: number; y: number; w: number; h: number }) =>
    taken.some(
      (other) =>
        Math.abs(other.x - box.x) < (other.w + box.w) / 2 &&
        Math.abs(other.y - box.y) < (other.h + box.h) / 2,
    );

  for (const point of points) {
    const w = widthOf(point.city);
    const candidates = [
      { dx: 0, dy: -1.9, anchor: "middle" as const },
      { dx: 2.4, dy: 0.7, anchor: "start" as const },
      { dx: -2.4, dy: 0.7, anchor: "end" as const },
      { dx: 0, dy: 3.2, anchor: "middle" as const },
      { dx: 2.6, dy: 3.2, anchor: "start" as const },
      { dx: -2.6, dy: 3.2, anchor: "end" as const },
      { dx: 0, dy: -4.2, anchor: "middle" as const },
      { dx: 3.4, dy: -3.0, anchor: "start" as const },
      { dx: -3.4, dy: -3.0, anchor: "end" as const },
    ];

    let chosen = candidates[0];
    for (const candidate of candidates) {
      const centerX =
        point.x +
        candidate.dx +
        (candidate.anchor === "start"
          ? w / 2
          : candidate.anchor === "end"
            ? -w / 2
            : 0);
      const box = {
        x: centerX,
        y: point.y + candidate.dy,
        w: w + 1,
        h: 2.6,
      };
      if (!collides(box)) {
        chosen = candidate;
        taken.push(box);
        break;
      }
    }
    // Aucun emplacement libre : on garde la position par défaut, mais la
    // réservation empêche les suivants de s'y coller.
    if (!taken.some((box) => box.x === point.x && box.y === point.y + chosen.dy)) {
      taken.push({
        x:
          point.x +
          chosen.dx +
          (chosen.anchor === "start" ? w / 2 : chosen.anchor === "end" ? -w / 2 : 0),
        y: point.y + chosen.dy,
        w: w + 1,
        h: 2.6,
      });
    }

    // Réserve aussi l'épingle : un libellé ne doit pas la recouvrir.
    taken.push({ x: point.x, y: point.y, w: 3.4, h: 3.4 });

    placed.push({
      ...point,
      labelDx: chosen.dx,
      labelDy: chosen.dy,
      anchor: chosen.anchor,
    });
  }
  return placed;
}

/** Écarte les agences d'une même ville en cercle autour du point. */
function spread<T extends { x: number; y: number; city: string }>(points: T[]): T[] {
  const byCity = new Map<string, T[]>();
  for (const point of points) {
    const list = byCity.get(point.city) ?? [];
    list.push(point);
    byCity.set(point.city, list);
  }

  const out: T[] = [];
  for (const list of byCity.values()) {
    if (list.length === 1) {
      out.push(list[0]);
      continue;
    }
    const radius = 1.5 + 0.6 * (list.length - 1);
    list.forEach((point, index) => {
      const angle = (index / list.length) * Math.PI * 2 - Math.PI / 2;
      out.push({
        ...point,
        x: point.x + Math.cos(angle) * radius,
        y: point.y + Math.sin(angle) * radius,
      });
    });
  }
  return out;
}

export type NetworkMapModel = {
  view: View;
  shapes: WorldShape[];
  points: MapPoint[];
  /** Planisphère de situation, avec un cadre sur la région couverte. */
  globe: { view: typeof GLOBE_VIEW; shapes: WorldShape[] };
  /** Villes publiées dont la position n'est pas connue : listées, non placées. */
  unplaced: PublicOffice[];
  /** Villes publiées hors du cadre régional (ex. Chine) : listées aussi. */
  offView: PublicOffice[];
  cities: number;
  countries: number;
};

/** Construit tout ce qu'il faut dessiner à partir des agences publiées. */
export function buildNetworkMap(offices: PublicOffice[]): NetworkMapModel {
  const placed: (Omit<MapPoint, "labelDx" | "labelDy" | "anchor">)[] = [];
  const unplaced: PublicOffice[] = [];
  const offView: PublicOffice[] = [];
  const countries = new Set<string>();
  const cities = new Set<string>();

  for (const office of offices) {
    const coordinates = office.city ? cityCoordinates(office.city) : null;
    if (!coordinates) {
      unplaced.push(office);
      continue;
    }
    countries.add(office.country);
    cities.add(`${office.country}:${office.city}`);
    if (!inView(coordinates)) {
      offView.push(office);
      continue;
    }
    const { x, y } = project(coordinates);
    placed.push({
      id: office.id,
      city: office.city,
      country: office.country,
      label: office.name,
      kind: office.type === "HEADQUARTERS" ? "siège" : "agence",
      x,
      y,
      lon: coordinates.lon,
      lat: coordinates.lat,
    });
  }

  return {
    view: VIEW,
    shapes: WORLD_SHAPES,
    points: layout(
      spread(placed).sort((a, b) => a.y - b.y || a.x - b.x),
    ),
    globe: { view: GLOBE_VIEW, shapes: GLOBE_SHAPES },
    unplaced,
    offView,
    cities: cities.size,
    countries: countries.size,
  };
}

/** Rectangle de la région couverte, à dessiner sur le planisphère. */
export function viewRectangle(
  target: View,
  globe: typeof GLOBE_VIEW,
): { x: number; y: number; width: number; height: number } {
  const topLeft = project({ lon: target.west, lat: target.north }, globe as View);
  const bottomRight = project(
    { lon: target.east, lat: target.south },
    globe as View,
  );
  return {
    x: topLeft.x,
    y: topLeft.y,
    width: bottomRight.x - topLeft.x,
    height: bottomRight.y - topLeft.y,
  };
}

/** Position d'une épingle sur le planisphère. */
export function projectGlobe(point: { lon: number; lat: number }) {
  return project(point, GLOBE_VIEW as View);
}
