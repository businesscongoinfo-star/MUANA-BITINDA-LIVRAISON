"use client";

import Link from "next/link";
import { useEffect } from "react";

/**
 * Filet de sécurité global.
 *
 * Sans ce fichier, la moindre exception non capturée dans un Server Component
 * (par exemple un appel d'API qui échoue) affichait à l'utilisateur l'écran
 * générique de Next.js : « This page couldn't load — A server error occurred »,
 * avec un identifiant technique et aucune action possible.
 *
 * Ici, on explique la situation en français, on propose de réessayer et on
 * laisse un identifiant court à communiquer au support.
 */
export default function GlobalError({
  error,
  retry,
  reset,
}: {
  error: Error & { digest?: string };
  /** Relance la récupération des données (recommandé par Next.js). */
  retry?: () => void;
  /** Re-rend sans recharger les données. */
  reset?: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="mx-auto flex min-h-[70vh] max-w-xl flex-col justify-center px-4 py-16">
      <p className="text-xs font-semibold tracking-wide text-muted uppercase">
        NATAPHIL GLOBAL LOGISTICS
      </p>
      <h1 className="mt-2 text-2xl font-semibold">
        Cette page n’a pas pu être chargée
      </h1>
      <p className="mt-3 text-sm leading-relaxed text-muted">
        Le serveur a rencontré une erreur pendant l’affichage. Cela ne vient pas
        de votre compte : vous pouvez réessayer, et si le problème persiste,
        signalez l’identifiant ci-dessous.
      </p>

      {error.digest && (
        <p className="mt-3 rounded-lg border border-line bg-surface px-3 py-2 font-mono text-xs text-muted">
          Identifiant : {error.digest}
        </p>
      )}

      <div className="mt-6 flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => (retry ?? reset)?.()}
          className="rounded-full bg-brand px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-dark"
        >
          Réessayer
        </button>
        <Link
          href="/"
          className="rounded-full border border-line px-5 py-2.5 text-sm font-semibold"
        >
          Retour à l’accueil
        </Link>
        <Link
          href="/suivi"
          className="rounded-full border border-line px-5 py-2.5 text-sm font-semibold"
        >
          Suivre un colis
        </Link>
      </div>
    </main>
  );
}
