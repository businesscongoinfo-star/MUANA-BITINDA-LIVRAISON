"use client";

import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import { useActionState, useState } from "react";
import {
  CURRENCY_OPTIONS,
  PRIORITY_LABELS,
  PAYMENT_LABELS,
  type Shipment,
  type ShipmentPriority,
  type PaymentStatus,
} from "@/lib/api";
import { saveShipmentEdits, type EditState } from "@/app/admin/edit-actions";
import { EMPTY_ACTION_STATE } from "@/lib/action-state";
import { PhotoField } from "@/components/photo-field";

const inputClass =
  "mt-1 h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/25";
const areaClass =
  "mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/25";

function Feedback({ state }: { state: EditState }) {
  if (state.error) {
    return (
      <p className="rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-800">
        {state.error}
      </p>
    );
  }
  if (state.ok) {
    return (
      <p className="rounded-lg border border-brand/25 bg-brand/5 p-2.5 text-xs text-brand-dark">
        {state.ok}
      </p>
    );
  }
  return null;
}

/**
 * Correction d'une expédition déjà enregistrée.
 *
 * Poids, prix, villes, notes, échéance, paiement : tout ce qui se saisit vite
 * et se corrige ensuite, sans recréer un colis ni perdre son numéro de suivi.
 */
export function ShipmentEditForm({ shipment }: { shipment: Shipment }) {
  const text = useAdminText();
  const [state, action, pending] = useActionState(saveShipmentEdits, EMPTY_ACTION_STATE);
  const [open, setOpen] = useState(false);

  return (
    <section className="rounded-xl border border-line bg-surface p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold">{text("shipments-[id]/corriger-lexpedition")}</h2>
          <p className="mt-0.5 text-xs text-muted">
            {text("shipments-[id]/une-erreur-de-saisie-se-corrige-ici-le-numero")}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          className="shrink-0 rounded-lg border border-line px-3 py-1.5 text-xs font-semibold transition-colors hover:border-brand hover:text-brand-dark"
        >
          {open ? "Fermer" : "Modifier"}
        </button>
      </div>

      {open && (
        <form action={action} className="mt-4 space-y-3">
          <input type="hidden" name="id" value={shipment.id} />

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              {/* Remplacer la photo d'un colis existant : appareil photo ou
                  galerie, jamais un lien à coller. */}
              <PhotoField
                folder="shipments"
                entityId={shipment.id}
                initialUrl={shipment.photoUrl ?? null}
                label="Photo du colis"
                hint="La nouvelle photo remplace celle du dossier. JPEG, PNG ou WEBP, 6 Mo maximum."
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="description" className="text-xs font-medium text-muted">
                {text("shipments/[id]/description-du-colis")}cription du colis
              </label>
              <input
                id="description"
                name="description"
                defaultValue={shipment.description ?? ""}
                placeholder="Cartons de marchandises"
                className={inputClass}
              />
            </div>

            <div>
              <label htmlFor="weightKg" className="text-xs font-medium text-muted">
                Poids (kg)
              </label>
              <input
                id="weightKg"
                name="weightKg"
                type="number"
                step="0.01"
                min="0.01"
                defaultValue={shipment.weightKg ?? ""}
                className={inputClass}
              />
            </div>

            <div>
              <label htmlFor="quantity" className="text-xs font-medium text-muted">
                {text("shipments-[id]/quantite")}
              </label>
              <input
                id="quantity"
                name="quantity"
                type="number"
                min="1"
                defaultValue={shipment.quantity ?? 1}
                className={inputClass}
              />
            </div>

            <div>
              <label htmlFor="price" className="text-xs font-medium text-muted">
                {text("shipments-[id]/prix-facture")}
              </label>
              <input
                id="price"
                name="price"
                type="number"
                step="0.01"
                min="0"
                defaultValue={shipment.price ?? ""}
                className={inputClass}
              />
            </div>

            <div>
              <label htmlFor="currency" className="text-xs font-medium text-muted">
                Devise
              </label>
              <select
                id="currency"
                name="currency"
                defaultValue={shipment.currency}
                className={inputClass}
              >
                {CURRENCY_OPTIONS.map((option) => (
                  <option key={option.code} value={option.code}>
                    {option.code} — {option.label.replace(/ \([A-Z]{3}\)$/, "")}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="originCity" className="text-xs font-medium text-muted">
                {text("shipments-[id]/ville-de-depart")}
              </label>
              <input
                id="originCity"
                name="originCity"
                defaultValue={shipment.originCity ?? ""}
                className={inputClass}
              />
            </div>

            <div>
              <label htmlFor="destinationCity" className="text-xs font-medium text-muted">
                {text("shipments-[id]/ville-darrivee")}
              </label>
              <input
                id="destinationCity"
                name="destinationCity"
                defaultValue={shipment.destinationCity ?? ""}
                className={inputClass}
              />
            </div>

            <div>
              <label htmlFor="priority" className="text-xs font-medium text-muted">
                {text("shipments-[id]/priorite")}
              </label>
              <select
                id="priority"
                name="priority"
                defaultValue={shipment.priority}
                className={inputClass}
              >
                {(Object.keys(PRIORITY_LABELS) as ShipmentPriority[]).map((key) => (
                  <option key={key} value={key}>
                    {PRIORITY_LABELS[key]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="paymentStatus" className="text-xs font-medium text-muted">
                Paiement
              </label>
              <select
                id="paymentStatus"
                name="paymentStatus"
                defaultValue={shipment.paymentStatus}
                className={inputClass}
              >
                {(Object.keys(PAYMENT_LABELS) as PaymentStatus[]).map((key) => (
                  <option key={key} value={key}>
                    {PAYMENT_LABELS[key]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="expectedAt" className="text-xs font-medium text-muted">
                {text("shipments-[id]/arrivee-prevue")}
              </label>
              <input
                id="expectedAt"
                name="expectedAt"
                type="date"
                defaultValue={
                  shipment.expectedAt
                    ? new Date(shipment.expectedAt).toISOString().slice(0, 10)
                    : ""
                }
                className={inputClass}
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="notes" className="text-xs font-medium text-muted">
                Notes internes
              </label>
              <textarea
                id="notes"
                name="notes"
                rows={2}
                defaultValue={shipment.notes ?? ""}
                className={areaClass}
              />
            </div>
          </div>

          <Feedback state={state} />

          <button
            type="submit"
            disabled={pending}
            className="rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-dark disabled:opacity-50"
          >
            {pending ? "Enregistrement…" : "Enregistrer les corrections"}
          </button>
        </form>
      )}
    </section>
  );
}
