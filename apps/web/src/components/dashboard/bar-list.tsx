import Link from "next/link";
import type { ReactNode } from "react";

export type Bar = { key: string; label: ReactNode; count: number; href?: string };

/** Barres horizontales d'une seule teinte, la plus longue sert d'échelle. */
export function BarList({
  bars,
  format,
  className = "",
}: {
  bars: Bar[];
  format: (count: number) => string;
  className?: string;
}) {
  const top = Math.max(1, ...bars.map((bar) => bar.count));
  return (
    <ul className={`grid gap-y-1 ${className}`}>
      {bars.map((bar, index) => {
        const row = (
          <>
            <span className="flex items-baseline justify-between gap-3 text-[15px]">
              <span className="min-w-0 truncate">{bar.label}</span>
              <span className="shrink-0 font-semibold tabular-nums">{format(bar.count)}</span>
            </span>
            <span className="mt-1.5 block h-2 rounded-r bg-surface-2">
              <span
                className="bar-grow block h-full rounded-r bg-[var(--chart)]"
                style={{ width: `${(bar.count / top) * 100}%`, animationDelay: `${index * 40}ms` }}
              />
            </span>
          </>
        );
        return (
          <li key={bar.key}>
            {bar.href ? (
              <Link href={bar.href} className="-mx-2 block rounded-lg px-2 py-2 hover:bg-surface-2">
                {row}
              </Link>
            ) : (
              <div className="py-2">{row}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
