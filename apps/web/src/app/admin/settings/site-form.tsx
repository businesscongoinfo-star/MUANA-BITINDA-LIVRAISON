"use client";

import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import { useActionState } from "react";
import type { SiteSettings } from "@/lib/api";
import { saveSite, type SettingsState } from "./actions";
import { ContactsFields } from "./contacts-fields";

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
  const text = useAdminText();
  const [state, action, pending] = useActionState(saveSite, initial);

  return (
    <section className="rounded-xl border border-line bg-surface p-5">
      <h2 className="text-sm font-semibold">{text("settings/informations-publiques-du-site")}</h2>
      <p className="mt-1 text-xs text-muted">
        {text("settings/affichees-sur-le-site-la-page-contact-laide-et")}
      </p>

      <form action={action} className="mt-4 space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label htmlFor="brandName" className="text-xs font-medium text-muted">
              {text("settings/nom-de-la-marque")}om de la marque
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
              {text("settings/e-mail-du-support")}mail du support
            </label>
            <input
              id="supportEmail"
              name="supportEmail"
              type="email"
              defaultValue={site.supportEmail}
              className={inputClass}
            />
          </div>

          <div className="sm:col-span-2">
            <ContactsFields contacts={site.contacts} />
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

        {/* Langue de la vitrine.
            Le visiteur garde la main : le sélecteur de l'en-tête l'emporte sur
            ce réglage, qui ne décide que de la langue d'arrivée. */}
        <fieldset className="rounded-xl border border-line bg-black/[0.015] p-3">
          <legend className="px-1 text-xs font-semibold">
            {text("settings/langue-du-site-public")}u site public
          </legend>
          <p className="text-[11px] leading-relaxed text-muted">
            Langue affichée aux visiteurs qui n&apos;en ont pas encore choisi
            une. Le sélecteur de l&apos;en-tête reste prioritaire, et la
            préférence d&apos;un visiteur est mémorisée sur son appareil.
          </p>
          <div className="mt-2 grid gap-1.5 sm:grid-cols-3">
            {(
              [
                { code: "fr", label: text("settings/francais"), hint: "Congo, RDC" },
                { code: "en", label: "English", hint: "International" },
                { code: "pt", label: text("settings/portugues"), hint: "Angola" },
              ] as const
            ).map((option) => (
              <label
                key={option.code}
                className="flex cursor-pointer items-start gap-2 rounded-lg border border-line bg-surface px-2.5 py-2 text-xs has-[:checked]:border-brand has-[:checked]:bg-brand/5"
              >
                <input
                  type="radio"
                  name="defaultLocale"
                  value={option.code}
                  defaultChecked={site.defaultLocale === option.code}
                  className="mt-0.5 size-3.5 accent-[var(--brand)]"
                />
                <span>
                  <span className="block font-semibold">{option.label}</span>
                  <span className="block text-[10px] text-muted">
                    {option.hint}
                  </span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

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
