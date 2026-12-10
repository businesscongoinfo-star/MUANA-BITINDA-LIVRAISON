"use client";

/**
 * Mise en page d'impression des talons.
 *
 * Deux formats sont attendus au guichet, et le choix se fait **au moment
 * d'imprimer**, sans quitter la page :
 *
 *  - **étiquette 100 × 150 mm** — pour les imprimantes d'étiquettes du dépôt,
 *    un talon par page, collé directement sur le carton ;
 *  - **A4, 4 talons par feuille** — pour l'imprimante ordinaire du bureau,
 *    à découper aux ciseaux.
 *
 * Le format voyage dans `?format=` : la page est rendue côté serveur, donc un
 * simple lien suffit à basculer, et l'impression reste reproductible (on peut
 * rouvrir l'adresse plus tard et retrouver le même document).
 */

export type LabelFormat = "label" | "a4";

export function parseLabelFormat(raw: string | undefined): LabelFormat {
  return raw === "a4" ? "a4" : "label";
}

export function LabelToolbar({
  format,
  count,
  current,
}: {
  format: LabelFormat;
  count: number;
  current: string;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2 print:hidden">
      <button
        type="button"
        onClick={() => window.print()}
        className="rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-dark"
      >
        Imprimer {count > 1 ? `les ${count} talons` : "le talon"}
      </button>

      <div className="flex overflow-hidden rounded-xl border border-line text-xs font-medium">
        <a
          href={`${current}?format=label`}
          aria-current={format === "label" ? "page" : undefined}
          className={`px-3 py-2 ${
            format === "label" ? "bg-brand text-white" : "bg-surface hover:bg-background"
          }`}
        >
          Étiquette 100 × 150 mm
        </a>
        <a
          href={`${current}?format=a4`}
          aria-current={format === "a4" ? "page" : undefined}
          className={`border-l border-line px-3 py-2 ${
            format === "a4" ? "bg-brand text-white" : "bg-surface hover:bg-background"
          }`}
        >
          A4 — 4 par feuille
        </a>
      </div>

      <p className="text-[11px] text-muted">
        Vérifiez que la case « en-têtes et pieds de page » est décochée dans la
        boîte d’impression : le talon doit tenir dans la page.
      </p>
    </div>
  );
}
