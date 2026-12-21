"use client";

import { useActionState, useState } from "react";
import { EMPTY_ACTION_STATE } from "@/lib/action-state";
import { cancelRequest, saveProfile, submitRequest } from "./actions";
import { CountrySelect } from "@/components/country-select";
import { dictionary } from "@/lib/i18n";
import type { Locale } from "@mb/shared";

const inputClass =
  "mt-1 h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/25";

function Feedback({ error, ok }: { error: string | null; ok: string | null }) {
  if (!error && !ok) return null;
  return (
    <p
      className={`mt-3 rounded-lg p-2 text-xs ${
        error ? "bg-rose-500/15 text-rose-300" : "bg-emerald-500/15 text-emerald-300"
      }`}
    >
      {error ?? ok}
    </p>
  );
}

/** Nouvelle demande de livraison : le client décrit, l'agence chiffre. */
export function RequestForm({ locale = "fr" }: { locale?: Locale }) {
  const t = dictionary(locale).clientSpace.request;
  const [state, action, pending] = useActionState(
    submitRequest,
    EMPTY_ACTION_STATE,
  );

  return (
    <form
      action={action}
      className="rounded-xl border border-line bg-surface p-5"
    >
      <h2 className="text-sm font-semibold">{t.title}</h2>
      <p className="mt-1 text-xs text-muted">{t.intro}</p>

      <Feedback error={state.error} ok={state.ok} />

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-medium text-muted">
          {t.recipient} *
          <input name="recipientName" required className={inputClass} />
        </label>
        <label className="text-xs font-medium text-muted">
          {t.recipientPhone} *
          <input
            name="recipientPhone"
            type="tel"
            required
            placeholder="+242 06 000 00 00"
            className={inputClass}
          />
        </label>
        <label className="text-xs font-medium text-muted">
          {t.recipientCity}
          <input name="recipientCity" className={inputClass} />
        </label>
        <label className="text-xs font-medium text-muted">
          {t.recipientAddress}
          <input name="recipientAddress" className={inputClass} />
        </label>
        <label className="text-xs font-medium text-muted sm:col-span-2">
          {t.content} *
          <input
            name="description"
            required
            placeholder={t.contentPlaceholder}
            className={inputClass}
          />
        </label>
        <label className="text-xs font-medium text-muted">
          {t.quantity}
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
          {t.weight}
          <input
            name="weightKg"
            type="number"
            min={0}
            step="0.1"
            placeholder={t.weightPlaceholder}
            className={inputClass}
          />
        </label>
        <label className="text-xs font-medium text-muted">
          {t.pickupCity}
          <input name="pickupCity" className={inputClass} />
        </label>
        <label className="text-xs font-medium text-muted">
          {t.preferredDate}
          <input name="preferredDate" type="date" className={inputClass} />
        </label>
        <label className="text-xs font-medium text-muted sm:col-span-2">
          {t.pickupAddress}
          <input name="pickupAddress" className={inputClass} />
        </label>
        <label className="flex items-center gap-2 text-xs font-medium text-muted sm:col-span-2">
          <input
            name="pickupRequested"
            type="checkbox"
            className="size-4 rounded border-line"
          />
          {t.pickupRequested}
        </label>
        <label className="text-xs font-medium text-muted sm:col-span-2">
          {t.notes}
          <textarea
            name="notes"
            rows={2}
            placeholder={t.notesPlaceholder}
            className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/25"
          />
        </label>
      </div>

      <button
        type="submit"
        disabled={pending}
        className="mt-4 rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-dark disabled:opacity-50"
      >
        {pending ? t.sending : t.submit}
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
  locale = "fr",
}: {
  fullName: string;
  phone: string;
  city: string | null;
  country: string | null;
  type: "INDIVIDUAL" | "COMPANY";
  locale?: Locale;
}) {
  const t = dictionary(locale).clientSpace.profile;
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
      <h2 className="text-sm font-semibold">{t.title}</h2>
      <p className="mt-1 text-xs text-muted">{t.intro}</p>

      <Feedback error={state.error} ok={state.ok} />

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-medium text-muted">
          {t.fullName}
          <input
            name="fullName"
            defaultValue={fullName}
            required
            className={inputClass}
          />
        </label>
        <label className="text-xs font-medium text-muted">
          {t.phone}
          <input
            name="phone"
            type="tel"
            defaultValue={phone}
            placeholder="+242 06 000 00 00"
            className={inputClass}
          />
        </label>
        <label className="text-xs font-medium text-muted">
          {t.city}
          <input name="city" defaultValue={city ?? ""} className={inputClass} />
        </label>
        <div className="text-xs font-medium text-muted">
          <span>{t.country}</span>
          <CountrySelect
            name="country"
            value={countryCode}
            onChange={setCountryCode}
            placeholder={t.countryPlaceholder}
          />
        </div>
        <label className="text-xs font-medium text-muted">
          {t.profile}
          <select name="type" defaultValue={type} className={inputClass}>
            <option value="INDIVIDUAL">{t.individual}</option>
            <option value="COMPANY">{t.company}</option>
          </select>
        </label>
      </div>

      <button
        type="submit"
        disabled={pending}
        className="mt-4 rounded-xl border border-line px-4 py-2 text-sm font-semibold transition-colors hover:border-brand hover:text-brand-dark disabled:opacity-50"
      >
        {pending ? t.saving : t.save}
      </button>
    </form>
  );
}

/** Annulation d'une demande encore en attente. */
export function CancelButton({
  id,
  locale = "fr",
}: {
  id: string;
  locale?: Locale;
}) {
  return (
    <form action={cancelRequest}>
      <input type="hidden" name="id" value={id} />
      <button
        type="submit"
        className="text-xs font-medium text-rose-300 underline hover:text-rose-200"
      >
        {dictionary(locale).clientSpace.cancel}
      </button>
    </form>
  );
}
