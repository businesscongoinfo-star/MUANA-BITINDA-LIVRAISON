"use client";

import Link from "next/link";
import { useEffect } from "react";
import { dictionary, type Locale } from "@/lib/i18n";

/**
 * Filet de sécurité global.
 *
 * Sans ce fichier, la moindre exception non capturée dans un Server Component
 * (par exemple un appel d'API qui échoue) affichait à l'utilisateur l'écran
 * générique de Next.js : « This page couldn't load — A server error occurred »,
 * avec un identifiant technique et aucune action possible.
 *
 * Ici, on explique la situation, on propose de réessayer et on laisse un
 * identifiant court à communiquer au support. Le texte suit la langue choisie :
 * un écran de panne en français au milieu d'une visite anglaise est le dernier
 * endroit où l'on veut perdre quelqu'un.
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

  /*
   * Le composant est client et n'a pas accès au dictionnaire serveur : la
   * langue est relue dans le cookie, avec repli sur le français. Aucune
   * dépendance à l'ordre de rendu, donc aucun décalage d'hydratation possible.
   */
  // Le nom du cookie est dupliqué à dessein : importer `i18n/server` depuis un
  // composant client tirerait `next/headers` dans le bundle du navigateur, et
  // la compilation échoue.
  const cookieLocale =
    typeof document === "undefined"
      ? "fr"
      : (document.cookie
          .split("; ")
          .find((row) => row.startsWith("mb_lang="))
          ?.split("=")[1] ?? "fr");
  const t = dictionary(
    (["fr", "en", "pt"].includes(cookieLocale) ? cookieLocale : "fr") as Locale,
  ).system;

  return (
    <main className="mx-auto flex min-h-[70vh] max-w-xl flex-col justify-center px-4 py-16">
      <p className="text-xs font-semibold tracking-wide text-muted uppercase">
        NATAPHIL GLOBAL LOGISTICS
      </p>
      <h1 className="mt-2 text-2xl font-semibold">{t.errorTitle}</h1>
      <p className="mt-3 text-sm leading-relaxed text-muted">{t.errorText}</p>

      {error.digest && (
        <p className="mt-3 rounded-lg border border-line bg-surface px-3 py-2 font-mono text-xs text-muted">
          {t.errorId} : {error.digest}
        </p>
      )}

      <div className="mt-6 flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => (retry ?? reset)?.()}
          className="rounded-full bg-brand px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-dark"
        >
          {t.retry}
        </button>
        <Link
          href="/"
          className="rounded-full border border-line px-5 py-2.5 text-sm font-semibold"
        >
          {t.backHome}
        </Link>
        <Link
          href="/suivi"
          className="rounded-full border border-line px-5 py-2.5 text-sm font-semibold"
        >
          {t.trackParcel}
        </Link>
      </div>
    </main>
  );
}
