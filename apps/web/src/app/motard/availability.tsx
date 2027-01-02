"use client";

import { Message } from "@/components/moto/bits";
import { useMoto, useSend } from "@/lib/moto/client";

/** Disponible ou en pause : l'équipe ne confie qu'à ceux qui roulent. */
export function Availability({ available }: { available: boolean }) {
  const { t } = useMoto();
  const { busy, feedback, send } = useSend();
  return (
    <div>
      <button
        type="button"
        role="switch"
        aria-checked={available}
        disabled={busy}
        onClick={() => void send("rider/available", { body: { available: !available } })}
        className="flex min-h-12 items-center gap-3 rounded-lg border border-white/30 px-4 text-[15px] font-semibold text-white hover:border-white disabled:opacity-60"
      >
        <span aria-hidden className={`relative h-6 w-11 rounded-full ${available ? "bg-brand" : "bg-white/25"}`}>
          <span className={`absolute top-0.5 size-5 rounded-full bg-white transition-[left] ${available ? "left-[22px]" : "left-0.5"}`} />
        </span>
        {t(available ? "available" : "paused")}
      </button>
      {feedback && <div className="mt-3"><Message tone={feedback.tone}>{feedback.text}</Message></div>}
    </div>
  );
}
