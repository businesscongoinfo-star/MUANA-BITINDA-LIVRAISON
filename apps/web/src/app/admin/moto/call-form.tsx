"use client";

import { button, fieldLabel, ghost, input } from "@/app/fournisseur/styles";
import { IconPhone } from "@/components/icons";
import { Message } from "@/components/moto/bits";
import { telHref } from "@/lib/contact";
import { useMoto, useSend } from "@/lib/moto/client";
import type { MotoKey } from "@/lib/moto/text";
import { useRef } from "react";

/** Appel de confirmation : son résultat décide de la suite de la commande. */
export function CallForm({ rideId, phone }: { rideId: string; phone: string }) {
  const { t } = useMoto();
  const { busy, feedback, send } = useSend();
  const note = useRef<HTMLInputElement>(null);
  const log = async (outcome: string) => {
    const answer = await send(`team/rides/${rideId}/call`, { body: { outcome, note: note.current?.value.trim() || null }, done: t("call-saved") });
    if (answer && note.current) note.current.value = "";
  };
  return (
    <div className="mt-3 space-y-3">
      <a href={telHref(phone)} className={`${ghost} tabular-nums`}>
        <IconPhone className="size-5" />
        {phone}
      </a>
      <label className="block">
        <span className={fieldLabel}>{t("call-note")}</span>
        <input ref={note} maxLength={400} className={input} />
      </label>
      <div className="flex flex-wrap gap-2">
        {(["CONFIRMED", "NO_ANSWER", "POSTPONED", "REFUSED"] as const).map((outcome) => (
          <button key={outcome} type="button" disabled={busy} onClick={() => void log(outcome)} className={outcome === "CONFIRMED" ? button : outcome === "REFUSED" ? `${ghost} text-danger` : ghost}>
            {t(`call-${outcome}` as MotoKey)}
          </button>
        ))}
      </div>
      {feedback && <Message tone={feedback.tone}>{feedback.text}</Message>}
    </div>
  );
}
