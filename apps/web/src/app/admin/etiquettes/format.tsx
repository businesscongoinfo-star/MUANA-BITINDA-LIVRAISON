"use client";

import { ghost } from "@/app/fournisseur/styles";
import { PrintButton } from "@/components/print-button";
import { useAdminText } from "@/lib/i18n/screens/use-admin-text";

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

export function LabelToolbar({
  format,
  count,
  current,
  auto,
}: {
  format: LabelFormat;
  count: number;
  current: string;
  /** Lance l'impression dès l'arrivée sur la page. */
  auto: boolean;
}) {
  const text = useAdminText();
  const pdf = `${current}/pdf?format=${format}&copies=${count}`;
  const formats = [
    { id: "label", label: text("impression/talon-rouleau") },
    { id: "a4", label: text("impression/talon-a4") },
  ] as const;
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2 print:hidden">
      <PrintButton
        label={text("impression/talons-n").replace("{n}", String(count))}
        pdf={pdf}
        auto={auto}
      />
      <a href={pdf} className={ghost}>
        {text("impression/pdf")}
      </a>

      <div className="flex overflow-hidden rounded-lg border border-line text-sm font-medium">
        {formats.map((item) => (
          <a
            key={item.id}
            href={`${current}?format=${item.id}&copies=${count}`}
            aria-current={format === item.id ? "page" : undefined}
            className={`flex min-h-11 items-center px-3 ${
              format === item.id ? "bg-brand text-[#06231a]" : "bg-surface hover:bg-background"
            }`}
          >
            {item.label}
          </a>
        ))}
      </div>

      <p className="basis-full text-sm text-muted">{text("impression/talon-aide")}</p>
    </div>
  );
}
