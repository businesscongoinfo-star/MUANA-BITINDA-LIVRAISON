// Hors de `ui.tsx` : une constante exportée d'un module client n'est, côté
// serveur, qu'une référence — dans un gabarit `${card}`, la classe se perdait.

/** Styles partagés du back-office : une seule source pour les champs. */
export const input =
  "mt-1.5 min-h-11 w-full rounded-lg border border-line bg-background px-3 py-2 text-[15px] outline-none focus:border-brand focus:ring-2 focus:ring-brand/25";
export const fieldLabel = "text-sm font-medium";
export const button =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-brand px-4 text-sm font-semibold hover:bg-brand-dark disabled:opacity-60";
export const ghost =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-line bg-surface px-3.5 text-sm font-medium hover:border-foreground disabled:opacity-50";

/** Carte d'une section. */
export const card = "rounded-xl border border-line bg-surface";
export const cardTitle = "text-base normal-case";
