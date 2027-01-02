"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { IconPrinter } from "@/components/icons";
import { useAdminText } from "@/lib/i18n/screens/use-admin-text";

/** iPhone et iPad affichent le PDF et savent l'imprimer ; ailleurs, on le télécharge. */
const isApple = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

/**
 * Bouton « Imprimer ».
 *
 * L'application installée et les navigateurs intégrés à WhatsApp ou Facebook
 * ignorent `window.print()` sans le dire : aucun événement `beforeprint`. Le
 * bouton s'en aperçoit et ouvre alors le PDF du même document.
 */
export function PrintButton({
  label,
  pdf,
  auto = false,
}: {
  label: string;
  /** Adresse du PDF équivalent ; il répond `inline` avec `voir=1`. */
  pdf: string;
  /** Lance l'impression dès l'arrivée sur la page. */
  auto?: boolean;
}) {
  const text = useAdminText();
  const [fallback, setFallback] = useState(false);
  const started = useRef(false);

  const print = useCallback(() => {
    let opened = false;
    const seen = () => {
      opened = true;
    };
    const release = () => {
      window.removeEventListener("beforeprint", seen);
      document.removeEventListener("visibilitychange", seen);
      window.removeEventListener("blur", seen);
    };
    setFallback(false);
    window.addEventListener("beforeprint", seen);
    // Quitter la page des yeux vaut ouverture : certains téléphones montrent
    // leur écran d'impression sans prévenir la page.
    document.addEventListener("visibilitychange", seen);
    window.addEventListener("blur", seen);
    try {
      window.print();
    } catch {
      // Fonction absente : le PDF prend le relais.
    }
    window.setTimeout(() => {
      release();
      if (opened) return;
      setFallback(true);
      window.location.assign(isApple() ? `${pdf}${pdf.includes("?") ? "&" : "?"}voir=1` : pdf);
    }, 1200);
  }, [pdf]);

  useEffect(() => {
    if (!auto || started.current) return;
    started.current = true;
    // Recharger la page ne doit pas relancer l'impression.
    const url = new URL(window.location.href);
    url.searchParams.delete("imprimer");
    window.history.replaceState(window.history.state, "", url);
    // Logo et police d'abord : sans eux, la feuille sort incomplète.
    const images = [...document.images].map((image) => image.decode().catch(() => undefined));
    const limit = new Promise((resolve) => window.setTimeout(resolve, 2500));
    void Promise.race([Promise.all([document.fonts.ready, ...images]), limit]).then(print);
  }, [auto, print]);

  return (
    <>
      <button
        type="button"
        onClick={print}
        className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-brand px-4 text-sm font-semibold text-[#06231a] hover:bg-brand-dark print:hidden"
      >
        <IconPrinter className="size-5" />
        {label}
      </button>
      <p role="status" className={fallback ? "basis-full text-sm print:hidden" : "sr-only"}>
        {fallback ? text("impression/repli") : ""}
      </p>
    </>
  );
}
