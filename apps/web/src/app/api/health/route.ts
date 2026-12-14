import { NextResponse } from "next/server";

/**
 * Sonde de disponibilité du site.
 *
 * Volontairement séparée des pages : elle ne lit ni la session, ni la langue,
 * ni l'API. Une sonde qui interroge des données transforme une API lente en
 * service « mort » — l'hébergeur redémarre alors un site qui allait bien.
 *
 * Réponse : `{"ok":true,"service":"web"}`. Sert de Health Check Path sur
 * Render (`/api/health`).
 *
 * Pas de `dynamic = "force-dynamic"` : avec `cacheComponents`, Next.js refuse
 * ce réglage de segment ; un gestionnaire de route qui lit la requête n'est
 * pas pré-rendu de toute façon.
 */
export function GET() {
  return NextResponse.json(
    { ok: true, service: "web" },
    { headers: { "cache-control": "no-store" } },
  );
}
