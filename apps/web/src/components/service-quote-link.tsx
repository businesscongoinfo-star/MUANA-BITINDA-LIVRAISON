"use client";

import type { QuoteMode } from "@/lib/api";
import Link from "next/link";
import { useFeatures } from "@/lib/i18n/client";

/**
 * Événement émis par les cartes de service pour qualifier la demande de devis.
 *
 * Il évite un aller-retour : le visiteur qui clique « Démarrer » sur la carte
 * « Transport maritime » arrive sur le formulaire déjà réglé sur le maritime,
 * avec l'objet de la demande pré-rempli. Aucun paramètre d'URL n'est utilisé :
 * l'ancre `#devis` reste propre et partageable.
 */
export const QUOTE_PRESET_EVENT = "mb:quote-preset";

export type QuotePreset = { mode: QuoteMode; description: string };

export function ServiceQuoteLink({
  mode,
  description,
  label,
}: QuotePreset & { label: string }) {
  if (!useFeatures().quotes) return null;
  return (
    <Link
      href="/#devis"
      onClick={() => {
        // L'événement part avant le défilement : le formulaire est déjà réglé
        // quand le visiteur l'atteint.
        if (typeof window !== "undefined") {
          window.dispatchEvent(
            new CustomEvent<QuotePreset>(QUOTE_PRESET_EVENT, {
              detail: { mode, description },
            }),
          );
        }
      }}
      className="inline-flex min-h-11 items-center self-start rounded-lg bg-brand px-4 text-sm font-semibold hover:bg-brand-light"
    >
      {label}
    </Link>
  );
}
