"use client";

import { useState } from "react";
import { useLocale } from "@/lib/i18n/client";
import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import { articleCount, localeTag } from "@/lib/shop-format";
import type { SalesPoint } from "@/lib/vendor-sales";
import { money } from "./format";

type Range = "7" | "30" | "12";

/** Plafond « rond » de l'axe : 1, 2, 2,5 ou 5 × une puissance de dix. */
function niceCeiling(value: number): number {
  if (value <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 2.5, 5, 10].find((factor) => factor * power >= value) ?? 10;
  return step * power;
}

/**
 * Ventes par jour (ou par semaine) : une seule série, donc pas de légende.
 *
 * Barres en HTML plutôt qu'en SVG : elles s'étirent avec l'écran sans déformer
 * le texte. Chaque colonne entière est la cible du survol et du clavier.
 */
export function SalesChart({ series, currency }: { series: SalesPoint[]; currency: string }) {
  const text = useAdminText();
  const locale = useLocale();
  const [range, setRange] = useState<Range>("30");
  const [table, setTable] = useState(false);
  const [active, setActive] = useState<number | null>(null);

  const points: SalesPoint[] =
    range === "12"
      ? Array.from({ length: 12 }, (_, week) => {
          const days = series.slice(week * 7, week * 7 + 7);
          return {
            day: days[0]?.day ?? "",
            cents: days.reduce((sum, item) => sum + item.cents, 0),
            orders: days.reduce((sum, item) => sum + item.orders, 0),
          };
        })
      : series.slice(-Number(range));

  const total = points.reduce((sum, point) => sum + point.cents, 0);
  const top = niceCeiling(Math.max(...points.map((point) => point.cents)) / 100) * 100;

  const date = (day: string, long = false) =>
    new Date(`${day}T00:00:00Z`).toLocaleDateString(localeTag(locale), {
      timeZone: "UTC",
      day: "numeric",
      month: long ? "long" : "short",
      ...(long && range !== "12" ? { weekday: "long" as const } : {}),
    });
  const title = (day: string) =>
    range === "12"
      ? text("vendeur/semaine-du").replace("{date}", date(day, true))
      : date(day, true);
  const orders = (count: number) =>
    articleCount(count, {
      articleOne: text("fournisseur/nav-commandes").toLowerCase().replace(/s$/, ""),
      articleMany: text("fournisseur/nav-commandes").toLowerCase(),
    });

  // Une date sur l'axe toutes les `every` barres : jamais de chevauchement.
  const every = range === "30" ? 10 : range === "12" ? 3 : 1;
  const compact = new Intl.NumberFormat(localeTag(locale), {
    notation: "compact",
    maximumFractionDigits: 1,
  });
  const shown = active === null ? null : points[active];

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1">
          {(
            [
              ["7", text("vendeur/periode-7")],
              ["30", text("vendeur/periode-30")],
              ["12", text("vendeur/periode-12")],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={range === id}
              onClick={() => {
                setRange(id);
                setActive(null);
              }}
              className={`min-h-9 rounded-lg px-3 text-sm font-medium ${
                range === id ? "bg-surface-2 text-foreground" : "text-muted hover:text-foreground"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setTable((value) => !value)}
          className="min-h-9 text-sm text-muted underline underline-offset-4 hover:text-foreground"
        >
          {table ? text("vendeur/voir-graphique") : text("vendeur/voir-tableau")}
        </button>
      </div>

      {/* Hauteur fixe : le survol ne fait pas bouger la page. */}
      <p className="mt-4 h-12" aria-live="off">
        <span className="block text-2xl font-bold tabular-nums">
          {money(shown ? shown.cents : total, currency, locale)}
        </span>
        <span className="block text-sm text-muted">
          {shown
            ? `${title(shown.day)}, ${orders(shown.orders)}`
            : orders(points.reduce((sum, point) => sum + point.orders, 0))}
        </span>
      </p>

      {table ? (
        <div className="mt-5 max-h-64 overflow-y-auto">
          <table className="w-full text-left text-sm">
            <thead className="sticky top-0 bg-surface text-muted">
              <tr>
                <th className="py-2 font-medium">{text("vendeur/date")}</th>
                <th className="py-2 text-right font-medium">{text("fournisseur/nav-commandes")}</th>
                <th className="py-2 text-right font-medium">{text("vendeur/montant")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line tabular-nums">
              {[...points].reverse().map((point) => (
                <tr key={point.day}>
                  <td className="py-2">{title(point.day)}</td>
                  <td className="py-2 text-right">{point.orders}</td>
                  <td className="py-2 text-right">{money(point.cents, currency, locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="mt-5 flex gap-3">
          <div
            aria-hidden
            className="flex h-44 w-10 flex-col justify-between text-right text-xs tabular-nums text-muted"
          >
            {[top, top / 2, 0].map((value) => (
              <span key={value} className="-my-2 leading-4">
                {total === 0 && value > 0 ? "" : compact.format(value / 100)}
              </span>
            ))}
          </div>
          <div className="min-w-0 flex-1">
            <div
              className="relative flex h-44 items-end border-b border-line"
              onPointerLeave={() => setActive(null)}
            >
              <span aria-hidden className="absolute inset-x-0 top-0 border-t border-line/60" />
              <span aria-hidden className="absolute inset-x-0 top-1/2 border-t border-line/60" />
              {points.map((point, index) => (
                <button
                  key={point.day}
                  type="button"
                  aria-label={`${title(point.day)} : ${money(point.cents, currency, locale)}, ${orders(point.orders)}`}
                  onPointerEnter={() => setActive(index)}
                  onFocus={() => setActive(index)}
                  onBlur={() => setActive(null)}
                  className="relative flex h-full min-w-0 flex-1 items-end justify-center px-px"
                >
                  <span
                    className="w-full max-w-6 rounded-t"
                    style={{
                      height: point.cents > 0 ? `max(3px, ${(point.cents / top) * 100}%)` : 0,
                      background: "var(--chart)",
                      opacity: active === null || active === index ? 1 : 0.45,
                    }}
                  />
                </button>
              ))}
              {total === 0 && (
                <p className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-muted">
                  {text("vendeur/aucune-vente")}
                </p>
              )}
            </div>
            <div aria-hidden className="mt-2 flex text-xs text-muted">
              {points.map((point, index) => (
                <span key={point.day} className="relative h-4 min-w-0 flex-1">
                  {(points.length - 1 - index) % every === 0 && (
                    <span
                      className={`absolute whitespace-nowrap ${
                        index === points.length - 1
                          ? "right-0"
                          : index === 0
                            ? "left-0"
                            : "left-1/2 -translate-x-1/2"
                      }`}
                    >
                      {date(point.day)}
                    </span>
                  )}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
