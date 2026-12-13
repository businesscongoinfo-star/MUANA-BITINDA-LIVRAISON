"use client";

import { useSyncExternalStore } from "react";

/**
 * Copie du lien public de la boutique.
 *
 * Le vendeur partage sa vitrine par WhatsApp bien plus souvent qu'il ne la
 * visite : le lien doit se copier en un geste, et être affiché en entier pour
 * qu'on puisse aussi le lire à voix haute au téléphone.
 */

/**
 * Origine du site, lue **après** l'hydratation.
 *
 * Le rendu serveur ne connaît pas `window.location.origin` : il affichait le
 * chemin (`/boutique/b/…`), le navigateur affichait l'adresse complète, et
 * React régénérait l'arbre en signalant une erreur d'hydratation. Une source
 * externe lue par `useSyncExternalStore` donne une valeur stable côté serveur
 * (`null`) puis la vraie origine côté navigateur, sans effet ni état local.
 */
function subscribe(): () => void {
  // L'origine ne change pas en cours de session : aucun abonnement nécessaire.
  return () => {};
}

function serverOrigin(): null {
  return null;
}

function browserOrigin(): string {
  return window.location.origin;
}

export function ShareShopLink({ path }: { path: string }) {
  const origin = useSyncExternalStore(subscribe, browserOrigin, serverOrigin);
  const full = origin ? `${origin}${path}` : path;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <code className="min-w-0 flex-1 truncate rounded-lg bg-slate-50 px-2 py-1.5 font-mono text-[11px] text-slate-700">
        {full}
      </code>
      <CopyButton value={origin ? full : path} label="Copier le lien" />
    </div>
  );
}

/** Bouton de copie : le retour visuel est le seul état indispensable. */
function CopyButton({ value, label }: { value: string; label: string }) {
  return (
    <button
      type="button"
      onClick={async (event) => {
        const button = event.currentTarget;
        try {
          await navigator.clipboard.writeText(value);
          button.textContent = "Copié ✓";
          window.setTimeout(() => {
            button.textContent = label;
          }, 2000);
        } catch {
          // Presse-papiers refusé : le lien reste sélectionnable à l'écran.
        }
      }}
      className="shrink-0 rounded-lg border border-line bg-white px-2.5 py-1.5 text-[11px] font-medium hover:border-brand/40"
    >
      {label}
    </button>
  );
}
