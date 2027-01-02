"use client";

import { startTransition, useActionState, useState } from "react";
import { button, card, cardTitle, fieldLabel, ghost, input } from "@/app/fournisseur/styles";
import { Notice } from "@/app/fournisseur/ui";
import type { ActionState } from "@/lib/action-state";
import type { GatewayStatus } from "@/lib/api";
import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import { checkGateway, saveGatewayKeys } from "./actions";
import { Feedback } from "./feedback";
import { keepForm } from "@/lib/keep-form";

const initial: ActionState = { error: null, ok: null };

/** Clés MonéRails, interrupteur des encaissements et adresse de confirmation. */
export function GatewayForm({ status, webhook }: { status: GatewayStatus; webhook: string }) {
  const text = useAdminText();
  const [state, save, saving] = useActionState(saveGatewayKeys, initial);
  const [checked, check, checking] = useActionState(checkGateway, initial);
  const [copied, setCopied] = useState(false);
  const mine = status.source === "settings";

  return (
    <section className="space-y-4">
      {status.configured && !status.live && <Notice>{text("passerelles/mode-essai")}</Notice>}
      {status.configured && status.live && status.enabled && (
        <Notice tone="ok">{text("passerelles/mode-reel")}</Notice>
      )}
      {status.source === "env" && <Notice tone="ok">{text("passerelles/cle-serveur")}</Notice>}
      {status.configured && !status.webhookSecretSet && (
        <Notice>{text("passerelles/sans-secret")}</Notice>
      )}

      <div className={`${card} p-5 sm:p-6`}>
        <h2 className={cardTitle}>{text("passerelles/monerails")}</h2>
        <p className="mt-1 max-w-2xl text-sm text-muted">
          {text("passerelles/monerails-aide")}{" "}
          <a
            href="https://monerails.com"
            target="_blank"
            rel="noreferrer"
            className="font-medium text-brand-dark underline"
          >
            {text("passerelles/monerails-ouvrir")}
          </a>
        </p>

        <form action={save} onSubmit={keepForm(save)} className="mt-5">
          <div key={state.ok ?? ""} className="grid gap-4 sm:grid-cols-2">
            <label>
              <span className={fieldLabel}>{text("passerelles/cle-paiement")}</span>
              <input
                name="apiKey"
                type="password"
                autoComplete="new-password"
                maxLength={300}
                required={!status.configured}
                placeholder={mine ? text("integrations/deja-enregistree") : ""}
                className={input}
              />
              <span className="mt-1 block text-sm text-muted">
                {text("passerelles/cle-paiement-aide")}
              </span>
            </label>
            <label>
              <span className={fieldLabel}>{text("passerelles/secret")}</span>
              <input
                name="webhookSecret"
                type="password"
                autoComplete="new-password"
                maxLength={300}
                placeholder={mine && status.webhookSecretSet ? text("integrations/deja-enregistre") : ""}
                className={input}
              />
              <span className="mt-1 block text-sm text-muted">{text("passerelles/secret-aide")}</span>
            </label>
          </div>

          <div className="mt-5">
            <label htmlFor="webhook" className={fieldLabel}>{text("passerelles/adresse")}</label>
            <div className="mt-1.5 flex flex-wrap gap-2">
              <input
                id="webhook"
                readOnly
                value={webhook}
                onFocus={(event) => event.target.select()}
                className={`${input} mt-0 min-w-0 flex-1 basis-64 text-sm`}
              />
              <button
                type="button"
                className={ghost}
                onClick={() =>
                  void navigator.clipboard.writeText(webhook).then(
                    () => setCopied(true),
                    () => undefined,
                  )
                }
              >
                <span aria-live="polite">
                  {text(copied ? "passerelles/copie" : "passerelles/copier")}
                </span>
              </button>
            </div>
          </div>

          <label className="mt-5 flex items-start gap-3">
            <input
              type="checkbox"
              name="enabled"
              defaultChecked={status.enabled}
              className="mt-0.5 size-5 accent-[var(--brand)]"
            />
            <span>
              <span className="block text-[15px] font-medium">{text("passerelles/accepter")}</span>
              <span className="block text-sm text-muted">{text("passerelles/accepter-aide")}</span>
            </span>
          </label>

          <div className="mt-6 flex flex-wrap gap-3">
            <button type="submit" disabled={saving} className={button}>
              {saving ? "…" : text("passerelles/enregistrer")}
            </button>
            {status.configured && (
              <button
                type="button"
                onClick={() => startTransition(check)}
                disabled={checking}
                className={ghost}
              >
                {checking ? "…" : text("passerelles/verifier")}
              </button>
            )}
            {mine && (
              <button
                type="submit"
                name="intent"
                value="disconnect"
                formNoValidate
                disabled={saving}
                className={ghost}
              >
                {text("passerelles/effacer")}
              </button>
            )}
          </div>
          <Feedback state={state} />
          <Feedback state={checked} />
        </form>
      </div>
    </section>
  );
}
