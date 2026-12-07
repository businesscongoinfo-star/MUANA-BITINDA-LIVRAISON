"use client";

import { useActionState } from "react";
import type { SiteSettings } from "@/lib/api";
import { saveSite, type SettingsState } from "./actions";

const initial: SettingsState = { error: null, ok: null };

const inputClass =
  "mt-1 h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/25";

/**
 * Coordonnées publiques du site.
 *
 * Elles alimentent le pied de page, la page contact, l'aide, les e-mails et le
 * reçu : les modifier ici évite un redéploiement pour un changement de numéro.
 */
export function SiteForm({ site }: { site: SiteSettings }) {
  const [state, action, pending] = useActionState(saveSite, initial);

  return (
    <section className="rounded-xl border border-line bg-surface p-5">
      <h2 className="text-sm font-semibold">Informations publiques du site</h2>
      <p className="mt-1 text-xs text-muted">
        Affichées sur le site, la page contact, l’aide et dans les e-mails
        envoyés aux clients. Modifiables à tout moment, sans redéploiement.
      </p>

      <form action={action} className="mt-4 space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label htmlFor="brandName" className="text-xs font-medium text-muted">
              Nom de la marque
            </label>
            <input
              id="brandName"
              name="brandName"
              defaultValue={site.brandName}
              className={inputClass}
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="tagline" className="text-xs font-medium text-muted">
              Accroche (une phrase)
            </label>
            <input
              id="tagline"
              name="tagline"
              defaultValue={site.tagline}
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="email" className="text-xs font-medium text-muted">
              E-mail public
            </label>
            <input
              id="email"
              name="email"
              type="email"
              defaultValue={site.email}
              required
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="supportEmail" className="text-xs font-medium text-muted">
              E-mail du support
            </label>
            <input
              id="supportEmail"
              name="supportEmail"
              type="email"
              defaultValue={site.supportEmail}
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="phone" className="text-xs font-medium text-muted">
              Téléphone
            </label>
            <input
              id="phone"
              name="phone"
              type="tel"
              defaultValue={site.phone}
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="whatsapp" className="text-xs font-medium text-muted">
              WhatsApp
            </label>
            <input
              id="whatsapp"
              name="whatsapp"
              type="tel"
              defaultValue={site.whatsapp}
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="phoneSouth" className="text-xs font-medium text-muted">
              Téléphone · Pointe-Noire
            </label>
            <input
              id="phoneSouth"
              name="phoneSouth"
              type="tel"
              defaultValue={site.phoneSouth}
              className={inputClass}
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="address" className="text-xs font-medium text-muted">
              Adresse
            </label>
            <input
              id="address"
              name="address"
              defaultValue={site.address}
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
              defaultValue={site.city}
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="country" className="text-xs font-medium text-muted">
              Pays
            </label>
            <input
              id="country"
              name="country"
              defaultValue={site.country}
              className={inputClass}
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="hours" className="text-xs font-medium text-muted">
              Horaires
            </label>
            <input
              id="hours"
              name="hours"
              defaultValue={site.hours}
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="facebook" className="text-xs font-medium text-muted">
              Facebook (https://…)
            </label>
            <input
              id="facebook"
              name="facebook"
              type="url"
              defaultValue={site.facebook}
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="instagram" className="text-xs font-medium text-muted">
              Instagram (https://…)
            </label>
            <input
              id="instagram"
              name="instagram"
              type="url"
              defaultValue={site.instagram}
              className={inputClass}
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="linkedin" className="text-xs font-medium text-muted">
              LinkedIn (https://…)
            </label>
            <input
              id="linkedin"
              name="linkedin"
              type="url"
              defaultValue={site.linkedin}
              className={inputClass}
            />
          </div>
        </div>

        {state.error && (
          <p className="rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-800">
            {state.error}
          </p>
        )}
        {state.ok && (
          <p className="rounded-lg border border-brand/25 bg-brand/5 p-2.5 text-xs text-brand-dark">
            {state.ok}
          </p>
        )}

        <button
          type="submit"
          disabled={pending}
          className="rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-dark disabled:opacity-50"
        >
          {pending ? "Enregistrement…" : "Enregistrer les informations"}
        </button>
      </form>
    </section>
  );
}
