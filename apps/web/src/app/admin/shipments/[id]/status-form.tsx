"use client";

import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  ALLOWED_TRANSITIONS,
  ApiError,
  STATUS_LABELS,
  updateStatus,
  type ShipmentStatus,
} from "@/lib/api";
import { currentIdToken } from "@/lib/auth-token";

export function StatusForm({
  id,
  current,
  defaultLocation,
}: {
  id: string;
  current: ShipmentStatus;
  defaultLocation: string;
}) {
  const text = useAdminText();
  const router = useRouter();
  const options = ALLOWED_TRANSITIONS[current] ?? [];
  const [target, setTarget] = useState<ShipmentStatus | "">(options[0] ?? "");
  const [location, setLocation] = useState(defaultLocation);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [submitting, setSubmitting] = useState(false);

  if (options.length === 0) {
    return (
      <div className="rounded-xl border border-line bg-surface p-5 text-sm text-muted">
        {text("shipments/[id]/statut-final-plus-aucune-transition-possible")} possible.
      </div>
    );
  }

  async function apply() {
    if (!target) return;
    setError(null);
    setSubmitting(true);
    try {
      const token = await currentIdToken();
      if (!token) {
        setError(text("shipments-[id]/session-expiree-reconnectez-vous-pour-continue"));
        return;
      }
      await updateStatus(
        id,
        {
          status: target,
          location: location.trim() || undefined,
          note: note.trim() || undefined,
        },
        { token },
      );
      setNote("");
      startTransition(() => router.refresh());
    } catch (cause) {
      setError(
        cause instanceof ApiError ? cause.message : text("shipments-[id]/echec-de-la-mise-a-jour"),
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="rounded-xl border border-line bg-surface p-5">
      <h2 className="text-sm font-semibold">{text("shipments/[id]/faire-avancer-le-statut")}</h2>
      <div className="mt-3 flex flex-wrap gap-2">
        {options.map((option) => (
          <button
            key={option}
            type="button"
            onClick={() => setTarget(option)}
            className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
              target === option
                ? "bg-brand text-white"
                : "border border-line bg-surface text-muted hover:border-brand hover:text-brand-dark"
            }`}
          >
            → {STATUS_LABELS[option]}
          </button>
        ))}
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-medium text-muted">
          Lieu
          <input
            value={location}
            onChange={(event) => setLocation(event.target.value)}
            className="mt-1 h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm text-foreground outline-none focus:border-brand focus:ring-2 focus:ring-brand/25"
          />
        </label>
        <label className="text-xs font-medium text-muted">
          Note (facultatif)
          <input
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Ex. Remis en main propre"
            className="mt-1 h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm text-foreground outline-none focus:border-brand focus:ring-2 focus:ring-brand/25"
          />
        </label>
      </div>

      {error && (
        <p className="mt-3 rounded-lg bg-rose-500/15 p-2 text-xs text-rose-300">
          {error}
        </p>
      )}

      <button
        type="button"
        onClick={apply}
        disabled={submitting || pending || !target}
        className="mt-4 rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-dark disabled:opacity-50"
      >
        {submitting || pending ? text("shipments-[id]/mise-a-jour") : "Appliquer le nouveau statut"}
      </button>
    </div>
  );
}
