import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/**
 * Relais local vers l'API NestJS.
 *
 * En production, `NEXT_PUBLIC_API_URL` pointe vers le déploiement Vercel de
 * l'API. Dans la prévisualisation Arena, le navigateur ne peut pas joindre
 * `localhost` : `API_URL` est donc un chemin relatif (`/api-proxy/api`) et ce
 * relais transmet la requête au serveur NestJS local. Le préfixe `/api-proxy`
 * évite d'entrer en collision avec les routes internes de Next.js.
 */
const API_ORIGIN = process.env.API_PROXY_TARGET ?? "http://127.0.0.1:3001";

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
    const response = await fetch(target, {
      method,
      headers,
      body,
      redirect: "manual",
      cache: "no-store",
    });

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
        message: `API injoignable sur ${API_ORIGIN}. Démarrez apps/api (npm run build && node dist/main.js).`,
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
