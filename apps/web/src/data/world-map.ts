/**
 * Fonds de carte — **fichier généré**, ne pas modifier à la main.
 *
 * Source : Natural Earth 1:110m (domaine public), via `world-atlas`.
 * Projection : équirectangulaire, ramenée à 100 unités de large.
 * Régénérer avec `npm run map:generate`.
 */

/** Fenêtre régionale : Afrique entière, Europe, Proche-Orient. */
export const WORLD_VIEW = {
  west: -22, east: 62, south: -37, north: 60,
  width: 100, height: 115.5,
} as const;

/** Planisphère de situation, affiché en médaillon. */
export const GLOBE_VIEW = {
  west: -180, east: 180, south: -58, north: 84,
  width: 100, height: 39.4,
} as const;
