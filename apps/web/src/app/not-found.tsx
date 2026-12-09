import Link from "next/link";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { IconArrowRight, IconSearch } from "@/components/icons";

/**
 * Page 404 en français.
 *
 * Sans ce fichier, une adresse inconnue affichait l'écran générique de
 * Next.js (« This page could not be found ») en anglais, sans en-tête ni
 * chemin de retour. Ici on garde la charte et on propose les deux actions
 * utiles : suivre un colis, ou revenir à l'accueil.
 */
export const metadata = {
  title: "Page introuvable",
};

/**
 * L'en-tête de la page 404 lit la langue du visiteur (cookie) : la route ne
 * peut donc pas être pré-rendue à la compilation. Elle est rendue à la
 * requête, comme les autres pages de la vitrine.
 */
export const instant = false;

export default function NotFound() {
  return (
    <>
      <SiteHeader />

      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center px-4 py-16 sm:px-6">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand">
          Erreur 404
        </p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
          Cette page n’existe pas
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-muted">
          Le lien est peut-être incomplet, ou la page a été déplacée. Votre
          numéro de suivi, lui, reste valable : vous pouvez le saisir
          directement.
        </p>

        <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
          <Link
            href="/suivi"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-brand px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-dark"
          >
            <IconSearch className="size-4" />
            Suivre un colis
          </Link>
          <Link
            href="/"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-line bg-surface px-5 py-3 text-sm font-semibold transition hover:border-brand"
          >
            Retour à l’accueil
            <IconArrowRight className="size-4" />
          </Link>
        </div>

        <nav className="mt-8 flex flex-wrap gap-x-4 gap-y-2 text-sm text-muted">
          <Link href="/destinations" className="hover:text-foreground">
            Destinations
          </Link>
          <Link href="/client" className="hover:text-foreground">
            Espace client
          </Link>
          <Link href="/login" className="hover:text-foreground">
            Espace administration
          </Link>
        </nav>
      </main>

      <SiteFooter />
    </>
  );
}
