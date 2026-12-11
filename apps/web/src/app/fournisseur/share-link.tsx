"use client";

import { useState } from "react";

/**
 * Copie du lien public de la boutique.
 *
 * Le vendeur partage sa vitrine par WhatsApp bien plus souvent qu'il ne la
 * visite : le lien doit se copier en un geste, et être affiché en entier pour
 * qu'on puisse aussi le lire à voix haute au téléphone.
 */
export function ShareShopLink({ path }: { path: string }) {
  const [copied, setCopied] = useState(false);
  const full =
    typeof window === "undefined" ? path : `${window.location.origin}${path}`;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <code className="min-w-0 flex-1 truncate rounded-lg bg-slate-50 px-2 py-1.5 font-mono text-[11px] text-slate-700">
        {full}
      </code>
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(full);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 2000);
          } catch {
            // Presse-papiers refusé : le lien reste sélectionnable à l'écran.
          }
        }}
        className="shrink-0 rounded-lg border border-line bg-white px-2.5 py-1.5 text-[11px] font-medium hover:border-brand/40"
      >
        {copied ? "Copié ✓" : "Copier le lien"}
      </button>
    </div>
  );
}
