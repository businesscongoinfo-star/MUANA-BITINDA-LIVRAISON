"use client";

import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import type { NewsletterAnnouncement } from "@/lib/api";

/**
 * Bandeau d'annonce : la dernière campagne publiée par l'administration,
 * visible sur le site public tant que l'utilisateur ne l'a pas fermée.
 *
 * Le état « fermée » vit dans le stockage local, lu via
 * `useSyncExternalStore` (comme l'état réseau du checkout) : aucun
 * `setState` dans un effet, pas de clignotement au chargement.
 */

const listeners = new Set<() => void>();

function subscribeDismissals(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notifyDismissals(): void {
  for (const listener of listeners) listener();
}

function isDismissed(key: string): boolean {
  try {
    return localStorage.getItem(key) === "dismissed";
  } catch {
    // Stockage indisponible : l'annonce reste visible.
    return false;
  }
}

function visibleFor(pathname: string, key: string): boolean {
  // Les espaces de l'équipe (administration, fournisseurs) ont leurs propres
  // écrans : l'annonce concerne le site public.
  if (pathname.startsWith("/admin") || pathname.startsWith("/fournisseur")) return false;
  return !isDismissed(key);
}

export function AnnouncementView({
  announcement,
  label,
  closeLabel,
}: {
  announcement: NewsletterAnnouncement;
  label: string;
  closeLabel: string;
}) {
  const pathname = usePathname();
  const dismissalKey = `ntp-announcement-${announcement.id}`;
  const visible = useSyncExternalStore(
    subscribeDismissals,
    () => visibleFor(pathname, dismissalKey),
    () => false,
  );

  if (!visible) return null;

  const dismiss = () => {
    try {
      localStorage.setItem(dismissalKey, "dismissed");
    } catch {
      // Rien à faire : fermer suffit pour cette visite.
    }
    notifyDismissals();
  };

  return (
    <div role="status" aria-live="polite" className="border-b border-brand/30 bg-brand/10">
      <div className="mx-auto flex max-w-6xl items-start gap-3 px-4 py-2.5">
        <span className="mt-0.5 shrink-0 rounded-md bg-brand px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-background">
          {label}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-foreground">{announcement.subject}</p>
          <p className="mt-0.5 line-clamp-2 whitespace-pre-line text-[11px] text-muted">
            {announcement.body}
          </p>
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label={closeLabel}
          className="shrink-0 rounded-lg border border-line px-2 py-1 text-xs text-muted hover:border-brand/50 hover:text-foreground"
        >
          ✕
        </button>
      </div>
    </div>
  );
}
