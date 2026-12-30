/**
 * Génère le fond de carte du monde, une fois, en données statiques.
 *
 * Pourquoi un script et pas un rendu à la demande : le site est servi par des
 * fonctions serverless, où reconstruire 177 pays à chaque affichage coûterait
 * du temps de calcul pour un dessin qui ne change jamais. Les frontières sont
 * donc figées dans `public/brand/carte-reseau.svg` — un fichier que le
 * navigateur garde, au lieu d'un dessin recopié dans chaque page — et seules les
 * **épingles** (les agences) sont calculées à l'affichage.
 *
 * Source : Natural Earth 1:110m, domaine public, livrée par le paquet
 * `world-atlas` (TopoJSON). Aucune clé d'API, aucune tuile distante : la carte
 * s'affiche même si un service tiers tombe.
 *
 * Projection : équirectangulaire simple (x = longitude, y = latitude). Elle
 * déforme les pôles, mais le réseau est concentré entre 5° N et 5° S — la
 * zone où la déformation est la plus faible — et elle a l'avantage d'être
 * exacte sur les positions, ce qui compte pour placer des agences.
 *
 * Usage : `npm run map:generate` depuis `apps/web`.
 */

import { readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const topojson = require("topojson-client");

/**
 * Cadre de référence : Afrique entière, Europe et Proche-Orient.
 *
 * Il est volontairement plus large que le réseau (trois pays d'Afrique
 * centrale et de l'Ouest) : un cadre serré sur les épingles coupait l'Afrique
 * en plein milieu et donnait l'impression d'une carte tronquée. Ici le
 * continent est entier, et les agences se lisent à l'échelle du continent.
 */
const VIEW = { west: -22, east: 62, south: -37, north: 60 };

/**
 * Monde entier, pour le repère de situation affiché en médaillon.
 * Rien n'y est mis en avant : c'est un planisphère de contexte.
 */
const GLOBE = { west: -180, east: 180, south: -58, north: 84 };

/**
 * Pays voisins du réseau, dessinés en gris : ils donnent le contexte
 * géographique (« la RDC est bien en Afrique centrale ») sans laisser croire
 * qu'ils sont desservis.
 */
/*
 * Pays voisins dessinés en retrait. Cette liste ne pilote plus ce qui est
 * affiché — tous les pays sont conservés — mais ce qui est **atténué** : une
 * carte où tout est du même vert ne hiérarchise rien.
 */
const CONTEXT = new Set([
  "Angola", "Zambia", "Tanzania", "Uganda", "Kenya", "Rwanda", "Burundi",
  "Central African Rep.", "Cameroon", "Gabon", "Eq. Guinea", "Benin",
  "Togo", "Ghana", "Cote d'Ivoire", "Niger", "Chad", "Sudan", "S. Sudan",
  "Ethiopia", "Somalia", "Mozambique", "Zimbabwe", "Botswana", "Namibia",
  "Madagascar", "Sao Tome and Principe", "France", "Spain", "Portugal",
  "Belgium", "Italy", "United Kingdom", "Germany", "Morocco", "Algeria",
  "Tunisia", "Libya", "Egypt", "Turkey", "Saudi Arabia", "India", "China",
]);

/**
 * Noms des pays du réseau.
 *
 * Natural Earth 110m nomme le Congo-Brazzaville « Congo » et la RDC
 * « Dem. Rep. Congo ». La carte du site affiche, elle, ce que publie
 * l'administration : les deux pays y sont distingués, et cette table est la
 * seule qui connaisse les deux conventions.
 */
const NETWORK_NAMES = {
  Congo: "CG",
  "Dem. Rep. Congo": "CD",
  Nigeria: "NG",
};

const round = (value) => Math.round(value * 10) / 10;

/** Hauteur du repère pour une fenêtre donnée, en conservant les proportions. */
const height = (view) => (100 * (view.north - view.south)) / (view.east - view.west);

/**
 * Un anneau est conservé s'il touche la fenêtre.
 *
 * Le test porte sur l'anneau **extérieur** seul : une île lointaine d'un pays
 * présent ne doit pas faire disparaître le pays, mais une île lointaine seule
 * n'a rien à faire sur une carte de l'Afrique.
 */
function clip(ring, view, pad = 10) {
  return ring.some(
    ([lon, lat]) =>
      lon >= view.west - pad &&
      lon <= view.east + pad &&
      lat >= view.south - pad &&
      lat <= view.north + pad,
  );
}

/** Convertit des coordonnées [lon, lat] en chemin SVG dans la fenêtre. */
function toPath(polygon, view) {
  const h = height(view);
  return polygon
    .map((ring) =>
      ring
        .map(([lon, lat], index) => {
          const x = round(((lon - view.west) / (view.east - view.west)) * 100);
          const y = round(((view.north - lat) / (view.north - view.south)) * h);
          return `${index === 0 ? "M" : "L"}${x} ${y}`;
        })
        .join(" ") + "Z",
    )
    .join(" ");
}

/**
 * Construit les tracés d'une collection de pays.
 *
 * `regional` filtre sur la fenêtre (le fond principal) ; le planisphère garde
 * tout, mais arrondit davantage pour rester léger.
 */
function buildShapes(collection, view, { regional }) {
  const shapes = [];
  const seen = new Set();
  for (const feature of collection.features) {
    const name = feature.properties?.name ?? "";
    const network = NETWORK_NAMES[name] ?? null;
    if (regional && !network && !clip(boxOf(feature), view, 6)) continue;

    const polygons =
      feature.geometry.type === "Polygon"
        ? [feature.geometry.coordinates]
        : feature.geometry.coordinates;

    const path = polygons
      .filter((polygon) => polygon.length > 0 && clip(polygon[0], view, regional ? 14 : 4))
      .map((polygon) => toPath(polygon, view))
      .filter(Boolean)
      .join(" ");

    if (!path) continue;
    const key = `${name}`;
    if (seen.has(key)) continue;
    seen.add(key);

    shapes.push({
      code: network ?? "XX",
      name,
      path,
      network: Boolean(network),
      context: CONTEXT.has(name),
    });
  }
  return shapes;
}

/** Boîte englobante approximative d'un pays, en degrés. */
function boxOf(feature) {
  const polygons =
    feature.geometry.type === "Polygon"
      ? [feature.geometry.coordinates]
      : feature.geometry.coordinates;
  const box = [[Infinity, Infinity], [-Infinity, -Infinity]];
  for (const polygon of polygons) {
    for (const [lon, lat] of polygon[0]) {
      box[0][0] = Math.min(box[0][0], lon);
      box[0][1] = Math.min(box[0][1], lat);
      box[1][0] = Math.max(box[1][0], lon);
      box[1][1] = Math.max(box[1][1], lat);
    }
  }
  return [[(box[0][0] + box[1][0]) / 2, (box[0][1] + box[1][1]) / 2]];
}

/**
 * Dessine le fond : mer, pays, puis planisphère de situation en médaillon.
 *
 * Trois niveaux de lecture, du plus discret au plus fort : décor (monde),
 * voisinage (pays proches), réseau (pays desservis). Les cotes du médaillon sont
 * reprises dans `components/world-network-map.tsx`, qui y pose les épingles.
 */
function drawBackdrop(shapes, globe) {
  const h = round(height(VIEW));
  const gh = round(height(GLOBE));
  const paths = (list, style) =>
    list.length ? `<g ${style}>${list.map((s) => `<path d="${s.path}"/>`).join("")}</g>` : "";
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 ${h}">`,
    `<radialGradient id="m" cy="40%" r="80%"><stop stop-color="#0f3428"/><stop offset="1" stop-color="#071d16"/></radialGradient>`,
    `<path fill="url(#m)" d="M0 0h100v${h}H0z"/>`,
    paths(shapes.filter((s) => !s.network && !s.context), 'fill="#0e2f24" stroke="#163d2e" stroke-width=".12"'),
    paths(shapes.filter((s) => !s.network && s.context), 'fill="#143d2e" stroke="#1f5340" stroke-width=".12"'),
    paths(shapes.filter((s) => s.network), 'fill="#2f8f68" stroke="#7adeae" stroke-width=".28"'),
    `<g opacity=".9"><rect x="76.5" y="1.5" width="22" height="${(0.22 * gh + 1.5).toFixed(2)}" rx="1.6" fill="#06170f" stroke="#fff" stroke-opacity=".14" stroke-width=".2"/>`,
    `<svg x="77.3" y="2.3" width="20.4" height="${(0.204 * gh).toFixed(2)}" viewBox="0 0 100 ${gh}">`,
    paths(globe.filter((s) => !s.network), 'fill="#1b4a39" stroke="#0a241b" stroke-width=".25"'),
    paths(globe.filter((s) => s.network), 'fill="#2f8f68" stroke="#0a241b" stroke-width=".25"'),
    `</svg></g></svg>\n`,
  ].join("\n");
}

const main = async () => {
  const here = path.dirname(new URL(import.meta.url).pathname);
  const root = path.join(here, "..");
  const topology = JSON.parse(
    await readFile(
      path.join(root, "node_modules/world-atlas/countries-110m.json"),
      "utf8",
    ),
  );

  const collection = topojson.feature(topology, topology.objects.countries);

  const shapes = buildShapes(collection, VIEW, { regional: true });
  // Le réseau est dessiné par-dessus le voisinage : l'ordre compte.
  shapes.sort((a, b) => Number(a.network) - Number(b.network));

  const globe = buildShapes(collection, GLOBE, { regional: false });

  const svg = drawBackdrop(shapes, globe);

  const file = `/**
 * Fonds de carte — **fichier généré**, ne pas modifier à la main.
 *
 * Source : Natural Earth 1:110m (domaine public), via \`world-atlas\`.
 * Projection : équirectangulaire, ramenée à 100 unités de large.
 * Régénérer avec \`npm run map:generate\`.
 */

/** Fenêtre régionale : Afrique entière, Europe, Proche-Orient. */
export const WORLD_VIEW = {
  west: ${VIEW.west}, east: ${VIEW.east}, south: ${VIEW.south}, north: ${VIEW.north},
  width: 100, height: ${round(height(VIEW))},
} as const;

/** Planisphère de situation, affiché en médaillon. */
export const GLOBE_VIEW = {
  west: ${GLOBE.west}, east: ${GLOBE.east}, south: ${GLOBE.south}, north: ${GLOBE.north},
  width: 100, height: ${round(height(GLOBE))},
} as const;
`;

  await writeFile(path.join(root, "src/data/world-map.ts"), file, "utf8");
  await writeFile(path.join(root, "public/brand/carte-reseau.svg"), svg, "utf8");
  console.log(
    `Carte écrite : ${shapes.length} pays régionaux, ${globe.length} au planisphère, ${shapes.filter((s) => s.network).length} du réseau.`,
  );
};

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
