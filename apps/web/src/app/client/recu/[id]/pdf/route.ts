import { API_URL } from "@/lib/api";

/**
 * Téléchargement du reçu en PDF.
 *
 * Le reçu est fabriqué par l'API (le même fichier que celui joint à l'e-mail).
 * On le relaie ici plutôt que d'exposer l'URL de l'API au navigateur : le
 * paramètre `tel` reste ainsi dans une URL relative du site.
 *
 *   /client/recu/<id>/pdf?tel=+242060000001
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const phone = new URL(request.url).searchParams.get("tel") ?? "";

  if (!phone.replace(/\D/g, "")) {
    return new Response("Numéro de téléphone requis.", { status: 400 });
  }

  const upstream = await fetch(
    `${API_URL}/public/receipt/${encodeURIComponent(id)}/pdf?phone=${encodeURIComponent(phone)}`,
    { cache: "no-store" },
  );

  if (!upstream.ok) {
    // 404 = numéro qui ne correspond pas à ce colis : on ne divulgue pas
    // l'existence du reçu, on renvoie simplement une absence.
    return new Response("Reçu introuvable.", {
      status: upstream.status === 404 ? 404 : 502,
    });
  }

  return new Response(await upstream.arrayBuffer(), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition":
        upstream.headers.get("content-disposition") ?? "inline",
      "cache-control": "private, no-store",
    },
  });
}
