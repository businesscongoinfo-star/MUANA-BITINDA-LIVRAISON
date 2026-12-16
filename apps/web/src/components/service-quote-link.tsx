"use client";

import type { QuoteMode } from "@/lib/api";
import Link from "next/link";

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
      className="group inline-flex items-center gap-1.5 self-start rounded-lg bg-brand px-3.5 py-2 text-[12px] font-semibold text-white transition-colors hover:bg-brand-dark"
    >
      {label}
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
        className="size-3.5 transition group-hover:translate-x-0.5"
      >
        <path d="M4 12h15M13 6l6 6-6 6" />
      </svg>
    </Link>
  );
}
