import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/session-cookie";

/**
 * Protection des pages d'administration.
 *
 * Le cookie `mb_session` porte le jeton d'identification Firebase. On vérifie
 * ici sa présence et sa date d'expiration (décodage **non vérifié**, comme le
 * recommande Firebase pour le routage) : la vérification cryptographique et les
 * permissions sont appliquées par l'API sur chaque requête de données.
 *
 * Un jeton absent ou expiré renvoie vers `/login?next=…`.
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const token = request.cookies.get(SESSION_COOKIE)?.value;

  if (isFresh(token)) return NextResponse.next();

  const url = request.nextUrl.clone();
  url.pathname = "/login";
  url.search = "";
  // D'une page d'administration, on arrive directement sur l'onglet
  // « personnel » du formulaire : sans cela, le personnel tombait sur le
  // formulaire client, qui refuse ses identifiants et le renvoie à l'accueil
  // de l'espace client.
  url.searchParams.set("espace", "personnel");
  url.searchParams.set("next", `${pathname}${search}`);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/admin/:path*"],
};

/** Vrai quand le jeton existe et n'est pas expiré (contrôle de `exp` seul). */
function isFresh(token: string | undefined): boolean {
  if (!token) return false;

  try {
    const payload = token.split(".")[1];
    if (!payload) return false;

    const json = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8"),
    ) as { exp?: number };

    if (!json.exp) return true;
    // Marge de 30 s : le navigateur rafraîchit le jeton avant expiration.
    return json.exp * 1000 > Date.now() + 30_000;
  } catch {
    return false;
  }
}
