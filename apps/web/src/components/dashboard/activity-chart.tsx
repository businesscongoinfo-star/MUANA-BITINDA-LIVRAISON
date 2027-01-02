"use client";

import { useState } from "react";
import { useLocale } from "@/lib/i18n/client";
import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import { localeTag } from "@/lib/shop-format";

type Day = { date: string; created: number; delivered: number };

/** Graduations entières : on ne compte pas un demi-colis. */
function ceiling(value: number): number {
  if (value <= 4) return 4;
  const power = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 4, 5, 10].find((factor) => factor * power >= value) ?? 10;
  return step * power;
}

/**
 * Colis enregistrés et livrés, jour par jour.
 *
 * Les traits sont en SVG étiré, les textes en HTML : rien ne se déforme. Le
 * survol, le doigt et les flèches du clavier lisent le même point.
 */
export function ActivityChart({
  days,
  labels,
}: {
  days: Day[];
  /** Noms des deux courbes ; par défaut, ceux des colis. */
  labels?: [created: string, delivered: string];
}) {
  const text = useAdminText();
  const series = [
    { key: "created", label: labels?.[0] ?? text("tableau/enregistres"), color: "var(--chart)" },
    { key: "delivered", label: labels?.[1] ?? text("tableau/livres"), color: "var(--chart-2)" },
  ] as const;
  const tag = localeTag(useLocale());
  const [active, setActive] = useState<number | null>(null);
  const [table, setTable] = useState(false);

  const last = days.length - 1;
  const top = ceiling(Math.max(...days.flatMap((day) => [day.created, day.delivered])));
  const x = (index: number) => (index / last) * 100;
  const y = (count: number) => 100 - (count / top) * 100;
  const total = (key: "created" | "delivered") => days.reduce((sum, day) => sum + day[key], 0);
  const date = (iso: string, long = false) =>
    new Date(`${iso}T00:00:00Z`).toLocaleDateString(tag, {
      timeZone: "UTC",
      day: "numeric",
      month: long ? "long" : "short",
      ...(long ? { weekday: "long" as const } : {}),
    });
  const shown = active === null ? null : days[active];
  const describe = (day: Day) =>
    `${date(day.date, true)} : ${series.map((item) => `${item.label} ${day[item.key]}`).join(", ")}`;

  const follow = (event: React.PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const ratio = (event.clientX - box.left) / box.width;
    setActive(Math.min(last, Math.max(0, Math.round(ratio * last))));
  };

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <ul className="flex flex-wrap gap-x-6 gap-y-1">
            {series.map((item) => (
              <li key={item.key} className="flex items-center gap-2 text-sm text-muted">
                <span aria-hidden className="h-0.5 w-4 rounded" style={{ background: item.color }} />
                {item.label}
                <span className="text-lg font-bold tabular-nums text-foreground">
                  {shown ? shown[item.key] : total(item.key)}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-0.5 h-5 text-sm text-muted">
            {shown ? date(shown.date, true) : null}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setTable(!table)}
          className="min-h-9 text-sm text-muted underline underline-offset-4 hover:text-foreground"
        >
          {table ? text("vendeur/voir-graphique") : text("vendeur/voir-tableau")}
        </button>
      </div>

      {table ? (
        <div className="mt-4 max-h-60 overflow-y-auto" tabIndex={0} role="region" aria-label={text("tableau/activite")}>
          <table className="w-full text-left text-sm">
            <thead className="sticky top-0 bg-surface text-muted">
              <tr>
                <th className="py-2 font-medium">{text("vendeur/date")}</th>
                {series.map((item) => (
                  <th key={item.key} className="py-2 text-right font-medium">{item.label}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line tabular-nums">
              {[...days].reverse().map((day) => (
                <tr key={day.date}>
                  <td className="py-2">{date(day.date, true)}</td>
                  <td className="py-2 text-right">{day.created}</td>
                  <td className="py-2 text-right">{day.delivered}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="mt-5 flex gap-3">
          <div
            aria-hidden
            className="flex h-52 w-6 flex-col justify-between text-right text-xs tabular-nums text-muted"
          >
            {[top, top / 2, 0].map((value) => (
              <span key={value} className="-my-2 leading-4">{value}</span>
            ))}
          </div>
          <div className="min-w-0 flex-1">
            <div
              role="slider"
              tabIndex={0}
              aria-label={text("tableau/explorer")}
              aria-valuemin={0}
              aria-valuemax={last}
              aria-valuenow={active ?? last}
              aria-valuetext={describe(days[active ?? last])}
              onPointerMove={follow}
              onPointerDown={follow}
              onPointerLeave={() => setActive(null)}
              onBlur={() => setActive(null)}
              onKeyDown={(event) => {
                const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
                if (!step) return;
                event.preventDefault();
                setActive(Math.min(last, Math.max(0, (active ?? last) + step)));
              }}
              className="relative h-52 touch-pan-y border-b border-line"
            >
              <span aria-hidden className="absolute inset-x-0 top-0 border-t border-line/60" />
              <span aria-hidden className="absolute inset-x-0 top-1/2 border-t border-line/60" />
              <svg
                aria-hidden
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                className="chart-reveal absolute inset-0 size-full overflow-visible"
              >
                {series.map((item) => (
                  <polyline
                    key={item.key}
                    points={days.map((day, index) => `${x(index)},${y(day[item.key])}`).join(" ")}
                    fill="none"
                    stroke={item.color}
                    strokeWidth={2}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                  />
                ))}
              </svg>
              {active !== null && shown && (
                <>
                  <span
                    aria-hidden
                    className="absolute inset-y-0 w-px bg-muted"
                    style={{ left: `${x(active)}%` }}
                  />
                  {series.map((item) => (
                    <span
                      key={item.key}
                      aria-hidden
                      className="absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface"
                      style={{
                        left: `${x(active)}%`,
                        top: `${y(shown[item.key])}%`,
                        background: item.color,
                      }}
                    />
                  ))}
                </>
              )}
              {total("created") + total("delivered") === 0 && (
                <p className="pointer-events-none absolute inset-0 flex items-center justify-center px-4 text-center text-sm text-muted">
                  <span className="bg-surface px-3 py-1">{text("tableau/activite-vide")}</span>
                </p>
              )}
            </div>
            <div aria-hidden className="mt-2 flex justify-between text-xs text-muted">
              {[0, Math.round(last / 3), Math.round((2 * last) / 3), last].map((index) => (
                <span key={index}>{date(days[index].date)}</span>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
