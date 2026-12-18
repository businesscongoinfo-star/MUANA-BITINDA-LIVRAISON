import Link from "next/link";
import { redirect } from "next/navigation";
import { API_URL, apiFetch } from "@/lib/api";

// Page de données : elle lit `searchParams` et interroge l'API, donc rendue à
// la requête (pas de pré-rendu statique).
export const instant = false;

export const metadata = {
  title: "Désinscription — NATAPHIL GLOBAL LOGISTICS",
  description:
    "Ne plus recevoir les informations et nouveautés de NATAPHIL GLOBAL LOGISTICS.",
};

/**
 * Page publique de désinscription.
 *
 * Elle n'exige aucun compte : le lien reçu par e-mail porte l'identifiant du
 * client et de la campagne. Le traitement est fait par l'API (idempotent), et
 * la page reste affichable même si le réseau est indisponible côté client.
 */
export default async function UnsubscribePage({
  searchParams,
}: {
  searchParams: Promise<{ client?: string | string[]; campagne?: string | string[] }>;
}) {
  const params = await searchParams;
  const client = first(params.client);
  const campagne = first(params.campagne);

  // L'annuaire Vercel renvoie l'API à cette adresse : sans cette redirection,
  // un client qui ouvre `/newsletter/desinscription?client=…` lirait du JSON.
  if (!client) redirect("/");

  let status: "ok" | "missing" | "error" = "missing";

  if (client) {
    try {
      // `API_URL` (résolu par `resolveApiUrl`) : sur le serveur c'est
      // `API_PROXY_TARGET/api`, jamais l'URL Vercel figée au build — un lien
      // de désinscription ne doit pas dépendre d'une adresse morte.
      const url = new URL(`${API_URL}/newsletter/desinscription`);
      url.searchParams.set("client", client);
      if (campagne) url.searchParams.set("campagne", campagne);
      const response = await apiFetch(url, { cache: "no-store" });
      status = response.ok ? "ok" : "error";
    } catch {
      status = "error";
    }
  }

  return (
    <main className="mx-auto w-full max-w-xl px-4 py-16">
      <div className="rounded-2xl border border-line bg-surface p-8 text-center">
        <h1 className="text-xl font-semibold tracking-tight">
          {status === "ok"
            ? "Vous êtes désinscrit"
            : status === "error"
              ? "Désinscription impossible pour le moment"
              : "Lien incomplet"}
        </h1>

        <p className="mt-3 text-sm leading-relaxed text-muted">
          {status === "ok" && (
            <>
              Votre adresse ne recevra plus nos informations et nouveautés. Les
              messages concernant <strong>vos colis</strong> (enregistrement,
              changement de statut, reçu) continuent normalement : ils font
              partie du suivi de votre expédition.
            </>
          )}
          {status === "error" &&
            "Le service n’a pas répondu. Réessayez dans quelques instants, ou écrivez-nous : nous vous retirons de la liste manuellement."}
        </p>

        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Link
            href="/"
            className="rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white"
          >
            Retour au site
          </Link>
          <Link
            href="/aide"
            className="rounded-xl border border-line px-4 py-2.5 text-sm font-semibold"
          >
            Aide
          </Link>
        </div>
      </div>
    </main>
  );
}

function first(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}
