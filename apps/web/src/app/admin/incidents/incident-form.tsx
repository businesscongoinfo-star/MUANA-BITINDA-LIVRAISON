"use client";

import { useActionState } from "react";
import { createIncidentAction, type ActionState } from "./actions";

const initial: ActionState = { error: null };

const inputClass =
  "mt-1 h-9 w-full rounded-lg border border-line bg-surface px-2 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/25";

/**
 * Déclaration d'un incident.
 *
 * Le numéro de suivi suffit : l'agent n'a pas à mémoriser un identifiant
 * technique. L'API retrouve le colis, vérifie le périmètre et inscrit
 * l'incident dans la chronologie.
 */
export function IncidentForm() {
  const [state, action, pending] = useActionState(createIncidentAction, initial);

  return (
    <details className="rounded-xl border border-line bg-surface p-4">
      <summary className="cursor-pointer text-sm font-semibold">
        Déclarer un incident
      </summary>
      <form action={action} className="mt-3 grid gap-2 sm:grid-cols-2">
        <div>
          <label htmlFor="trackingNumber" className="text-[11px] text-muted">
            N° de suivi
          </label>
          <input id="trackingNumber" name="trackingNumber" className={inputClass} />
        </div>
        <div>
          <label htmlFor="type" className="text-[11px] text-muted">
            Nature
          </label>
          <select id="type" name="type" className={inputClass}>
            <option value="DAMAGED">Colis endommagé</option>
            <option value="LOST">Colis perdu</option>
            <option value="DELAYED">Retard</option>
            <option value="WRONG_ADDRESS">Adresse erronée</option>
            <option value="CUSTOMS">Blocage douanier</option>
            <option value="PAYMENT">Litige de paiement</option>
            <option value="OTHER">Autre</option>
          </select>
        </div>
        <div>
          <label htmlFor="severity" className="text-[11px] text-muted">
            Gravité
          </label>
          <select id="severity" name="severity" className={inputClass}>
            <option value="LOW">Faible</option>
            <option value="MEDIUM">Moyenne</option>
            <option value="HIGH">Élevée</option>
          </select>
        </div>
        <div>
          <label htmlFor="photoUrl" className="text-[11px] text-muted">
            Photo (URL)
          </label>
          <input id="photoUrl" name="photoUrl" placeholder="https://…" className={inputClass} />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="description" className="text-[11px] text-muted">
            Description
          </label>
          <textarea
            id="description"
            name="description"
            rows={3}
            required
            minLength={5}
            className="mt-1 w-full rounded-lg border border-line bg-surface px-2 py-1.5 text-sm"
          />
        </div>
        <div className="sm:col-span-2">
          <button
            type="submit"
            disabled={pending}
            className="rounded-lg bg-brand px-3 py-2 text-xs font-semibold text-white disabled:opacity-60"
          >
            {pending ? "Enregistrement…" : "Déclarer l'incident"}
          </button>
          {state.error && (
            <p className="mt-2 rounded-lg bg-red-50 px-2 py-1 text-[11px] text-red-700">
              {state.error}
            </p>
          )}
          {state.message && (
            <p className="mt-2 rounded-lg bg-emerald-50 px-2 py-1 text-[11px] text-emerald-700">
              {state.message}
            </p>
          )}
        </div>
      </form>
    </details>
  );
}
