"use client";

import { useState } from "react";

/** Partage natif (WhatsApp, SMS…) sur téléphone, copie du lien ailleurs. */
export function ShareButton({
  title,
  path,
  label,
  copied,
}: {
  title: string;
  path: string;
  label: string;
  copied: string;
}) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        const url = `${window.location.origin}${path}`;
        try {
          if (navigator.share) {
            await navigator.share({ title, url });
            return;
          }
          await navigator.clipboard.writeText(url);
          setDone(true);
          window.setTimeout(() => setDone(false), 2000);
        } catch {
          // Partage annulé ou presse-papiers refusé : rien à annoncer.
        }
      }}
      className="h-11 text-sm font-medium underline underline-offset-4 hover:text-brand"
    >
      <span role="status">{done ? copied : label}</span>
    </button>
  );
}
