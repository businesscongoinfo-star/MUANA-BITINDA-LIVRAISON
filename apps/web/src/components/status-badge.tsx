"use client";

import { type ShipmentStatus } from "@/lib/api";
import { dictionary } from "@/lib/i18n";
import type { Locale } from "@mb/shared";
import { useLocale } from "@/lib/i18n/client";

const STYLES: Record<ShipmentStatus, string> = {
  PENDING: "bg-surface-2 text-muted ring-slate-200",
  CONFIRMED: "bg-blue-500/15 text-blue-300 ring-blue-200",
  PICKED_UP: "bg-indigo-50 text-indigo-700 ring-indigo-200",
  IN_TRANSIT: "bg-amber-500/15 text-amber-300 ring-amber-200",
  OUT_FOR_DELIVERY: "bg-violet-50 text-violet-700 ring-violet-200",
  DELIVERED: "bg-emerald-500/15 text-emerald-300 ring-emerald-200",
  RETURNED: "bg-orange-50 text-orange-700 ring-orange-200",
  CANCELLED: "bg-rose-500/15 text-rose-300 ring-rose-200",
};

const DOTS: Record<ShipmentStatus, string> = {
  PENDING: "bg-slate-400",
  CONFIRMED: "bg-blue-500",
  PICKED_UP: "bg-indigo-500",
  IN_TRANSIT: "bg-amber-500",
  OUT_FOR_DELIVERY: "bg-violet-500",
  DELIVERED: "bg-emerald-500",
  RETURNED: "bg-orange-500",
  CANCELLED: "bg-rose-500",
};

/**
 * Pastille de statut d'un colis.
 *
 * Le libellé vient du dictionnaire (`status.*`) dans la langue du visiteur :
 * la vitrine, le suivi public, l'espace client et l'administration disent donc
 * la même chose, chacun dans sa langue.
 *
 * Sans `locale` explicite, la langue vient du contexte posé par le layout
 * racine — jamais d'un français codé en dur.
 */
export function StatusBadge({
  status,
  locale,
}: {
  status: ShipmentStatus;
  locale?: Locale;
}) {
  // Le contexte est toujours fourni (layout racine) : le hook s'appelle donc
  // sans condition, et `locale` ne sert qu'aux rares appels hors contexte.
  const contextLocale = useLocale();
  const active = locale ?? contextLocale;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset ${STYLES[status]}`}
    >
      <span className={`size-1.5 rounded-full ${DOTS[status]}`} aria-hidden />
      {dictionary(active).status[status]}
    </span>
  );
}

const PAYMENT_STYLES = {
  UNPAID: "bg-rose-500/15 text-rose-300 ring-rose-200",
  PARTIALLY_PAID: "bg-amber-500/15 text-amber-300 ring-amber-200",
  PAID: "bg-emerald-500/15 text-emerald-300 ring-emerald-200",
  REFUNDED: "bg-surface-2 text-muted ring-slate-200",
} as const;

export function PaymentBadge({
  status,
  locale,
}: {
  status: keyof typeof PAYMENT_STYLES;
  locale?: Locale;
}) {
  const contextLocale = useLocale();
  const active = locale ?? contextLocale;
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${PAYMENT_STYLES[status]}`}
    >
      {dictionary(active).payment[status]}
    </span>
  );
}

export function PriorityBadge({
  priority,
  locale,
}: {
  priority: string;
  locale?: Locale;
}) {
  const contextLocale = useLocale();
  const labels = dictionary(locale ?? contextLocale).priority;
  const map: Record<string, { label: string; className: string }> = {
    STANDARD: { label: labels.STANDARD, className: "bg-surface-2 text-muted" },
    EXPRESS: { label: labels.EXPRESS, className: "bg-sky-100 text-sky-700" },
    SAME_DAY: { label: labels.SAME_DAY, className: "bg-fuchsia-100 text-fuchsia-700" },
  };
  const item = map[priority] ?? map.STANDARD;
  return (
    <span
      className={`inline-flex items-center rounded px-1.5 py-0.5 text-[11px] font-semibold ${item.className}`}
    >
      {item.label}
    </span>
  );
}
