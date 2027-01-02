"use client";

import { useEffect, useRef } from "react";

export type SceneName = "port" | "boutique" | "colis" | "moto";

/** Tailles des rendus Blender : elles réservent la place avant le chargement. */
const SIZES: Record<SceneName, [number, number]> = {
  port: [960, 720],
  boutique: [720, 576],
  colis: [720, 600],
  moto: [720, 600],
};

/**
 * Scène 3D rendue dans Blender, en boucle muette.
 *
 * L'image fixe s'affiche d'abord ; l'animation ne se charge que si l'appareil
 * accepte le mouvement et n'économise pas ses données, et ne tourne que
 * lorsqu'elle est à l'écran. Purement décorative : rien n'y est à lire.
 */
export function SceneVideo({ name, className = "" }: { name: SceneName; className?: string }) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    const still =
      matchMedia("(prefers-reduced-motion: reduce)").matches ||
      (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
    if (still) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return video.pause();
      if (!video.src) video.src = `/3d/${name}.mp4`;
      // Un navigateur qui refuse la lecture automatique garde l'image fixe.
      void video.play().catch(() => undefined);
    });
    observer.observe(video);
    return () => observer.disconnect();
  }, [name]);

  const [width, height] = SIZES[name];
  return (
    <video
      ref={ref}
      aria-hidden
      tabIndex={-1}
      muted
      loop
      playsInline
      preload="none"
      poster={`/3d/${name}.webp`}
      width={width}
      height={height}
      className={`scene-fade pointer-events-none ${className}`}
    />
  );
}
