"use client";

import { useActionState, useState } from "react";
import type { Customer } from "@/lib/api";
import { submitNewsletter } from "./actions";
import { emptyNewsletterState } from "./newsletter-state";

const inputClass =
  "mt-1 w-full rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/25";

/**
 * Rédaction et envoi d'une newsletter.
 *
 * Le premier clic ne déclenche pas d'envoi : l'API renvoie le nombre de
 * destinataires joignables et le bouton se transforme en « Confirmer ». Une
 * campagne ne part donc jamais par accident.
 */
export function NewsletterForm({ customers }: { customers: Customer[] }) {
  const [state, action, pending] = useActionState(
    submitNewsletter,
    emptyNewsletterState,
  );
  const [all, setAll] = useState(true);

  const withEmail = customers.filter((customer) => Boolean(customer.email));

  return (
    <form action={action} className="mt-5 space-y-4">
      <div>
        <label htmlFor="subject" className="text-xs font-medium text-muted">
          Objet
        </label>
        <input
          id="subject"
          name="subject"
          required
          maxLength={160}
          placeholder="Nouveaux départs vers Dubaï en janvier"
          className={`${inputClass} h-11`}
        />
      </div>

      <div>
        <label htmlFor="body" className="text-xs font-medium text-muted">
          Message
        </label>
        <textarea
          id="body"
          name="body"
          required
          rows={9}
          placeholder={
            "Bonjour,\n\nNous ouvrons un nouveau départ hebdomadaire vers Dubaï à partir du 12 janvier. Les tarifs au kilo restent inchangés jusqu'à la fin du mois.\n\nPour réserver, répondez à cet e-mail ou passez à l'agence."
          }
          className={`${inputClass} px-3 py-2 leading-relaxed`}
        />
        <p className="mt-1 text-[11px] text-muted">
          Une ligne vide crée un nouveau paragraphe. Le lien de désinscription
          est ajouté automatiquement.
        </p>
      </div>

      <fieldset>
        <legend className="text-xs font-medium text-muted">Destinataires</legend>
        <div className="mt-1 space-y-2 rounded-lg border border-line bg-surface p-3">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={all}
              onChange={(event) => setAll(event.target.checked)}
              className="size-4 accent-[var(--brand,#024809)]"
            />
            Tous les clients joignables ({withEmail.length})
          </label>

          {all ? null : (
            <div className="max-h-56 space-y-1 overflow-y-auto border-t border-line pt-2">
              {withEmail.length === 0 ? (
                <p className="text-xs text-muted">
                  Aucun client n’a d’adresse e-mail : renseignez-la dans les
                  fiches clients.
                </p>
              ) : (
                withEmail.map((customer) => (
                  <label
                    key={customer.id}
                    className="flex items-center gap-2 text-xs"
                  >
                    <input
                      type="checkbox"
                      name="recipient"
                      value={customer.id}
                      defaultChecked
                      className="size-4 accent-[var(--brand,#024809)]"
                    />
                    <span className="font-medium">{customer.fullName}</span>
                    <span className="truncate text-muted">{customer.email}</span>
                  </label>
                ))
              )}
            </div>
          )}
        </div>
      </fieldset>

      {state.error && (
        <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">
          {state.error}
        </p>
      )}

      {state.result && !state.error && (
        <div
          className={`rounded-lg border px-3 py-2 text-sm ${
            state.needsConfirmation
              ? "border-amber-200 bg-amber-50 text-amber-900"
              : "border-emerald-200 bg-emerald-50 text-emerald-900"
          }`}
        >
          {state.needsConfirmation ? (
            <>
              Aucun message n’a encore été envoyé. Cette campagne partirait vers{" "}
              <strong>{state.result.audience ?? 0} client(s)</strong>. Vérifiez
              l’objet et le texte, puis confirmez.
            </>
          ) : (
            <>
              Campagne envoyée : {state.result.sent} message(s) parti(s)
              {state.result.failed > 0
                ? `, ${state.result.failed} échec(s)`
                : ""}
              .
            </>
          )}
          {state.result.failures && state.result.failures.length > 0 && (
            <ul className="mt-1 list-inside list-disc text-xs">
              {state.result.failures.map((failure) => (
                <li key={failure.email}>
                  {failure.email} — {failure.error}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={pending}
          className="h-11 rounded-xl bg-brand px-5 text-sm font-semibold text-white transition-colors hover:bg-brand-dark disabled:opacity-60"
        >
          {pending
            ? "En cours…"
            : state.needsConfirmation
              ? "Confirmer l’envoi"
              : "Préparer l’envoi"}
        </button>
        {state.needsConfirmation && (
          <input type="hidden" name="confirm" value="1" />
        )}
      </div>
    </form>
  );
}
