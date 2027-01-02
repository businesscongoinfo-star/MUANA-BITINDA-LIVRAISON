"use client";

import { useEffect, useSyncExternalStore } from "react";

/**
 * Bascule de luminosité : **automatique** (défaut — suit le système),
 * **sombre**, **claire**. Le choix est écrit dans localStorage ; un script
 * court dans `layout.tsx` l'applique avant le premier rendu (aucun éclair
 * blanc au chargement).
 *
 * État lu avec `useSyncExternalStore` (rangement + système) : aucun
 * `setState` dans un effet, l'arbre reste stable à l'hydratation.
 */
type Mode = "auto" | "dark" | "light";

const STORAGE_KEY = "nataphil-theme";
const CHANGE_EVENT = "nataphil-theme";

function systemPrefersLight(): boolean {
  return window.matchMedia("(prefers-color-scheme: light)").matches;
}

/** Applique le mode au DOM (classe `light` sur <html>) — effet de bord pur. */
function applyMode(mode: Mode): void {
  const root = document.documentElement;
  if (mode === "auto") {
    localStorage.removeItem(STORAGE_KEY);
    root.classList.toggle("light", systemPrefersLight());
    return;
  }
  localStorage.setItem(STORAGE_KEY, mode);
  root.classList.toggle("light", mode === "light");
}

function readStoredMode(): Mode {
  const stored = localStorage.getItem(STORAGE_KEY);
  return stored === "light" || stored === "dark" ? stored : "auto";
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, onChange);
  const media = window.matchMedia("(prefers-color-scheme: light)");
  const onSystemChange = () => {
    // En mode auto, la préférence système change → réappliquer tout de suite.
    if (readStoredMode() === "auto") {
      applyMode("auto");
      onChange();
    }
  };
  media.addEventListener("change", onSystemChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    media.removeEventListener("change", onSystemChange);
  };
}

function getSnapshot(): string {
  return localStorage.getItem(STORAGE_KEY) ?? "";
}

function getServerSnapshot(): string {
  return "";
}

export function ThemeToggle({
  labels,
  tone = "auto",
}: {
  /** Libellés dans la langue de la vitrine (auto / sombre / clair). */
  labels: { auto: string; dark: string; light: string };
  /** `dark` : posé sur le bandeau vert, dans les deux thèmes. */
  tone?: "auto" | "dark";
}) {
  const stored = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const mode: Mode = stored === "light" || stored === "dark" ? stored : "auto";

  // Chaque changement de mode se traduit en classe sur <html> — jamais en
  // mise à jour d'état pendant l'effet (règle react-hooks/set-state-in-effect).
  useEffect(() => {
    applyMode(mode);
  }, [mode]);

  const next: Mode =
    mode === "auto" ? "dark" : mode === "dark" ? "light" : "auto";
  const currentLabel = labels[mode];

  return (
    <button
      type="button"
      onClick={() => {
        applyMode(next);
        window.dispatchEvent(new Event(CHANGE_EVENT));
      }}
      aria-label={currentLabel}
      title={currentLabel}
      className={`grid size-9 place-items-center rounded-lg border ${
        tone === "dark"
          ? "border-white/25 text-white hover:border-white"
          : "border-line text-foreground hover:border-brand"
      }`}
    >
      {mode === "auto" && (
        <svg
          viewBox="0 0 24 24"
          className="size-4"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          aria-hidden
        >
          <circle cx="12" cy="12" r="8" />
          <path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor" stroke="none" />
        </svg>
      )}
      {mode === "dark" && (
        <svg
          viewBox="0 0 24 24"
          className="size-4"
          fill="currentColor"
          aria-hidden
        >
          <path d="M20.4 14.2A8.6 8.6 0 0 1 9.8 3.6 8.6 8.6 0 1 0 20.4 14.2z" />
        </svg>
      )}
      {mode === "light" && (
        <svg
          viewBox="0 0 24 24"
          className="size-4"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          aria-hidden
        >
          <circle cx="12" cy="12" r="4" fill="currentColor" stroke="none" />
          <path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M19.1 4.9l-1.8 1.8M6.7 17.3l-1.8 1.8" />
        </svg>
      )}
    </button>
  );
}
