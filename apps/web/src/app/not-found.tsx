import Link from "next/link";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { IconArrowRight, IconSearch } from "@/components/icons";
import { currentDictionary } from "@/lib/i18n/server";

/**
 * Page 404, dans la langue du visiteur.
 *
 * Sans ce fichier, une adresse inconnue affichait l'écran générique de
 * Next.js (« This page could not be found »), sans en-tête ni chemin de
 * retour. Ici on garde la charte et on propose les deux actions utiles :
 * suivre un colis, ou revenir à l'accueil.
 *
 * Le texte était en français en dur : un visiteur anglophone tombait sur une
 * page 404 française au milieu de sa visite. Il vient maintenant du
 * dictionnaire, comme le reste du site.
 */

/**
 * L'en-tête de la page 404 lit la langue du visiteur (cookie) : la route ne
 * peut donc pas être pré-rendue à la compilation. Elle est rendue à la
 * requête, comme les autres pages de la vitrine.
 */
export const instant = false;

export async function generateMetadata() {
  const { t } = await currentDictionary();
  return { title: t.system.notFoundTitle };
}

export default async function NotFound() {
  const { t } = await currentDictionary();

  return (
    <>
      <SiteHeader />

      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center px-4 py-16 sm:px-6">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand">
          {t.system.notFoundKicker}
        </p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
          {t.system.notFoundTitle}
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-muted">
          {t.system.notFoundText}
        </p>

        <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
          <Link
            href="/suivi"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-brand px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-dark"
          >
            <IconSearch className="size-4" />
            {t.system.trackParcel}
          </Link>
          <Link
            href="/"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-line bg-surface px-5 py-3 text-sm font-semibold transition hover:border-brand"
          >
            {t.system.backHome}
            <IconArrowRight className="size-4" />
          </Link>
        </div>

        <nav className="mt-8 flex flex-wrap gap-x-4 gap-y-2 text-sm text-muted">
          <Link href="/destinations" className="hover:text-foreground">
            {t.system.docsTitle}
          </Link>
          <Link href="/client" className="hover:text-foreground">
            {t.system.clientArea}
          </Link>
          <Link href="/login" className="hover:text-foreground">
            {t.system.adminArea}
          </Link>
        </nav>
      </main>

      <SiteFooter />
    </>
  );
}
