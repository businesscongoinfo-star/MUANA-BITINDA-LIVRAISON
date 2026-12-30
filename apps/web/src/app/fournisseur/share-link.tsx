"use client";

import { useState, useSyncExternalStore } from "react";
import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import { ghost } from "./styles";

/**
 * Lien public de la boutique, à copier ou à envoyer.
 *
 * L'origine du site n'est lue qu'après l'hydratation : le serveur ne la
 * connaît pas, et deux textes différents feraient régénérer la page.
 */
export function ShareShopLink({ path, name }: { path: string; name: string }) {
  const text = useAdminText();
  const [copied, setCopied] = useState(false);
  const origin = useSyncExternalStore(
    () => () => {},
    () => window.location.origin,
    () => "",
  );
  const full = `${origin}${path}`;

  return (
    <div>
      <p className="break-all rounded-lg bg-surface-2 px-3 py-2.5 text-sm">{full}</p>
      <div className="mt-3 flex flex-wrap gap-2">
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
          className={ghost}
        >
          <span role="status">{copied ? text("vendeur/copie") : text("vendeur/copier-lien")}</span>
        </button>
        <a
          href={`https://wa.me/?text=${encodeURIComponent(`${name} ${full}`)}`}
          target="_blank"
          rel="noreferrer"
          className={ghost}
        >
          WhatsApp
        </a>
      </div>
    </div>
  );
}
