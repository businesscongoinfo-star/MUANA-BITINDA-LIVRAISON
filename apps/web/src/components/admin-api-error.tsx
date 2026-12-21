import Link from "next/link";
import { API_URL, ApiError, apiFetch } from "@/lib/api";

/**
 * Aide au diagnostic, affichée dans l'espace d'administration quand l'API
 * ne peut pas répondre (503) ou refuse la session (401/403).
 *
 * Sans elle, une page de liste se contentait de planter sur un écran générique
 * « This page couldn't load », sans indiquer quel réglage manquait.
 */
export type AdminApiProblem = {
  status: number;
  message: string;
  /** Sondes complémentaires, pour savoir ce qui répond encore. */
  notes: string[];
};

/** Convertit une exception d'appel API en problème lisible. */
export function toApiProblem(cause: unknown): AdminApiProblem {
  if (cause instanceof ApiError) {
    return { status: cause.status, message: cause.message, notes: [] };
  }
  // Erreur inattendue (réponse non JSON, forme de données inattendue) : sans le
  // message d'origine, l'écran affichait « Impossible de joindre l'API » alors
  // que l'API avait répondu — et le vrai motif restait invisible.
  const detail =
    cause instanceof Error && cause.message
      ? `Réponse inattendue de l’API : ${cause.message}`
      : "Impossible de joindre l'API.";
  return { status: 0, message: detail, notes: [] };
}

/**
 * Complete le problème avec l'état réel des routes qui ne dépendent pas de
 * Firestore (santé, statistiques publiques) : cela distingue une clé de compte
 * de service manquante d'une panne réseau.
 */
export async function describeApiProblem(
  cause: unknown,
): Promise<AdminApiProblem> {
  const problem = toApiProblem(cause);

  try {
    // La sonde vit **hors** du préfixe `/api` (Nest est monté avec
    // `exclude: ['health']`, et sur Vercel une réécriture dédiée relaie
    // `/health`). Viser `${API_URL}/health` interrogerait `/api/health`, qui
    // n'existe pas en local : le diagnostic annoncerait une panne inexistante.
    const healthUrl = `${API_URL.replace(/\/api$/, "")}/health`;
    const response = await apiFetch(healthUrl, { cache: "no-store" });
    problem.notes.push(
      response.ok
        ? "La sonde /api/health répond : le serveur d'API est en ligne."
        : `La sonde /api/health répond ${response.status}.`,
    );
  } catch {
    problem.notes.push("La sonde /api/health est injoignable.");
  }

  return problem;
}

const TITLES: Record<number, string> = {
  0: "API injoignable",
  401: "Session expirée",
  403: "Accès refusé",
  503: "Serveur non configuré",
};

/**
 * Encadré d'erreur avec la marche à suivre.
 */
export function ApiErrorPanel({ problem }: { problem: AdminApiProblem }) {
  const title = TITLES[problem.status] ?? "Erreur de l'API";

  return (
    <div className="mt-6 rounded-xl border border-rose-500/30 bg-rose-500/15 p-4 text-sm text-rose-200 sm:p-5">
      <p className="font-semibold">
        {title} · {problem.status === 0 ? "réseau" : `HTTP ${problem.status}`}
      </p>
      <p className="mt-1 leading-relaxed">{problem.message}</p>

      {problem.notes.length > 0 && (
        <ul className="mt-2 list-disc space-y-0.5 pl-5 text-xs text-rose-300">
          {problem.notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      )}

      {problem.status === 401 && (
        <p className="mt-3">
          <Link
            href="/login?next=/admin"
            className="font-semibold underline underline-offset-2"
          >
            Se reconnecter
          </Link>{" "}
          (le jeton dure une heure).
        </p>
      )}

      {problem.status === 503 && (
        <div className="mt-3 space-y-2 text-xs leading-relaxed text-rose-300">
          <p className="font-semibold text-rose-200">
            Le serveur n’est pas encore relié à Firebase. À faire une seule fois
            :
          </p>
          <ol className="list-decimal space-y-1 pl-5">
            <li>
              Firebase Console → Paramètres du projet → Comptes de service → «
              Générer une nouvelle clé privée ».
            </li>
            <li>
              Vercel → projet <code>muana-bitinda-livraison-api</code> →
              Settings → Environment Variables → ajouter{" "}
              <code>FIREBASE_SERVICE_ACCOUNT</code> avec le JSON de la clé{" "}
              <strong>sur une seule ligne</strong>.
            </li>
            <li>Redéployer le projet (Deployments → ⋯ → Redeploy).</li>
          </ol>
        </div>
      )}
    </div>
  );
}
