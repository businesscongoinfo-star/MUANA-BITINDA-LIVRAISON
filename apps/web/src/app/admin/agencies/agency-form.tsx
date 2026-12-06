"use client";

import { useActionState } from "react";
import { submitAgency, type FormState } from "./actions";

const initial: FormState = { error: null, ok: null };
const inputClass =
  "mt-1 h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/25";

export function AgencyForm() {
  const [state, action, pending] = useActionState(submitAgency, initial);

  return (
    <form
      action={action}
      className="rounded-xl border border-line bg-surface p-5"
    >
      <h2 className="text-sm font-semibold">Ajouter une agence</h2>

      {state.error && (
        <p className="mt-3 rounded-lg bg-rose-50 p-2 text-xs text-rose-800">
          {state.error}
        </p>
      )}
      {state.ok && (
        <p className="mt-3 rounded-lg bg-emerald-50 p-2 text-xs text-emerald-800">
          {state.ok}
        </p>
      )}

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-medium text-muted">
          Code *
          <input
            name="code"
            required
            maxLength={8}
            placeholder="GOM"
            className={`${inputClass} uppercase`}
          />
        </label>
        <label className="text-xs font-medium text-muted">
          Ville *
          <input
            name="city"
            required
            placeholder="Goma"
            className={inputClass}
          />
        </label>
        <label className="text-xs font-medium text-muted sm:col-span-2">
          Nom *
          <input
            name="name"
            required
            placeholder="Agence Goma"
            className={inputClass}
          />
        </label>
        <label className="text-xs font-medium text-muted">
          Téléphone
          <input name="phone" className={inputClass} />
        </label>
        <label className="text-xs font-medium text-muted">
          Adresse
          <input name="address" className={inputClass} />
        </label>
      </div>

      <button
        type="submit"
        disabled={pending}
        className="mt-4 rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
      >
        {pending ? "Création…" : "Créer l'agence"}
      </button>
    </form>
  );
}
