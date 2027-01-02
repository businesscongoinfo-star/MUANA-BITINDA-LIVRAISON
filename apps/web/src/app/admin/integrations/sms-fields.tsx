"use client";

import { useActionState, useState } from "react";
import { fieldLabel, ghost, input } from "@/app/fournisseur/styles";
import type { IntegrationsStatus } from "@/lib/api";
import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import type { ActionState } from "@/lib/action-state";
import { testSms } from "./actions";
import { Feedback } from "./feedback";
import { brand } from "@/lib/brand";
import { keepForm } from "@/lib/keep-form";

const PROVIDERS = [
  { id: "africastalking", name: "Africa’s Talking" },
  { id: "brevo", name: "Brevo" },
  { id: "twilio", name: "Twilio" },
];

/** Champs du fournisseur choisi : chacun ne demande que ce dont il a besoin. */
export function SmsFields({ sms }: { sms: IntegrationsStatus["sms"] }) {
  const text = useAdminText();
  const saved = PROVIDERS.some((item) => item.id === sms.provider) ? sms.provider! : "twilio";
  const [provider, setProvider] = useState(sms.provider ? saved : "africastalking");
  // Changer de fournisseur efface les anciennes clés : ne pas les dire « enregistrées ».
  const same = provider === sms.provider;

  return (
    <div className="mt-3 grid gap-3 sm:grid-cols-2">
      <label className="block">
        <span className={fieldLabel}>{text("integrations/fournisseur")}</span>
        <select
          name="smsProvider"
          value={provider}
          onChange={(event) => setProvider(event.target.value)}
          className={input}
        >
          {PROVIDERS.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </label>
      {provider !== "brevo" && (
        <label key={`sid-${provider}`} className="block">
          <span className={fieldLabel}>
            {text(provider === "twilio" ? "integrations/identifiant" : "integrations/at-utilisateur")}
          </span>
          <input
            name="smsSid"
            autoComplete="off"
            placeholder={same && sms.accountSidSet ? text("integrations/deja-enregistre") : ""}
            className={input}
          />
        </label>
      )}
      <label key={`token-${provider}`} className="block">
        <span className={fieldLabel}>
          {text(provider === "twilio" ? "integrations/cle-secrete" : "integrations/cle-api")}
        </span>
        <input
          name="smsToken"
          type="password"
          autoComplete="new-password"
          placeholder={same && sms.authTokenSet ? text("integrations/deja-enregistree") : ""}
          className={input}
        />
      </label>
      <label key={`from-${provider}`} className="block">
        <span className={fieldLabel}>
          {text(provider === "twilio" ? "integrations/expediteur" : "integrations/nom-expediteur")}
        </span>
        <input
          name="smsFrom"
          defaultValue={same ? (sms.from ?? "") : ""}
          maxLength={provider === "twilio" ? 20 : 11}
          placeholder={
            provider === "twilio"
              ? "+15551234567"
              : provider === "africastalking"
                ? text("integrations/facultatif")
                : brand().short
          }
          className={input}
        />
      </label>
    </div>
  );
}

const initial: ActionState = { error: null, ok: null };

/** Envoi réel vers un numéro : seule preuve que le fournisseur accepte. */
export function SmsTest() {
  const text = useAdminText();
  const [state, action, busy] = useActionState(testSms, initial);
  return (
    <form action={action} onSubmit={keepForm(action)} className="mt-5 border-t border-line pt-5">
      <h3 className="text-[15px] font-semibold normal-case">{text("integrations/test-titre")}</h3>
      <p className="mt-0.5 text-sm text-muted">{text("integrations/test-aide")}</p>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <label className="min-w-52 flex-1">
          <span className={fieldLabel}>{text("integrations/test-numero")}</span>
          <input
            name="to"
            type="tel"
            required
            minLength={6}
            maxLength={24}
            placeholder="06 123 45 67"
            className={input}
          />
        </label>
        <button type="submit" disabled={busy} className={ghost}>
          {busy ? "…" : text("integrations/test-envoyer")}
        </button>
      </div>
      <Feedback state={state} />
    </form>
  );
}
