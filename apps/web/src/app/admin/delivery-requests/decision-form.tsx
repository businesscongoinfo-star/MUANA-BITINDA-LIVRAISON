"use client";

import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import { useActionState, useState } from "react";
import { EMPTY_ACTION_STATE } from "@/lib/action-state";
import {
  CURRENCY_OPTIONS,
  REQUEST_STATUS_LABELS,
  type DeliveryRequest,
} from "@/lib/api";
import { saveRequestDecision } from "./actions";
import { keepForm } from "@/lib/keep-form";

const inputClass =
  "mt-1 h-9 w-full rounded-lg border border-line bg-surface px-2.5 text-xs outline-none focus:border-brand focus:ring-2 focus:ring-brand/25";

const STATUSES = Object.keys(REQUEST_STATUS_LABELS) as (keyof typeof REQUEST_STATUS_LABELS)[];

/**
 * Décision de l'agence sur une demande.
 *
 * Le devis n'apparaît que pour les statuts qui en portent un (`QUOTED`,
 * `ACCEPTED`) : envoyer un prix sur une demande refusée n'aurait pas de sens
 * et brouillerait la réponse du client.
 */
export function DecisionForm({ request }: { request: DeliveryRequest }) {
  const text = useAdminText();
  const [state, action, pending] = useActionState(
    saveRequestDecision,
    EMPTY_ACTION_STATE,
  );
  const [status, setStatus] = useState<DeliveryRequest["status"]>(request.status);
  const withQuote = status === "QUOTED" || status === "ACCEPTED";

  return (
    <form action={action} onSubmit={keepForm(action)} className="mt-3 border-t border-line pt-3">
      <input type="hidden" name="id" value={request.id} />

      {state.error && (
        <p role="alert" className="mb-2 rounded-lg bg-rose-500/15 p-2 text-[13px] text-rose-300">
          {state.error}
        </p>
      )}
      {state.ok && (
        <p role="status" className="mb-2 rounded-lg bg-emerald-500/15 p-2 text-[13px] text-emerald-300">
          {state.ok}
        </p>
      )}

      <div className="grid gap-2 sm:grid-cols-2">
        <label className="text-[13px] font-medium text-muted">
          Statut
          <select
            name="status"
            value={status}
            onChange={(event) =>
              setStatus(event.target.value as DeliveryRequest["status"])
            }
            className={inputClass}
          >
            {STATUSES.map((item) => (
              <option key={item} value={item}>
                {REQUEST_STATUS_LABELS[item]}
              </option>
            ))}
          </select>
        </label>

        {withQuote && (
          <div className="grid grid-cols-[1fr_auto] gap-2">
            <label className="text-[13px] font-medium text-muted">
              Devis
              <input
                name="quotedPrice"
                type="number"
                min="0"
                step="0.01"
                defaultValue={request.quotedPrice ?? ""}
                placeholder="0"
                className={inputClass}
              />
            </label>
            <label className="text-[13px] font-medium text-muted">
              Devise
              <select
                name="quotedCurrency"
                defaultValue={request.quotedCurrency ?? "XAF"}
                className={inputClass}
              >
                {CURRENCY_OPTIONS.map((option) => (
                  <option key={option.code} value={option.code}>
                    {option.code}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}

        <label className="text-[13px] font-medium text-muted sm:col-span-2">
          {text("delivery-requests/reponse-au-client")}
          <input
            name="reply"
            defaultValue={request.reply ?? ""}
            placeholder={text("delivery-requests/enlevement-lundi-9-h-tarif-valable-7-jours")}
            className={inputClass}
          />
        </label>
      </div>

      <button
        type="submit"
        disabled={pending}
        className="mt-2 rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold transition-colors hover:bg-brand-dark disabled:opacity-50"
      >
        {pending ? "Enregistrement…" : text("delivery-requests/enregistrer-la-decision")}
      </button>
    </form>
  );
}
