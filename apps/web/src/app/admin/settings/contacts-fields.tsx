"use client";

import { useState } from "react";
import type { SiteContact } from "@/lib/api";

const inputClass =
  "mt-1 h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/25";

/** Ligne affichée dans l'éditeur ; `key` ne sert qu'à React. */
type Row = SiteContact & { key: string };

let counter = 0;
function nextKey(): string {
  counter += 1;
  return `contact-${counter}`;
}

function toRows(contacts: SiteContact[]): Row[] {
  return contacts.map((contact) => ({ ...contact, key: nextKey() }));
}

/**
 * Bureaux joignables : une ligne par numéro, autant que nécessaire.
 *
 * Les champs sont nommés `contact-<n>-label`, `contact-<n>-phone`… plutôt que
 * des tableaux indexés : le navigateur envoie alors une simple liste de paires,
 * que l'action serveur reconstruit. Aucun plafond n'est appliqué — un
 * transporteur ouvre des bureaux au fil des ans (Brazzaville, Pointe-Noire,
 * Chine, Turquie…), et chaque agence garde son propre numéro.
 */
export function ContactsFields({ contacts }: { contacts: SiteContact[] }) {
  const [rows, setRows] = useState<Row[]>(() => toRows(contacts));

  const update = (key: string, patch: Partial<SiteContact>) =>
    setRows((current) =>
      current.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    );

  const add = () =>
    setRows((current) => [
      ...current,
      {
        key: nextKey(),
        label: "",
        phone: "",
        whatsapp: "",
        location: "",
        hours: "",
      },
    ]);

  const remove = (key: string) =>
    setRows((current) =>
      // Au moins une ligne reste affichée : un site sans numéro n'a pas de sens.
      current.length === 1 ? current : current.filter((row) => row.key !== key),
    );

  return (
    <fieldset className="rounded-xl border border-line bg-background p-4">
      <legend className="px-1 text-xs font-semibold text-muted">
        Bureaux et numéros de contact
      </legend>
      <p className="text-xs text-muted">
        Un numéro par bureau. La première ligne est le numéro principal affiché
        dans l’en-tête et le bouton WhatsApp du site. Ajoutez autant de lignes
        que de bureaux : le nombre n’est pas limité.
      </p>

      <div className="mt-3 space-y-3">
        {rows.map((row, index) => (
          <div
            key={row.key}
            className="rounded-lg border border-line bg-surface p-3"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
                {index === 0 ? "Contact principal" : `Bureau ${index + 1}`}
              </p>
              <button
                type="button"
                onClick={() => remove(row.key)}
                disabled={rows.length === 1}
                className="rounded-md border border-line px-2 py-1 text-[11px] font-medium text-muted transition hover:border-rose-300 hover:text-rose-700 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Retirer
              </button>
            </div>

            <div className="mt-2 grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor={`contact-${row.key}-label`}
                  className="text-xs font-medium text-muted"
                >
                  Nom du bureau
                </label>
                <input
                  id={`contact-${row.key}-label`}
                  name={`contact-${row.key}-label`}
                  defaultValue={row.label}
                  placeholder="Brazzaville"
                  className={inputClass}
                />
              </div>

              <div>
                <label
                  htmlFor={`contact-${row.key}-location`}
                  className="text-xs font-medium text-muted"
                >
                  Ville ou pays (facultatif)
                </label>
                <input
                  id={`contact-${row.key}-location`}
                  name={`contact-${row.key}-location`}
                  defaultValue={row.location}
                  placeholder="Congo"
                  className={inputClass}
                />
              </div>

              <div>
                <label
                  htmlFor={`contact-${row.key}-phone`}
                  className="text-xs font-medium text-muted"
                >
                  Téléphone
                </label>
                <input
                  id={`contact-${row.key}-phone`}
                  name={`contact-${row.key}-phone`}
                  type="tel"
                  defaultValue={row.phone}
                  placeholder="+242 06 000 00 00"
                  className={inputClass}
                />
              </div>

              <div>
                <label
                  htmlFor={`contact-${row.key}-whatsapp`}
                  className="text-xs font-medium text-muted"
                >
                  WhatsApp (vide = le téléphone)
                </label>
                <input
                  id={`contact-${row.key}-whatsapp`}
                  name={`contact-${row.key}-whatsapp`}
                  type="tel"
                  defaultValue={row.whatsapp}
                  placeholder="+242 06 000 00 00"
                  className={inputClass}
                />
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor={`contact-${row.key}-hours`}
                  className="text-xs font-medium text-muted"
                >
                  Horaires du bureau (facultatif, sinon ceux du siège)
                </label>
                <input
                  id={`contact-${row.key}-hours`}
                  name={`contact-${row.key}-hours`}
                  defaultValue={row.hours}
                  placeholder="Lundi – samedi, 8h – 18h"
                  className={inputClass}
                />
              </div>
            </div>

            {/* Les valeurs sont aussi envoyées en champs cachés : l'ordre de la
                liste est ainsi conservé sans dépendre du DOM. */}
            <input type="hidden" name="contact-order" value={row.key} />
          </div>
        ))}
      </div>

      <button
        type="button"
        onClick={add}
        className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-dashed border-brand/40 bg-brand/5 px-3 py-2 text-xs font-semibold text-brand-dark transition hover:bg-brand/10"
      >
        + Ajouter un bureau
      </button>
    </fieldset>
  );
}
