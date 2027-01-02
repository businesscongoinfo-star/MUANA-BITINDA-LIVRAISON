import type { ReactNode } from "react";

/** Titre d'un écran de la livraison locale. */
export function Heading({ title, intro, children }: { title: ReactNode; intro?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <h1 className="text-2xl normal-case">{title}</h1>
        {intro && <p className="mt-1 max-w-2xl text-[15px] leading-relaxed text-muted">{intro}</p>}
      </div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </div>
  );
}
