import { Skeleton } from "./skeleton";

/**
 * Squelette de page **publique**.
 *
 * Les pages de la vitrine portent leur propre en-tête (`SiteHeader` est dans
 * la page, pas dans le layout racine) : pendant le chargement, rien ne reste
 * en haut — le squelette reproduit donc la barre de navigation, puis un
 * héros et une grille de cartes, à la même place que le contenu réel. Le
 * passage du squelette à la page ne fait pas sauter la mise en page.
 *
 * `label` vient du dictionnaire (`t.common.loading`) : annoncé une fois aux
 * lecteurs d'écran, en la langue du visiteur.
 */
export function PageSkeleton({ label }: { label: string }) {
  return (
    <div aria-busy="true">
      <p className="sr-only" aria-live="polite">
        {label}
      </p>

      {/* Barre de navigation factice, à la hauteur du vrai header. */}
      <div className="border-b border-line bg-surface">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <Skeleton className="h-9 w-36 rounded-xl" />
          <div className="hidden gap-5 md:flex">
            <Skeleton className="h-4 w-16" />
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-4 w-16" />
          </div>
          <Skeleton className="h-9 w-28 rounded-xl" />
        </div>
      </div>

      <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6">
        <Skeleton className="h-64 w-full rounded-3xl sm:h-80" />
        <Skeleton className="mt-10 h-7 w-56 rounded-lg" />
        <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          <Skeleton className="h-52 w-full rounded-2xl" />
          <Skeleton className="h-52 w-full rounded-2xl" />
          <Skeleton className="h-52 w-full rounded-2xl" />
        </div>
      </div>
    </div>
  );
}

/**
 * Squelette d'**espace de travail** (administration, espace fournisseur).
 *
 * Ces segments ont leur propre layout — en-tête et menu latéral restent
 * affichés pendant le chargement ; seul le contenu principal est remplacé :
 * titre, ligne de statistiques, puis la table ou le panneau principal.
 */
export function PanelSkeleton({ label }: { label: string }) {
  return (
    <div aria-busy="true" className="w-full min-w-0">
      <p className="sr-only" aria-live="polite">
        {label}
      </p>

      <Skeleton className="h-8 w-64 max-w-full rounded-lg" />
      <Skeleton className="mt-3 h-4 w-96 max-w-full rounded-lg" />

      <div className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Skeleton className="h-28 w-full rounded-2xl" />
        <Skeleton className="h-28 w-full rounded-2xl" />
        <Skeleton className="h-28 w-full rounded-2xl" />
        <Skeleton className="h-28 w-full rounded-2xl" />
      </div>

      <Skeleton className="mt-6 h-72 w-full rounded-2xl" />
    </div>
  );
}
