import { STATUS_LABELS, type ShipmentStatus } from "@/lib/api";

const STYLES: Record<ShipmentStatus, string> = {
  PENDING: "bg-slate-100 text-slate-700 ring-slate-200",
  CONFIRMED: "bg-blue-50 text-blue-700 ring-blue-200",
  PICKED_UP: "bg-indigo-50 text-indigo-700 ring-indigo-200",
  IN_TRANSIT: "bg-amber-50 text-amber-700 ring-amber-200",
  OUT_FOR_DELIVERY: "bg-violet-50 text-violet-700 ring-violet-200",
  DELIVERED: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  RETURNED: "bg-orange-50 text-orange-700 ring-orange-200",
  CANCELLED: "bg-rose-50 text-rose-700 ring-rose-200",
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

export function StatusBadge({ status }: { status: ShipmentStatus }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset ${STYLES[status]}`}
    >
      <span className={`size-1.5 rounded-full ${DOTS[status]}`} aria-hidden />
      {STATUS_LABELS[status]}
    </span>
  );
}

const PAYMENT_STYLES = {
  UNPAID: "bg-rose-50 text-rose-700 ring-rose-200",
  PARTIALLY_PAID: "bg-amber-50 text-amber-700 ring-amber-200",
  PAID: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  REFUNDED: "bg-slate-100 text-slate-600 ring-slate-200",
} as const;

const PAYMENT_LABELS = {
  UNPAID: "Non payé",
  PARTIALLY_PAID: "Partiel",
  PAID: "Payé",
  REFUNDED: "Remboursé",
} as const;

export function PaymentBadge({
  status,
}: {
  status: keyof typeof PAYMENT_STYLES;
}) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${PAYMENT_STYLES[status]}`}
    >
      {PAYMENT_LABELS[status]}
    </span>
  );
}

export function PriorityBadge({ priority }: { priority: string }) {
  const map: Record<string, { label: string; className: string }> = {
    STANDARD: { label: "Standard", className: "bg-slate-100 text-slate-600" },
    EXPRESS: { label: "Express", className: "bg-sky-100 text-sky-700" },
    SAME_DAY: { label: "Jour même", className: "bg-fuchsia-100 text-fuchsia-700" },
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
