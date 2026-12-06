/**
 * Nom du cookie de session, partagé entre le navigateur, le proxy Next.js et
 * les composants serveur. Module volontairement sans dépendance : il est
 * importé par le proxy (runtime Edge) et par les pages.
 */
export const SESSION_COOKIE = "mb_session";
