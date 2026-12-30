"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";

type Connection = { saveData?: boolean; effectiveType?: string };

/**
 * Scène 3D de l'accueil : une image d'abord, la vidéo ensuite.
 *
 * L'image s'affiche avec la page. La vidéo n'est demandée qu'une fois la page
 * chargée, si la scène est visible, et jamais en économie de données, en
 * réseau lent ou quand l'appareil demande moins d'animations.
 */
export function Scene3d({ className = "" }: { className?: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const element = video.current;
    if (!element) return;
    const network = (navigator as Navigator & { connection?: Connection }).connection;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (calm.matches || network?.saveData || /2g|3g/.test(network?.effectiveType ?? "")) return;

    let visible = false;
    let ready = document.readyState === "complete";
    const update = () => {
      if (!ready) return;
      if (visible && !document.hidden) {
        if (!element.getAttribute("src")) element.src = "/3d/plateforme.mp4";
        // Lecture refusée (économie de batterie sur iPhone) : l'image reste.
        element.play().catch(() => {});
      } else {
        element.pause();
      }
    };
    const onLoad = () => {
      ready = true;
      update();
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      update();
    });
    observer.observe(element);
    window.addEventListener("load", onLoad);
    document.addEventListener("visibilitychange", update);
    return () => {
      observer.disconnect();
      window.removeEventListener("load", onLoad);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);

  return (
    <div className={`relative aspect-[8/7] ${className}`} aria-hidden>
      <Image
        src="/3d/plateforme.webp"
        alt=""
        fill
        priority
        unoptimized
        sizes="(min-width: 1024px) 50vw, 100vw"
        className={`object-contain ${playing ? "opacity-0" : ""}`}
      />
      {/* « lighten » : le fond de la vidéo, à peine plus sombre, s'efface. */}
      <video
        ref={video}
        muted
        loop
        playsInline
        preload="none"
        tabIndex={-1}
        onPlaying={() => setPlaying(true)}
        className={`absolute inset-0 size-full object-contain mix-blend-lighten ${
          playing ? "opacity-100" : "opacity-0"
        }`}
      />
    </div>
  );
}
