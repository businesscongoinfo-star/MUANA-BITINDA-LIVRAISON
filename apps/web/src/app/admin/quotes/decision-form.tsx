"use client";

import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import { useActionState, useState } from "react";
import { EMPTY_ACTION_STATE } from "@/lib/action-state";
import {
  CURRENCY_OPTIONS,
  type QuoteRecord,
  type QuoteStatus,
} from "@/lib/api";
import { saveQuoteDecision } from "./actions";
import { keepForm } from "@/lib/keep-form";

const inputClass =
  "mt-1 h-9 w-full rounded-lg border border-line bg-surface px-2.5 text-xs outline-none focus:border-brand focus:ring-2 focus:ring-brand/25";

const STATUS_KEYS: Record<string, string> = {
  NEW: "quotes/statut-nouvelle",
  IN_PROGRESS: "quotes/statut-en-cours",
  QUOTED: "quotes/statut-devis-envoye",
  WON: "quotes/statut-gagnee",
  LOST: "quotes/statut-perdue",
  CANCELLED: "quotes/statut-annulee",
};

const STATUSES = Object.keys(STATUS_KEYS) as QuoteStatus[];

/**
 * Décision commerciale sur une demande de devis.
 *
 * Le montant n'apparaît que pour les statuts qui portent une proposition
 * (`QUOTED`, `WON`) : envoyer un prix sur une demande perdue ou annulée
 * brouillerait la lecture du dossier par l'équipe suivante.
 */
export function QuoteDecisionForm({ quote }: { quote: QuoteRecord }) {
  const text = useAdminText();
  const [state, action, pending] = useActionState(
    saveQuoteDecision,
    EMPTY_ACTION_STATE,
  );
  const [status, setStatus] = useState<QuoteStatus>(quote.status);
  const withAmount = status === "QUOTED" || status === "WON";

  return (
    <form action={action} onSubmit={keepForm(action)} className="mt-3 border-t border-line pt-3">
      <input type="hidden" name="id" value={quote.id} />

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
            onChange={(event) => setStatus(event.target.value as QuoteStatus)}
            className={inputClass}
          >
            {STATUSES.map((item) => (
              <option key={item} value={item}>
                {text(STATUS_KEYS[item])}
              </option>
            ))}
          </select>
        </label>

        {withAmount && (
          <div className="grid grid-cols-[1fr_auto] gap-2">
            <label className="text-[13px] font-medium text-muted">
              {text("quotes/montant-propose")}
              <input
                name="quotedAmount"
                type="number"
                min={0}
                step="0.01"
                defaultValue={quote.quotedAmount ?? ""}
                className={inputClass}
              />
            </label>
            <label className="text-[13px] font-medium text-muted">
              {text("finance/devise")}
              <select
                name="currency"
                defaultValue={quote.currency ?? "XAF"}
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
      </div>

      <label className="mt-2 block text-[13px] font-medium text-muted">
        {text("quotes/responsable-du-dossier")}
        <input
          name="assignedTo"
          defaultValue={quote.assignedTo ?? ""}
          placeholder={text("quotes/nom-de-l-agent-qui-suit-la-demande")}
          className={inputClass}
        />
      </label>

      <label className="mt-2 block text-[13px] font-medium text-muted">
        {text("quotes/note-interne-client")}
        <textarea
          name="internalNote"
          rows={2}
          defaultValue={quote.internalNote ?? ""}
          className="mt-1 w-full rounded-lg border border-line bg-surface px-2.5 py-2 text-xs outline-none focus:border-brand focus:ring-2 focus:ring-brand/25"
        />
      </label>

      <button
        type="submit"
        disabled={pending}
        className="mt-2 rounded-lg bg-brand px-3 py-1.5 text-[13px] font-semibold hover:bg-brand-dark disabled:opacity-60"
      >
        {pending ? "Enregistrement…" : text("quotes/enregistrer-la-decision")}
      </button>
    </form>
  );
}
