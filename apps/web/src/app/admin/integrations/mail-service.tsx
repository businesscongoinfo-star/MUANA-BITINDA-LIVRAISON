"use client";

import { useActionState, useState } from "react";
import { button, card, cardTitle, fieldLabel, ghost, input } from "@/app/fournisseur/styles";
import { Notice } from "@/app/fournisseur/ui";
import type { ActionState } from "@/lib/action-state";
import type { IntegrationsStatus } from "@/lib/api";
import { brand } from "@/lib/brand";
import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import { saveMail, testMail } from "../emails/actions";
import { Feedback } from "./feedback";
import { keepForm } from "@/lib/keep-form";

const initial: ActionState = { error: null, ok: null };

const PROVIDERS = {
  brevo: { name: "Brevo", keys: "https://app.brevo.com/settings/keys/api" },
  resend: { name: "Resend", keys: "https://resend.com/api-keys" },
  smtp: { name: "SMTP", keys: "" },
};
type Provider = keyof typeof PROVIDERS;
/** Les seuls ports que l'API accepte. */
const SMTP_PORTS = [465, 587, 2525, 25];

/** Fournisseur, expéditeur, adresses, puis un envoi réel pour vérifier. */
export function MailService({ status }: { status: IntegrationsStatus["email"] }) {
  const text = useAdminText();
  const { saved } = status;
  const [provider, setProvider] = useState<Provider>(saved.provider ?? "brevo");
  const [state, save, saving] = useActionState(saveMail, initial);
  const [tested, test, testing] = useActionState(testMail, initial);
  const keySaved = saved.apiKeySet && provider === saved.provider;

  return (
    <section className="space-y-4">
      {!status.configured && <Notice>{text("emails/etat-aucun")}</Notice>}
      {status.configured && status.sandbox && <Notice>{text("emails/etat-test")}</Notice>}
      {status.configured && !status.sandbox && (
        <Notice tone="ok">
          {text("emails/etat-pret")} {PROVIDERS[status.provider ?? "smtp"].name}, {status.from}
        </Notice>
      )}

      <div className={`${card} p-5`}>
        <h2 className={cardTitle}>{text("emails/service")}</h2>
        <p className="mt-1 max-w-2xl text-sm text-muted">
          {text(`emails/aide-${provider}`)}{" "}
          {PROVIDERS[provider].keys && <a
            href={PROVIDERS[provider].keys}
            target="_blank"
            rel="noreferrer"
            className="font-medium text-brand-dark underline"
          >
            {text("emails/creer-cle")}
          </a>}
        </p>
        <form action={save} onSubmit={keepForm(save)} className="mt-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <label>
              <span className={fieldLabel}>{text("integrations/fournisseur")}</span>
              <select
                name="provider"
                value={provider}
                onChange={(event) => setProvider(event.target.value as Provider)}
                className={input}
              >
                <option value="brevo">Brevo</option>
                <option value="resend">Resend</option>
                <option value="smtp">{text("emails/smtp")}</option>
              </select>
            </label>
            {provider === "smtp" && (
              <>
                <label>
                  <span className={fieldLabel}>{text("emails/smtp-serveur")}</span>
                  <input
                    name="host"
                    required
                    maxLength={200}
                    defaultValue={saved.host}
                    placeholder="smtp.exemple.com"
                    autoCapitalize="none"
                    className={input}
                  />
                </label>
                <label>
                  <span className={fieldLabel}>{text("emails/smtp-port")}</span>
                  <select name="port" defaultValue={String(saved.port ?? 587)} className={input}>
                    {SMTP_PORTS.map((port) => (
                      <option key={port}>{port}</option>
                    ))}
                  </select>
                </label>
                <label>
                  <span className={fieldLabel}>{text("emails/smtp-utilisateur")}</span>
                  <input
                    name="user"
                    maxLength={200}
                    autoComplete="off"
                    defaultValue={saved.user}
                    className={input}
                  />
                  <span className="mt-1 block text-sm text-muted">
                    {text("emails/smtp-utilisateur-aide")}
                  </span>
                </label>
              </>
            )}
            <label key={`${provider}-${state.ok ?? ""}`}>
              <span className={fieldLabel}>
                {text(provider === "smtp" ? "emails/smtp-mot-de-passe" : "integrations/cle-api")}
              </span>
              <input
                name="apiKey"
                type="password"
                autoComplete="new-password"
                required={!keySaved}
                placeholder={keySaved ? text("integrations/deja-enregistree") : ""}
                className={input}
              />
            </label>
            <label>
              <span className={fieldLabel}>{text("emails/expediteur")}</span>
              <input
                name="fromEmail"
                type="email"
                required
                defaultValue={saved.fromEmail}
                className={input}
              />
              <span className="mt-1 block text-sm text-muted">{text("emails/expediteur-aide")}</span>
            </label>
            <label>
              <span className={fieldLabel}>{text("emails/nom")}</span>
              <input
                name="fromName"
                defaultValue={saved.fromName || brand().name}
                maxLength={80}
                className={input}
              />
            </label>
            <label>
              <span className={fieldLabel}>{text("emails/reponse")}</span>
              <input name="replyTo" type="email" defaultValue={saved.replyTo} className={input} />
              <span className="mt-1 block text-sm text-muted">{text("emails/reponse-aide")}</span>
            </label>
            <label>
              <span className={fieldLabel}>{text("emails/equipe")}</span>
              <input name="teamEmail" type="email" defaultValue={saved.teamEmail} className={input} />
              <span className="mt-1 block text-sm text-muted">{text("emails/equipe-aide")}</span>
            </label>
          </div>
          <div className="mt-5 flex flex-wrap gap-3">
            <button type="submit" disabled={saving} className={button}>
              {saving ? "…" : text("emails/enregistrer")}
            </button>
            {saved.apiKeySet && (
              <button
                type="submit"
                name="intent"
                value="disconnect"
                formNoValidate
                disabled={saving}
                className={ghost}
              >
                {text("emails/deconnecter")}
              </button>
            )}
          </div>
          <Feedback state={state} />
        </form>

        <form action={test} onSubmit={keepForm(test)} className="mt-6 border-t border-line pt-5">
          <h3 className="text-[15px] font-semibold normal-case">{text("emails/test")}</h3>
          <div className="mt-2 flex flex-wrap items-end gap-3">
            <label className="min-w-52 flex-1">
              <span className={fieldLabel}>{text("emails/test-adresse")}</span>
              <input name="to" type="email" required className={input} />
            </label>
            <button type="submit" disabled={testing || !status.configured} className={ghost}>
              {testing ? "…" : text("emails/test-envoyer")}
            </button>
          </div>
          <Feedback state={tested} />
        </form>
      </div>
    </section>
  );
}
