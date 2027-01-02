import { API_URL, apiFetch } from "@/lib/api";

/**
 * Reçu en PDF.
 *
 * Il est fabriqué par l'API (le même fichier que celui joint à l'e-mail) et
 * relayé ici plutôt que d'exposer l'URL de l'API au navigateur. Il se
 * télécharge ; `voir=1` l'affiche, pour les téléphones qui impriment depuis
 * leur lecteur de PDF.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const query = new URL(request.url).searchParams;
  const phone = query.get("tel") ?? "";
  if (!phone.replace(/\D/g, "")) {
    return new Response("Numéro de téléphone requis.", { status: 400 });
  }

  const upstream = await apiFetch(
    `${API_URL}/public/receipt/${encodeURIComponent(id)}/pdf?phone=${encodeURIComponent(phone)}`,
    { cache: "no-store" },
  ).catch(() => null);

  if (!upstream?.ok) {
    // 404 = numéro qui ne correspond pas à ce colis : on ne divulgue pas
    // l'existence du reçu, on renvoie simplement une absence.
    return new Response("Reçu introuvable.", {
      status: upstream?.status === 404 ? 404 : 502,
    });
  }

  const name = /filename="([^"]+)"/.exec(upstream.headers.get("content-disposition") ?? "")?.[1];
  return new Response(await upstream.arrayBuffer(), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `${query.has("voir") ? "inline" : "attachment"}; filename="${name ?? "recu.pdf"}"`,
      "cache-control": "private, no-store",
    },
  });
}
