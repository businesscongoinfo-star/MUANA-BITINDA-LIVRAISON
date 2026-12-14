import { API_URL, apiFetch } from "@/lib/api";

/**
 * Téléchargement du reçu en PDF.
 *
 * Le reçu est fabriqué par l'API (le même fichier que celui joint à l'e-mail).
 * On le relaie ici plutôt que d'exposer l'URL de l'API au navigateur.
 *
 * Deux entrées :
 *  - `POST /client/recu/<id>/pdf` avec le champ `tel` dans le **corps** : c'est
 *    ce qu'utilise le bouton « Télécharger le PDF » ;
 *  - `GET ?tel=…` conservé pour les liens existants (anciens reçus partagés).
 *
 * Le numéro de téléphone est une donnée personnelle : en POST il ne traverse
 * ni l'historique du navigateur, ni les journaux d'accès.
 */
async function relay(id: string, phone: string) {
  if (!phone.replace(/\D/g, "")) {
    return new Response("Numéro de téléphone requis.", { status: 400 });
  }

  const upstream = await apiFetch(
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

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const form = await request.formData().catch(() => null);
  return relay(id, String(form?.get("tel") ?? ""));
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  return relay(id, new URL(request.url).searchParams.get("tel") ?? "");
}
