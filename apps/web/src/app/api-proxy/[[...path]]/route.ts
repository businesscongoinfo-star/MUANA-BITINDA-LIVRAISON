import { NextResponse } from "next/server";
import { apiFetch } from "@/lib/api";
import type { NextRequest } from "next/server";

/**
 * Relais local vers l'API NestJS.
 *
 * Le navigateur appelle toujours ce relais (chemin relatif `/api-proxy`) :
 * ni CORS ni adresse d'API figée au build. Le préfixe `/api-proxy` évite
 * d'entrer en collision avec les routes internes de Next.js. `API_URL`
 * ignorait naguère le relais au profit de `NEXT_PUBLIC_API_URL` (URL Vercel
 * figée au build) — tant que ce déploiement reste en pause, le rendu serveur
 * échouait : `resolveApiUrl` ne lit plus que ce relais et `API_PROXY_TARGET`.
 */
// `API_PROXY_TARGET` est la seule source de vérité en production (l'adresse
// de l'API, par exemple https://muana-bitinda-livraison-3.onrender.com).
// L'ancien repli sur `RENDER_EXTERNAL_URL` faisait le tour par le site lui-
// même (`/api/…` n'existe pas côté Next) : au lieu d'une erreur nette, le
// relais attendait une réponse absente. Sans variable : échec net immédiat
// vers l'API locale, message explicite — et en local, le repli sur 3001.
const API_ORIGIN = (process.env.API_PROXY_TARGET ?? "http://127.0.0.1:3001")
  .trim()
  .replace(/\/+$/, "");

const RELAY_TIMEOUT_MS = 29_000;
/** Laisse la fonction serveur vivre aussi longtemps que ce délai. */
export const maxDuration = 30;

async function relay(request: NextRequest, path: string[] | undefined) {
  const target = new URL(`/api${path?.length ? `/${path.join("/")}` : ""}`, API_ORIGIN);
  target.search = request.nextUrl.search;

  const headers = new Headers(request.headers);
  headers.delete("host");
  headers.delete("connection");
  headers.delete("content-length");

  const method = request.method;
  const body = method === "GET" || method === "HEAD" ? undefined : await request.arrayBuffer();

  try {
    // Délai généreux ici : le relais laisse le temps à un transfert de photo ou
    // à une demande Mobile Money. Il se passe en argument : `apiFetch` coupait
    // sinon tout à 8 s, quel que soit le signal fourni.
    const response = await apiFetch(
      target,
      { method, headers, body, redirect: "manual", cache: "no-store" },
      RELAY_TIMEOUT_MS,
    );

    const outHeaders = new Headers(response.headers);
    outHeaders.delete("content-encoding");
    outHeaders.delete("content-length");
    outHeaders.delete("transfer-encoding");

    return new NextResponse(response.body, {
      status: response.status,
      headers: outHeaders,
    });
  } catch {
    return NextResponse.json(
      {
        statusCode: 502,
        message: `API injoignable sur ${API_ORIGIN}. Vérifiez la variable API_PROXY_TARGET (en local : démarrez apps/api sur le port 3001).`,
      },
      { status: 502 },
    );
  }
}

export async function GET(request: NextRequest, context: { params: Promise<{ path?: string[] }> }) {
  const { path } = await context.params;
  return relay(request, path);
}

export const POST = GET;
export const PATCH = GET;
export const PUT = GET;
export const DELETE = GET;
