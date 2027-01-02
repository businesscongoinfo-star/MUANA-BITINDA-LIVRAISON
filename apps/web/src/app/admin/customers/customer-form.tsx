"use client";

import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import { useActionState } from "react";
import { submitCustomer, type FormState } from "./actions";
import { CountryFields } from "./country-fields";

const initial: FormState = { error: null, ok: null };
const inputClass =
  "mt-1 h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/25";

export function CustomerForm() {
  const text = useAdminText();
  const [state, action, pending] = useActionState(submitCustomer, initial);

  return (
    <form
      action={action}
      className="rounded-xl border border-line bg-surface p-5"
    >
      <h2 className="text-sm font-semibold">{text("customers/ajouter-un-client")}</h2>

      {state.error && (
        <p role="alert" className="mt-3 rounded-lg bg-rose-500/15 p-2 text-xs text-rose-300">
          {state.error}
        </p>
      )}
      {state.ok && (
        <p role="status" className="mt-3 rounded-lg bg-emerald-500/15 p-2 text-xs text-emerald-300">
          {state.ok}
        </p>
      )}

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-medium text-muted sm:col-span-2">
          Nom complet *
          <input name="fullName" required className={inputClass} />
        </label>
        {/* Pays, langue et téléphone forment un seul groupe : l'indicatif du
            numéro découle du pays, et la langue des avis aussi. */}
        <div className="grid gap-3 sm:col-span-2 sm:grid-cols-3">
          <CountryFields />
        </div>
        <label className="text-xs font-medium text-muted">
          Type
          <select name="type" className={inputClass} defaultValue="INDIVIDUAL">
            <option value="INDIVIDUAL">Particulier</option>
            <option value="COMPANY">Entreprise</option>
          </select>
        </label>
        <label className="text-xs font-medium text-muted">
          Ville
          <input name="city" className={inputClass} />
        </label>
        <label className="text-xs font-medium text-muted">
          E-mail
          <input
            name="email"
            type="email"
            placeholder={text("customers/pour-recevoir-les-avis-de-depot")}
            className={inputClass}
          />
        </label>
        <label className="text-xs font-medium text-muted sm:col-span-2">
          Adresse
          <input name="address" className={inputClass} />
        </label>
      </div>

      <button
        type="submit"
        disabled={pending}
        className="mt-4 rounded-xl bg-brand px-4 py-2 text-sm font-semibold transition-colors hover:bg-brand-dark disabled:opacity-50"
      >
        {pending ? "Enregistrement…" : "Enregistrer le client"}
      </button>
    </form>
  );
}
