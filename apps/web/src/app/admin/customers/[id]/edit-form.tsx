"use client";

import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import { useActionState, useState } from "react";
import type { Customer } from "@/lib/api";
import { COUNTRIES } from "@mb/shared";
import { saveCustomerEdits, type EditState } from "@/app/admin/edit-actions";
import { EMPTY_ACTION_STATE } from "@/lib/action-state";

/**
 * Liste des pays proposés sur la fiche client.
 *
 * Construite une fois hors du composant : 249 entrées triées à chaque frappe
 * seraient un gaspillage, et l'ordre alphabétique français est stable.
 */
const COUNTRIES_OPTIONS = [...COUNTRIES]
  .sort((a, b) => a.name.localeCompare(b.name, "fr"))
  .map((country) => ({ code: country.code, label: `${country.name} (${country.phone})` }));

const inputClass =
  "mt-1 h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/25";

function Feedback({ state }: { state: EditState }) {
  if (state.error) {
    return (
      <p className="rounded-lg border border-rose-500/30 bg-rose-500/15 p-2.5 text-xs text-rose-300">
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
 * Correction d'une fiche client.
 *
 * Un numéro mal saisi à l'enregistrement du colis rendait le reçu et l'espace
 * client inaccessibles : ici on répare la fiche, et l'API recopie les
 * coordonnées sur les colis concernés.
 */
export function CustomerEditForm({ customer }: { customer: Customer }) {
  const text = useAdminText();
  const [state, action, pending] = useActionState(saveCustomerEdits, EMPTY_ACTION_STATE);
  const [open, setOpen] = useState(false);

  return (
    <section className="rounded-xl border border-line bg-surface p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold">{text("customers-[id]/modifier-les-informations")}</h2>
          <p className="mt-0.5 text-xs text-muted">
            {text("customers-[id]/le-nom-le-telephone-et-le-mail-servent-aux-not")}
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
          <input type="hidden" name="id" value={customer.id} />

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="fullName" className="text-xs font-medium text-muted">
                Nom complet
              </label>
              <input
                id="fullName"
                name="fullName"
                defaultValue={customer.fullName}
                required
                minLength={2}
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="phone" className="text-xs font-medium text-muted">
                {text("customers-[id]/telephone")}
              </label>
              <input
                id="phone"
                name="phone"
                type="tel"
                defaultValue={customer.phone}
                required
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="email" className="text-xs font-medium text-muted">
                E-mail
              </label>
              <input
                id="email"
                name="email"
                type="email"
                defaultValue={customer.email ?? ""}
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="city" className="text-xs font-medium text-muted">
                Ville
              </label>
              <input
                id="city"
                name="city"
                defaultValue={customer.city ?? ""}
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="country" className="text-xs font-medium text-muted">
                Pays
              </label>
              <select
                id="country"
                name="country"
                defaultValue={customer.country ?? ""}
                className={inputClass}
              >
                <option value="">Non précisé</option>
                {COUNTRIES_OPTIONS.map((option) => (
                  <option key={option.code} value={option.code}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="preferredLocale" className="text-xs font-medium text-muted">
                Langue des avis
              </label>
              <select
                id="preferredLocale"
                name="preferredLocale"
                defaultValue={customer.preferredLocale ?? ""}
                className={inputClass}
              >
                <option value="">Selon le pays</option>
                <option value="fr">Français</option>
                <option value="en">English</option>
                <option value="pt">Português</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="address" className="text-xs font-medium text-muted">
                Adresse
              </label>
              <input
                id="address"
                name="address"
                defaultValue={customer.address ?? ""}
                className={inputClass}
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="notes" className="text-xs font-medium text-muted">
                Notes internes
              </label>
              <input
                id="notes"
                name="notes"
                defaultValue={customer.notes ?? ""}
                className={inputClass}
              />
            </div>
          </div>

          <Feedback state={state} />

          <button
            type="submit"
            disabled={pending}
            className="rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-dark disabled:opacity-50"
          >
            {pending ? "Enregistrement…" : "Enregistrer la fiche"}
          </button>
        </form>
      )}
    </section>
  );
}
