"use client";

import { useEffect, useRef, useState } from "react";
import { callMoto, useMoto } from "@/lib/moto/client";

/**
 * Partage de la position pendant les courses.
 *
 * Un envoi toutes les douze secondes au plus, toujours avec le dernier relevé ;
 * à l'arrêt, un rappel par minute, sans quoi le client croirait le signal perdu.
 * L'écran reste allumé : un téléphone verrouillé ne dit plus où il est.
 */
const EVERY_MS = 12_000;
const IDLE_MS = 60_000;
/** Au-delà, une position sans nouveau relevé ne vaut plus rien. */
const KEEP_MS = 10 * 60_000;

export function PositionSharing({ active }: { active: boolean }) {
  const { t, time } = useMoto();
  const [state, setState] = useState<"waiting" | "sharing" | "denied" | "weak">("waiting");
  const [sentAt, setSentAt] = useState<string | null>(null);
  // Survit au passage d'une étape à l'autre : pas d'envoi en rafale.
  const last = useRef(0);

  useEffect(() => {
    if (!active) return;
    let lock: WakeLockSentinel | null = null;
    const keepAwake = async () => {
      if (document.visibilityState !== "visible") return;
      lock = await navigator.wakeLock?.request("screen").catch(() => null) ?? null;
    };
    void keepAwake();
    document.addEventListener("visibilitychange", keepAwake);

    let fix: GeolocationCoordinates | null = null;
    let fixedAt = 0;
    let fresh = false;
    const report = async () => {
      const wait = fresh ? EVERY_MS : IDLE_MS;
      if (!fix || Date.now() - last.current < wait) return;
      last.current = Date.now();
      fresh = false;
      try {
        await callMoto("rider/position", { lat: fix.latitude, lng: fix.longitude, accuracy: fix.accuracy });
        setState("sharing");
        setSentAt(new Date().toISOString());
      } catch {
        setState("weak");
      }
    };
    const watch = navigator.geolocation?.watchPosition(
      ({ coords }) => {
        fix = coords;
        fixedAt = Date.now();
        fresh = true;
        void report();
      },
      (error) => {
        // À l'arrêt, le téléphone peut ne rien relever : ce n'est pas une panne.
        if (fix && error.code === error.TIMEOUT && Date.now() - fixedAt < KEEP_MS) return;
        fix = null;
        setState(error.code === error.PERMISSION_DENIED ? "denied" : "weak");
      },
      { enableHighAccuracy: true, maximumAge: 8_000, timeout: 30_000 },
    );
    const timer = setInterval(() => void report(), 3_000);
    return () => {
      clearInterval(timer);
      if (watch !== undefined) navigator.geolocation.clearWatch(watch);
      document.removeEventListener("visibilitychange", keepAwake);
      void lock?.release().catch(() => undefined);
    };
  }, [active]);

  if (!active) return null;
  const tone = {
    waiting: "bg-surface-2 text-muted",
    sharing: "bg-emerald-500/12 text-ok",
    weak: "bg-amber-500/12 text-warn",
    denied: "bg-rose-500/12 text-danger",
  }[state];
  return (
    <p role="status" className={`flex items-center gap-3 rounded-xl px-4 py-3 text-[15px] ${tone}`}>
      <span aria-hidden className={`size-2.5 shrink-0 rounded-full bg-current ${state === "sharing" ? "animate-pulse" : ""}`} />
      {t(`position-${state}`)}
      {state === "sharing" && sentAt && <span className="ml-auto shrink-0 text-sm tabular-nums">{time(sentAt)}</span>}
    </p>
  );
}
