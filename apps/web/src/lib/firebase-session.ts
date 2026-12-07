import "server-only";
import { cookies } from "next/headers";
import { SESSION_COOKIE } from "./session-cookie";

/** Nom du cookie qui porte le jeton d'identification Firebase. */
export { SESSION_COOKIE };

/**
 * Lit le jeton de session côté serveur (composants serveur, actions).
 *
 * La vérification cryptographique du jeton est faite par l'API (via le SDK
 * Admin) : ici, on transmet fidèlement ce que le navigateur a signé.
 */
export async function getSessionToken(): Promise<string | null> {
  const store = await cookies();
  return store.get(SESSION_COOKIE)?.value ?? null;
}

/** Décodage *non vérifié* de la charge utile, pour l'affichage uniquement. */
export function decodeSessionUser(
  token: string | null,
): { uid: string; email?: string; name?: string; role?: string } | null {
  if (!token) return null;

  try {
    const [, payload] = token.split(".");
    const json = Buffer.from(payload, "base64url").toString("utf8");
    const claims = JSON.parse(json) as {
      sub?: string;
      user_id?: string;
      email?: string;
      name?: string;
      /** Revendication personnalisée `role` (facultative côté Firebase). */
      role?: string;
    };

    const uid = claims.sub ?? claims.user_id;
    if (!uid) return null;

    return {
      uid,
      email: claims.email,
      name: claims.name,
      role: typeof claims.role === "string" ? claims.role : undefined,
    };
  } catch {
    return null;
  }
}

/** Utilisateur courant (affichage) ou `null` si la session est absente. */
export async function getSessionUser() {
  return decodeSessionUser(await getSessionToken());
}
