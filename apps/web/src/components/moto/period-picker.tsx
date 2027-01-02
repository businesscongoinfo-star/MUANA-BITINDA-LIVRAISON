import Link from "next/link";
import { ghost, input } from "@/app/fournisseur/styles";
import { PERIODS, type Range } from "@/lib/moto/range";
import type { MotoKey, MotoTools } from "@/lib/moto/text";

/** Période : quatre raccourcis et deux dates. De simples liens, partageables. */
export function PeriodPicker({
  base,
  range,
  keep = {},
  t,
}: {
  base: string;
  range: Range;
  /** Autres filtres de l'écran, conservés. */
  keep?: Record<string, string | undefined>;
  t: MotoTools["t"];
}) {
  const kept = Object.entries(keep).filter((entry): entry is [string, string] => Boolean(entry[1]));
  const href = (period: string) => `${base}?${new URLSearchParams([...kept, ["periode", period]])}`;
  return (
    <div className="flex flex-wrap items-end gap-x-5 gap-y-3 print:hidden">
      <nav aria-label={t("period")} className="flex flex-wrap gap-1">
        {PERIODS.map((period) => (
          <Link
            key={period}
            href={href(period)}
            aria-current={range.period === period ? "true" : undefined}
            className={`inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-medium ${
              range.period === period ? "bg-foreground text-background" : "text-muted hover:bg-surface-2 hover:text-foreground"
            }`}
          >
            {t(`period-${period}` as MotoKey)}
          </Link>
        ))}
      </nav>
      <form action={base} className="flex flex-wrap items-end gap-2">
        {kept.map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
        {(["du", "au"] as const).map((name) => (
          <label key={name} className="text-sm text-muted">
            {t(name)}
            <input
              type="date"
              name={name}
              required
              defaultValue={name === "du" ? range.from : range.to}
              key={`${range.from}${range.to}`}
              className={`${input} mt-0.5 block w-40 tabular-nums`}
            />
          </label>
        ))}
        <button type="submit" className={ghost}>{t("show")}</button>
      </form>
    </div>
  );
}
