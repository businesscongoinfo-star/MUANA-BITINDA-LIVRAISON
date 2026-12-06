import "server-only";
import { getSessionToken } from "./firebase-session";
import type { ApiSession } from "./api";

/**
 * Session côté serveur Next.js.
 *
 * Les pages et les Server Actions protégées passent par ici : le jeton
 * d'identification Firebase est lu dans le cookie `mb_session`, puis transmis à
 * l'API dans l'en-tête `Authorization`. C'est l'API qui vérifie
 * cryptographiquement le jeton et applique les permissions.
 */
export async function readSession(): Promise<ApiSession> {
  return { token: await getSessionToken() };
}
