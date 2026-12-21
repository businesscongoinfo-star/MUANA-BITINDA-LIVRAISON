"use client";

import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import { useActionState } from "react";
import { PhotoField } from "@/components/photo-field";
import {
  availableAction,
  pickupAction,
  receiveAction,
  transferAction,
  type ActionState,
} from "./actions";

const initial: ActionState = { error: null };

const inputClass =
  "mt-1 h-9 w-full rounded-lg border border-line bg-surface px-2 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/25";

function Feedback({ state }: { state: ActionState }) {
  if (state.error) {
    return (
      <p className="mt-2 rounded-lg bg-red-50 px-2 py-1 text-[11px] text-red-700">
        {state.error}
      </p>
    );
  }
  if (state.message) {
    return (
      <p className="mt-2 rounded-lg bg-emerald-500/15 px-2 py-1 text-[11px] text-emerald-300">
        {state.message}
      </p>
    );
  }
  return null;
}

/**
 * Geste de réception physique.
 *
 * Le formulaire est volontairement explicite : pesée, état, photos, note. Un
 * écart de poids est calculé côté serveur et inscrit dans la chronologie — le
 * guichet ne peut pas « corriger » le poids sans trace.
 */
export function ReceiveForm({
  id,
  trackingNumber,
  expectedWeight,
  couriers,
}: {
  id: string;
  trackingNumber: string;
  expectedWeight: number | null;
  couriers: { id: string; fullName: string }[];
}) {
  const text = useAdminText();
  const [state, action, pending] = useActionState(receiveAction, initial);

  return (
    <form action={action} className="mt-3 grid gap-2 sm:grid-cols-2">
      <input type="hidden" name="shipmentId" value={id} />
      <input type="hidden" name="trackingNumber" value={trackingNumber} />

      <div>
        <label htmlFor={`weight-${id}`} className="text-[11px] text-muted">
          Poids pesé (kg){expectedWeight !== null ? ` — attendu ${expectedWeight}` : ""}
        </label>
        <input
          id={`weight-${id}`}
          name="weightKg"
          inputMode="decimal"
          defaultValue={expectedWeight ?? ""}
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor={`cond-${id}`} className="text-[11px] text-muted">
          {text("incoming/etat-constate")}
        </label>
        <select id={`cond-${id}`} name="condition" className={inputClass}>
          <option value="GOOD">{text("incoming/bon-etat")}</option>
          <option value="DAMAGED">{text("incoming/endommage")}</option>
          <option value="PARTIAL">Partiel</option>
          <option value="MISSING">Manquant</option>
        </select>
      </div>
      <div>
        <label htmlFor={`courier-${id}`} className="text-[11px] text-muted">
          {text("incoming/affecter-a-la-livraison-locale")}
        </label>
        <select id={`courier-${id}`} name="courierId" className={inputClass}>
          <option value="">{text("incoming/retrait-au-guichet")}</option>
          {couriers.map((courier) => (
            <option key={courier.id} value={courier.id}>
              {courier.fullName}
            </option>
          ))}
        </select>
      </div>
      <div>
        {/* Photo de la réception : appareil photo ou galerie, aucun lien. */}
        <PhotoField
          folder="shipments"
          entityId={id}
          label={text("incoming/photo-de-la-reception")}
          hint={text("incoming/photographiez-le-colis-recu-jpeg-png-ou-webp-6")}
        />
      </div>
      <div className="sm:col-span-2">
        <label htmlFor={`note-${id}`} className="text-[11px] text-muted">
          Observation
        </label>
        <input id={`note-${id}`} name="note" className={inputClass} />
      </div>

      <label className="flex items-center gap-2 text-[11px] text-muted sm:col-span-2">
        <input type="checkbox" name="available" value="1" defaultChecked />
        {text("incoming/colis-disponible-au-retrait-des-maintenant")}
      </label>

      <div className="sm:col-span-2">
        <button
          type="submit"
          disabled={pending}
          className="rounded-lg bg-brand px-3 py-2 text-xs font-semibold text-white disabled:opacity-60"
        >
          {pending ? "Enregistrement…" : text("incoming/confirmer-la-reception-physique")}
        </button>
      </div>
      <div className="sm:col-span-2">
        <Feedback state={state} />
      </div>
    </form>
  );
}

/** Bouton simple (disponibilité, retrait). */
export function QuickAction({
  id,
  kind,
}: {
  id: string;
  kind: "available" | "pickup";
}) {
  const text = useAdminText();
  const [state, action, pending] = useActionState(
    kind === "available" ? availableAction : pickupAction,
    initial,
  );

  return (
    <form action={action} className="mt-2">
      <input type="hidden" name="shipmentId" value={id} />
      {kind === "pickup" && (
        <input
          name="pickedUpBy"
          placeholder={text("incoming/nom-retire")}
          className={inputClass}
        />
      )}
      <button
        type="submit"
        disabled={pending}
        className={`mt-2 rounded-lg px-3 py-1.5 text-[11px] font-semibold disabled:opacity-60 ${
          kind === "pickup"
            ? "bg-emerald-600 text-white"
            : "border border-line bg-surface text-ink"
        }`}
      >
        {pending
          ? "…"
          : kind === "pickup"
            ? text("incoming/confirmer-retrait")
            : text("incoming/marquer-disponible")}
      </button>
      <Feedback state={state} />
    </form>
  );
}

/** Transmission au bureau suivant. */
export function TransferForm({
  id,
  agencies,
}: {
  id: string;
  agencies: { id: string; code: string; name: string; city: string }[];
}) {
  const text = useAdminText();
  const [state, action, pending] = useActionState(transferAction, initial);

  return (
    <form action={action} className="mt-2 space-y-2">
      <input type="hidden" name="shipmentId" value={id} />
      <select name="toAgencyId" className={inputClass} defaultValue="">
        <option value="">{text("incoming/bureau-suivant")}</option>
        {agencies.map((agency) => (
          <option key={agency.id} value={agency.id}>
            {agency.code} — {agency.city}
          </option>
        ))}
      </select>
      <input
        name="reference"
        placeholder="Vol / navire / connaissement"
        className={inputClass}
      />
      <button
        type="submit"
        disabled={pending}
        className="rounded-lg border border-line bg-surface px-3 py-1.5 text-[11px] font-semibold disabled:opacity-60"
      >
        {pending ? "…" : "Transmettre au bureau"}
      </button>
      <Feedback state={state} />
    </form>
  );
}
