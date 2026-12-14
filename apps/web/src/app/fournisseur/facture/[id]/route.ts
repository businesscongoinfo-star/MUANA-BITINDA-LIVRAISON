import { API_URL, apiFetch } from "@/lib/api";
import { readSession } from "@/lib/server-api";

/**
 * Facture d'une commande boutique, en PDF.
 *
 * Le vendeur ouvre ce lien depuis son espace : le navigateur n'envoie pas de
 * jeton `Authorization` sur un lien, c'est donc ici — côté serveur — qu'on
 * ajoute celui de la session avant d'appeler l'API. L'API vérifie que la
 * commande appartient bien à la boutique du compte connecté ; cette route ne
 * fait que relayer.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const session = await readSession();
  if (!session.token) {
    return new Response("Session expirée : reconnectez-vous.", { status: 401 });
  }

  const download = new URL(request.url).searchParams.has("telecharger");
  const upstream = await apiFetch(
    `${API_URL}/shop/vendor/orders/${encodeURIComponent(id)}/invoice${download ? "?download=1" : ""}`,
    {
      cache: "no-store",
      headers: { authorization: `Bearer ${session.token}` },
    },
  ).catch(() => null);

  if (!upstream || !upstream.ok) {
    return new Response("Facture introuvable.", {
      status: upstream?.status === 404 ? 404 : 502,
    });
  }

  const headers: Record<string, string> = {
    "content-type": "application/pdf",
    "cache-control": "private, no-store",
  };
  const disposition = upstream.headers.get("content-disposition");
  if (disposition) headers["content-disposition"] = disposition;

  return new Response(await upstream.arrayBuffer(), { headers });
}
