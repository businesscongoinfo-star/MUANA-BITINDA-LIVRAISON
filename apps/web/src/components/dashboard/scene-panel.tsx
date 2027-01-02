import type { ReactNode } from "react";
import { SceneVideo, type SceneName } from "./scene-video";

export type Figure = { label: string; value: string; hint?: string };

/** Boutons posés sur le panneau sombre, identiques dans les deux thèmes. */
export const panelButton =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-brand px-4 text-sm font-semibold hover:bg-brand-light";
export const panelGhost =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-white/30 px-4 text-sm font-medium text-white hover:border-white";

/**
 * Ouverture d'un tableau de bord : la scène 3D du métier, le titre, les
 * actions, puis les chiffres sur la même plaque.
 */
export function ScenePanel({
  scene,
  title,
  intro,
  actions,
  figures,
}: {
  scene: SceneName;
  title: string;
  intro?: ReactNode;
  actions?: ReactNode;
  figures: Figure[];
}) {
  return (
    <section className="overflow-hidden rounded-2xl bg-[#0a2a1f] text-white">
      <div className="grid items-center sm:grid-cols-[minmax(0,1fr)_minmax(0,0.85fr)]">
        <div className="relative z-10 p-5 pb-4 sm:p-8">
          <h1 className="text-2xl normal-case sm:text-3xl">{title}</h1>
          {intro && (
            <div className="mt-2 max-w-md text-[15px] leading-relaxed text-white/80">{intro}</div>
          )}
          {actions && <div className="mt-5 flex flex-wrap gap-3">{actions}</div>}
        </div>
        <SceneVideo
          name={scene}
          className="-mt-2 h-44 w-full object-contain sm:mt-0 sm:h-80"
        />
      </div>
      <dl className="grid grid-cols-2 gap-px border-t border-white/10 bg-white/10 lg:grid-cols-4">
        {figures.map((figure) => (
          <div key={figure.label} className="flex flex-col bg-[#0a2a1f] px-5 py-4 sm:px-8 sm:py-5">
            <dt className="text-sm text-white/75">{figure.label}</dt>
            <dd className="mt-1 text-2xl font-bold tabular-nums tracking-tight sm:text-[1.75rem]">
              {figure.value}
            </dd>
            {figure.hint && <dd className="mt-0.5 text-[13px] text-white/70">{figure.hint}</dd>}
          </div>
        ))}
      </dl>
    </section>
  );
}
