import Image from "next/image";
import type { ReactNode } from "react";
import { SceneVideo, type SceneName } from "@/components/dashboard/scene-video";
import { PHOTOS, type PhotoName } from "@/components/photo";

/**
 * Ouverture d'une page publique : la plaque verte de la marque, le titre, et
 * à droite une vraie photo du métier ou la scène 3D du suivi.
 */
export function PageBanner({
  title,
  intro,
  photo,
  scene,
  children,
}: {
  title: string;
  intro?: ReactNode;
  photo?: PhotoName;
  scene?: SceneName;
  /** Ce qu'on vient faire sur la page : un champ, un bouton. */
  children?: ReactNode;
}) {
  return (
    <section className="relative isolate overflow-hidden bg-[#0a2a1f] text-white">
      {photo && (
        <div className="absolute inset-y-0 right-0 -z-10 w-full sm:w-3/5">
          <Image
            src={PHOTOS[photo].src}
            alt=""
            fill
            priority
            sizes="(min-width: 640px) 60vw, 100vw"
            className="object-cover object-[50%_28%]"
          />
          <div className="absolute inset-0 bg-[#0a2a1f]/80 sm:bg-transparent sm:bg-gradient-to-r sm:from-[#0a2a1f] sm:via-[#0a2a1f]/55 sm:to-[#0a2a1f]/5" />
        </div>
      )}
      <div
        className={`mx-auto grid w-full max-w-7xl items-center gap-x-10 px-4 sm:px-6 ${
          scene ? "pb-2 pt-9 md:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] md:py-6" : "py-11 sm:py-16"
        }`}
      >
        <div className={scene ? "" : "sm:max-w-[55%]"}>
          <h1 className="text-balance text-3xl normal-case sm:text-[2.6rem] sm:leading-[1.1]">{title}</h1>
          {intro && (
            <div className="mt-3 max-w-xl text-[15px] leading-relaxed text-white/85 sm:text-base">
              {intro}
            </div>
          )}
          {children && <div className="mt-6">{children}</div>}
        </div>
        {scene && (
          <SceneVideo name={scene} className="mx-auto h-52 w-full object-contain md:h-80" />
        )}
      </div>
    </section>
  );
}
