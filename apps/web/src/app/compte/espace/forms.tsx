"use client";

import { useActionState, useState } from "react";
import { EMPTY_ACTION_STATE } from "@/lib/action-state";
import { cancelRequest, saveProfile, submitRequest } from "./actions";
import { CountrySelect } from "@/components/country-select";

const inputClass =
  "mt-1 h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/25";

function Feedback({ error, ok }: { error: string | null; ok: string | null }) {
  if (!error && !ok) return null;
  return (
    <p
      className={`mt-3 rounded-lg p-2 text-xs ${
        error ? "bg-rose-50 text-rose-800" : "bg-emerald-50 text-emerald-800"
      }`}
    >
      {error ?? ok}
    </p>
  );
}

/** Nouvelle demande de livraison : le client décrit, l'agence chiffre. */
export function RequestForm() {
  const [state, action, pending] = useActionState(
    submitRequest,
    EMPTY_ACTION_STATE,
  );

  return (
    <form
      action={action}
      className="rounded-xl border border-line bg-surface p-5"
    >
      <h2 className="text-sm font-semibold">Demander une livraison</h2>
      <p className="mt-1 text-xs text-muted">
        Décrivez l’envoi : l’agence vous répond avec un tarif. Aucun colis n’est
        créé avant votre accord sur le devis.
      </p>

      <Feedback error={state.error} ok={state.ok} />

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-medium text-muted">
          Destinataire *
          <input name="recipientName" required className={inputClass} />
        </label>
        <label className="text-xs font-medium text-muted">
          Téléphone du destinataire *
          <input
            name="recipientPhone"
            type="tel"
            required
            placeholder="+242 06 000 00 00"
            className={inputClass}
          />
        </label>
        <label className="text-xs font-medium text-muted">
          Ville du destinataire
          <input name="recipientCity" className={inputClass} />
        </label>
        <label className="text-xs font-medium text-muted">
          Adresse du destinataire
          <input name="recipientAddress" className={inputClass} />
        </label>
        <label className="text-xs font-medium text-muted sm:col-span-2">
          Contenu *
          <input
            name="description"
            required
            placeholder="2 cartons de tissus, 1 sac de riz…"
            className={inputClass}
          />
        </label>
        <label className="text-xs font-medium text-muted">
          Nombre de colis
          <input
            name="quantity"
            type="number"
            min={1}
            max={1000}
            defaultValue={1}
            className={inputClass}
          />
        </label>
        <label className="text-xs font-medium text-muted">
          Poids estimé (kg)
          <input
            name="weightKg"
            type="number"
            min={0}
            step="0.1"
            placeholder="à peser au dépôt"
            className={inputClass}
          />
        </label>
        <label className="text-xs font-medium text-muted">
          Ville de collecte
          <input name="pickupCity" className={inputClass} />
        </label>
        <label className="text-xs font-medium text-muted">
          Date souhaitée
          <input name="preferredDate" type="date" className={inputClass} />
        </label>
        <label className="text-xs font-medium text-muted sm:col-span-2">
          Adresse de collecte
          <input name="pickupAddress" className={inputClass} />
        </label>
        <label className="flex items-center gap-2 text-xs font-medium text-muted sm:col-span-2">
          <input
            name="pickupRequested"
            type="checkbox"
            className="size-4 rounded border-line"
          />
          Je souhaite que l’agence vienne chercher le colis
        </label>
        <label className="text-xs font-medium text-muted sm:col-span-2">
          Précisions
          <textarea
            name="notes"
            rows={2}
            placeholder="Fragile, à livrer avant midi…"
            className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/25"
          />
        </label>
      </div>

      <button
        type="submit"
        disabled={pending}
        className="mt-4 rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-dark disabled:opacity-50"
      >
        {pending ? "Envoi…" : "Envoyer ma demande"}
      </button>
    </form>
  );
}

/** Coordonnées du client : le téléphone sert au suivi vérifié. */
export function ProfileForm({
  fullName,
  phone,
  city,
  country,
  type,
}: {
  fullName: string;
  phone: string;
  city: string | null;
  country: string | null;
  type: "INDIVIDUAL" | "COMPANY";
}) {
  const [state, action, pending] = useActionState(
    saveProfile,
    EMPTY_ACTION_STATE,
  );
  // Le sélecteur est un composant contrôlé : il lui faut la valeur courante,
  // pas seulement celle rendue par le serveur.
  const [countryCode, setCountryCode] = useState(country ?? "");

  return (
    <form
      action={action}
      className="rounded-xl border border-line bg-surface p-5"
    >
      <h2 className="text-sm font-semibold">Mes coordonnées</h2>
      <p className="mt-1 text-xs text-muted">
        Le téléphone sert au guichet et au suivi : sans lui, un reçu ne peut pas
        être vérifié.
      </p>

      <Feedback error={state.error} ok={state.ok} />

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-medium text-muted">
          Nom complet
          <input
            name="fullName"
            defaultValue={fullName}
            required
            className={inputClass}
          />
        </label>
        <label className="text-xs font-medium text-muted">
          Téléphone
          <input
            name="phone"
            type="tel"
            defaultValue={phone}
            placeholder="+242 06 000 00 00"
            className={inputClass}
          />
        </label>
        <label className="text-xs font-medium text-muted">
          Ville
          <input name="city" defaultValue={city ?? ""} className={inputClass} />
        </label>
        <div className="text-xs font-medium text-muted">
          <span>Pays de rattachement</span>
          <CountrySelect
            name="country"
            value={countryCode}
            onChange={setCountryCode}
            placeholder="Choisir votre pays"
          />
        </div>
        <label className="text-xs font-medium text-muted">
          Profil
          <select name="type" defaultValue={type} className={inputClass}>
            <option value="INDIVIDUAL">Particulier</option>
            <option value="COMPANY">Entreprise</option>
          </select>
        </label>
      </div>

      <button
        type="submit"
        disabled={pending}
        className="mt-4 rounded-xl border border-line px-4 py-2 text-sm font-semibold transition-colors hover:border-brand hover:text-brand-dark disabled:opacity-50"
      >
        {pending ? "Enregistrement…" : "Enregistrer"}
      </button>
    </form>
  );
}

/** Annulation d'une demande encore en attente. */
export function CancelButton({ id }: { id: string }) {
  return (
    <form action={cancelRequest}>
      <input type="hidden" name="id" value={id} />
      <button
        type="submit"
        className="text-xs font-medium text-rose-700 underline hover:text-rose-900"
      >
        Annuler
      </button>
    </form>
  );
}
