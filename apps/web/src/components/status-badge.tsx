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

export function StatusBadge({ status }: { status: ShipmentStatus }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset ${STYLES[status]}`}
    >
      <span className="size-1.5 rounded-full bg-current" aria-hidden />
      {STATUS_LABELS[status]}
    </span>
  );
}
