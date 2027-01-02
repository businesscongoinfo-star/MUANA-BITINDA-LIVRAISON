"use client";

import { useActionState, useState } from "react";
import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import type { PublicContent } from "@/lib/api";
import { saveContent, type ContentState } from "./actions";
import {
  CONTENT_KEYS,
  CONTENT_LOCALES,
  CONTENT_LOCALE_LABELS,
  CONTENT_MULTILINE,
  type ContentLocale,
} from "./content-keys";
import { keepForm } from "@/lib/keep-form";

const initial: ContentState = { error: null, ok: null };

const inputClass =
  "mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/25";

/**
 * Éditeur des textes de l'accueil, langue par langue.
 *
 * - la valeur enregistrée (surcharge Firestore) est pré-remplie ;
 * - le **placeholder** montre le texte par défaut du dictionnaire : laisser
 *   vide, c'est publier ce texte d'origine ;
 * - « Réinitialiser » soumet le formulaire avec des valeurs vides, ce qui
 *   supprime les surcharges de la langue affichée.
 *
 * Le `key={locale}` sur le formulaire force le remontage au changement de
 * langue : les `defaultValue` ne suivent pas sinon.
 */
export function ContenusForm({
  content,
  defaults,
  initialLocale,
}: {
  content: PublicContent;
  defaults: Record<ContentLocale, Record<string, string>>;
  initialLocale: ContentLocale;
}) {
  const text = useAdminText();
  const [locale, setLocale] = useState<ContentLocale>(initialLocale);
  const [state, action, pending] = useActionState(saveContent, initial);

  const overrides = content[locale] ?? {};

  return (
    <section className="rounded-xl border border-line bg-surface p-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold">
            {text("contenus/textes-accueil")}
          </h2>
          <p className="mt-1 text-xs text-muted">
            {text("contenus/textes-aide")}
          </p>
        </div>
        <label className="text-xs font-medium text-muted">
          {text("contenus/langue")}
          <select
            value={locale}
            onChange={(event) => setLocale(event.target.value as ContentLocale)}
            className="ml-2 h-9 rounded-lg border border-line bg-surface px-2 text-sm text-foreground outline-none focus:border-brand"
          >
            {CONTENT_LOCALES.map((code) => (
              <option key={code} value={code}>
                {CONTENT_LOCALE_LABELS[code]}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* `key` : les champs se remontent à la langue changeante pour reprendre
          les valeurs (et placeholders) de la nouvelle. */}
      <form key={locale} action={action} onSubmit={keepForm(action)} className="mt-4 space-y-3">
        <input type="hidden" name="locale" value={locale} />

        {CONTENT_KEYS.map((key) => {
          const multiline = CONTENT_MULTILINE.includes(key);
          const value = overrides[key] ?? "";
          const placeholder = defaults[locale][key.slice("hero.".length)] ?? "";
          return (
            <div key={key}>
              <label
                htmlFor={`field-${key}`}
                className="text-xs font-medium text-muted"
              >
                {text(`contenus/champ-${key}`)}
                {value ? (
                  <span className="ml-1 font-normal text-brand-dark">
                    {text("contenus/personnalise")}
                  </span>
                ) : null}
              </label>
              {multiline ? (
                <textarea
                  id={`field-${key}`}
                  name={`field-${key}`}
                  rows={3}
                  defaultValue={value}
                  placeholder={placeholder}
                  className={inputClass}
                />
              ) : (
                <input
                  id={`field-${key}`}
                  name={`field-${key}`}
                  defaultValue={value}
                  placeholder={placeholder}
                  className={inputClass}
                />
              )}
            </div>
          );
        })}

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="submit"
            disabled={pending}
            className="rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold transition hover:bg-brand-dark disabled:opacity-60"
          >
            {pending
              ? text("integrations/enregistrement")
              : text("contenus/enregistrer")}
          </button>
          <button
            type="submit"
            name="reset"
            value="1"
            disabled={pending}
            className="rounded-xl border border-line px-4 py-2.5 text-sm font-medium text-muted transition hover:border-accent-red hover:text-accent-red disabled:opacity-60"
          >
            {text("contenus/reinitialiser")}
          </button>
          {state.error && (
            <p role="alert" className="text-xs font-medium text-accent-red" role="alert">
              {state.error}
            </p>
          )}
          {state.ok && (
            <p role="status" className="text-xs font-medium text-brand-dark" role="status">
              {state.ok}
            </p>
          )}
        </div>
      </form>

      <p className="mt-4 border-t border-line pt-3 text-[13px] leading-relaxed text-muted">
        {text("contenus/footnote")}
      </p>
    </section>
  );
}
