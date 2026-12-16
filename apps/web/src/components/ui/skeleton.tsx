/**
 * Bloc de chargement — le pointillé qui respire.
 *
 * `animate-pulse` (Tailwind) fait varier l'opacité : la page parait déjà
 * structurée pendant que le serveur la prépare, au lieu d'un blanc soudain.
 * Les blocs sont masqués des lecteurs d'écran (`aria-hidden`) ; le texte
 * utile est porté par `PageSkeleton` / `PanelSkeleton`.
 */
export function Skeleton({ className = "" }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={`block animate-pulse rounded-lg bg-line ${className}`}
    />
  );
}
