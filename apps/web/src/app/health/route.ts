import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/**
 * Sonde de disponibilité — variante `/health`.
 *
 * Même réponse que `/api/health` : un seul et même état de santé, deux
 * chemins. Les hébergeurs et les moniteurs ne s'accordent pas tous sur le
 * même Health Check Path (`/health` est le plus courant, Render accepte
 * l'un comme l'autre) ; servir les deux évite qu'un réglage mal recopié
 * fasse échouer la sonde et déclenche une boucle de redémarrages sur un
 * service qui fonctionne pourtant.
 *
 * Volontairement séparée des pages : elle ne lit ni la session, ni la
 * langue, ni l'API — une sonde qui interroge des données transforme une
 * API lente en service « mort ».
 *
 * Réponse : `{"ok":true,"service":"web"}`. Sert de Health Check Path sur
 * Render (`/health` ou `/api/health`).
 *
 * Pas de `dynamic = "force-dynamic"` : avec `cacheComponents`, Next.js
 * refuse ce réglage de segment ; un gestionnaire de route qui lit la
 * requête n'est pas pré-rendu de toute façon.
 */
/**
 * Réveil en arrière-plan de l'API.
 *
 * Render met l'API en veille après ~15 min sans visiteur ; au réveil, la
 * première page qui doit lire des données patiente et affiche un écran vide.
 * La sonde du site, elle, est régulière (Health Checks / moniteur externe) :
 * chaque passage profite pour envoyer un ping à l'API. Même interrompu au
 * bout de 3 s, la requête a déjà été reçue par Render, qui lance le réveil.
 *
 * Jamais `await` : la réponse `/health` reste instantanée — une sonde qui
 * dépend d'une API lente ferait passer un service sain pour « mort ».
 */
function wakeApiInBackground() {
  const target = (process.env.API_PROXY_TARGET ?? "")
    .trim()
    .replace(/\/+$/, "");
  if (!target.startsWith("http")) return;
  void fetch(`${target}/health`, {
    cache: "no-store",
    signal: AbortSignal.timeout(3_000),
  }).catch(() => undefined);
}

export function GET(request: NextRequest) {
  // Lire la requête ancre ce gestionnaire à l'appel courant : sans cela,
  // Next le pré-rend en fichier statique au build et le ping de réveil ne
  // partirait jamais au fil des heures.
  request.headers.get("user-agent");
  wakeApiInBackground();
  return NextResponse.json(
    { ok: true, service: "web" },
    { headers: { "cache-control": "no-store" } },
  );
}
