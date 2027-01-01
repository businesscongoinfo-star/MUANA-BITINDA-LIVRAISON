"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * Installe le service worker.
 *
 * Le service worker est ce qui permet de rouvrir le site sans réseau. Il est
 * enregistré après le premier rendu (`load`) pour ne pas retarder l'affichage,
 * et seulement en production : en développement, il servirait des fichiers
 * périmés au milieu d'une modification.
 *
 * Un échec d'enregistrement (navigateur ancien, contexte non sécurisé) est
 * silencieux : le site reste utilisable, simplement sans mode hors ligne.
 */
export function ServiceWorkerRegistrar() {
  const router = useRouter();

  // Alerte touchée alors que la page est déjà ouverte : ses données se relisent.
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const onMessage = (event: MessageEvent) => {
      if (event.data === "refresh") router.refresh();
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, [router]);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;

    const register = () => {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => undefined);
    };

    if (document.readyState === "complete") register();
    else window.addEventListener("load", register, { once: true });

    return () => window.removeEventListener("load", register);
  }, []);

  return null;
}
