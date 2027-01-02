"use client";

import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import { useActionState, useState } from "react";
import { createIncidentAction, type ActionState } from "./actions";
import { PhotoField } from "@/components/photo-field";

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
  const text = useAdminText();
  // L'incident n'a pas encore d'identifiant : la photo est rangée sous ce
  // brouillon, puis référencée par son URL dans le formulaire.
  const [incidentDraftId] = useState(() =>
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? `draft-${crypto.randomUUID()}`
      : `draft-${Date.now()}`,
  );
  const [state, action, pending] = useActionState(createIncidentAction, initial);

  return (
    <details className="rounded-xl border border-line bg-surface p-4">
      <summary className="cursor-pointer text-sm font-semibold">
        {text("incidents/declarer-un-incident")}
      </summary>
      <form action={action} className="mt-3 grid gap-2 sm:grid-cols-2">
        <div>
          <label htmlFor="trackingNumber" className="text-[13px] text-muted">
            N° de suivi
          </label>
          <input id="trackingNumber" name="trackingNumber" className={inputClass} />
        </div>
        <div>
          <label htmlFor="type" className="text-[13px] text-muted">
            Nature
          </label>
          <select id="type" name="type" className={inputClass}>
            <option value="DAMAGED">{text("incidents/colis-endommage")}</option>
            <option value="LOST">{text("incidents/colis-perdu")}</option>
            <option value="DELAYED">Retard</option>
            <option value="WRONG_ADDRESS">{text("incidents/adresse-erronee")}</option>
            <option value="CUSTOMS">Blocage douanier</option>
            <option value="PAYMENT">Litige de paiement</option>
            <option value="OTHER">Autre</option>
          </select>
        </div>
        <div>
          <label htmlFor="severity" className="text-[13px] text-muted">
            {text("incidents/gravite")}
          </label>
          <select id="severity" name="severity" className={inputClass}>
            <option value="LOW">Faible</option>
            <option value="MEDIUM">Moyenne</option>
            <option value="HIGH">{text("incidents/elevee")}</option>
          </select>
        </div>
        <div>
          {/* Photo de l'incident (colis endommagé, avarie) : appareil ou galerie. */}
          <PhotoField
            folder="incidents"
            draftId={incidentDraftId}
            label="Photo de l'incident"
            hint="Joignez une photo du dommage (JPEG, PNG ou WEBP, 6 Mo max)."
          />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="description" className="text-[13px] text-muted">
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
            className="rounded-lg bg-brand px-3 py-2 text-xs font-semibold disabled:opacity-60"
          >
            {pending ? "Enregistrement…" : text("incidents/declarer-l-incident")}
          </button>
          {state.error && (
            <p role="alert" className="mt-2 rounded-lg bg-red-50 px-2 py-1 text-[13px] text-red-700">
              {state.error}
            </p>
          )}
          {state.message && (
            <p className="mt-2 rounded-lg bg-emerald-500/15 px-2 py-1 text-[13px] text-emerald-300">
              {state.message}
            </p>
          )}
        </div>
      </form>
    </details>
  );
}
