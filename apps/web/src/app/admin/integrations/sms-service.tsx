"use client";

import { useActionState } from "react";
import { button, card, cardTitle } from "@/app/fournisseur/styles";
import type { ActionState } from "@/lib/action-state";
import type { IntegrationsStatus } from "@/lib/api";
import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import { saveSms } from "./actions";
import { Feedback } from "./feedback";
import { SmsFields, SmsTest } from "./sms-fields";
import { keepForm } from "@/lib/keep-form";

const initial: ActionState = { error: null, ok: null };

/** Fournisseur de SMS, interrupteur et envoi d'essai. */
export function SmsService({ sms }: { sms: IntegrationsStatus["sms"] }) {
  const text = useAdminText();
  const [state, save, saving] = useActionState(saveSms, initial);
  return (
    <section className={`${card} p-5 sm:p-6`}>
      <h2 className={cardTitle}>{text("integrations/sms-titre")}</h2>
      <p className="mt-1 max-w-2xl text-sm text-muted">{text("integrations/sms-note")}</p>
      <form action={save} onSubmit={keepForm(save)} className="mt-4">
        <SmsFields key={state.ok ?? ""} sms={sms} />
        <label className="mt-5 flex items-center gap-3 text-[15px] font-medium">
          <input
            type="checkbox"
            name="smsEnabled"
            defaultChecked={sms.enabled}
            className="size-5 accent-[var(--brand)]"
          />
          {text("integrations/activer")}
        </label>
        <button type="submit" disabled={saving} className={`${button} mt-5`}>
          {saving ? "…" : text("passerelles/enregistrer")}
        </button>
        <Feedback state={state} />
      </form>
      <SmsTest />
    </section>
  );
}
