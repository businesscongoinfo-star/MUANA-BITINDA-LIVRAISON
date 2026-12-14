import type { NextRequest } from "next/server";
import { apiFetch } from "@/lib/api";

/**
 * Flux produits de la boutique, à coller dans Meta Commerce, Shopify,
 * Chariow, YouCan ou Google Merchant.
 *
 * Le site relaie l'API plutôt que de laisser ces plateformes appeler
 * directement l'API : l'adresse reste celle du site, stable et publique, et
 * c'est le même domaine que celui du catalogue.
 *
 * Aucun cache long : un article publié doit apparaître dans le flux suivant,
 * sinon une campagne publicitaire pousse un produit qui n'est plus vendu.
 */
export async function GET(request: NextRequest) {
  const target = (
    process.env.API_PROXY_TARGET ??
    process.env.NEXT_PUBLIC_SITE_URL ??
    process.env.RENDER_EXTERNAL_URL ??
    "http://127.0.0.1:3001"
  )
    .trim()
    .replace(/\/+$/, "");
  // Le domaine réellement demandé : derrière un proxy, `nextUrl.origin` peut
  // refléter l'adresse interne (0.0.0.0) plutôt que le domaine public.
  const origin = request.headers.get("host")
    ? `https://${request.headers.get("host")}`
    : request.nextUrl.origin;

  try {
    const response = await apiFetch(`${target.replace(/\/$/, "")}/api/shop/feed`, {
      headers: { "x-forwarded-host": new URL(origin).host, "x-forwarded-proto": "https" },
      cache: "no-store",
    });

    if (!response.ok) throw new Error(String(response.status));
    const xml = await response.text();

    return new Response(xml, {
      headers: {
        "content-type": "application/xml; charset=utf-8",
        "cache-control": "public, max-age=300, s-maxage=300",
      },
    });
  } catch {
    // Un flux vide vaut mieux qu'une erreur : les plateformes désactivent un
    // flux en erreur, alors qu'un XML valide sans article garde le catalogue
    // en place jusqu'au prochain passage.
    return new Response(
      '<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0"><channel><title>NATAPHIL — Boutique</title><link>/boutique</link></channel></rss>',
      {
        status: 200,
        headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "no-store" },
      },
    );
  }
}
