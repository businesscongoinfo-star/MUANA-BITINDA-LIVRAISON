"use client";

import { useActionState, useState } from "react";
import type { IntegrationsStatus } from "@/lib/api";
import { saveIntegrations, type SettingsState } from "./actions";

const initial: SettingsState = { error: null, ok: null };

const inputClass =
  "mt-1 h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/25";

const labelClass = "text-xs font-medium text-muted";

/**
 * Clés d'API gérées par le super administrateur, sans redéploiement.
 *
 * Deux blocs :
 *
 *  - **SMS** — fournisseur, identifiant, clé secrète, numéro d'expéditeur :
 *    `SmsService` lit ces valeurs (Firestore) avant les variables
 *    d'environnement, donc enregistrer suffit à activer l'envoi ;
 *  - **services personnalisés** — une liste libre (nom, URL, clé) pour les
 *    autres API que l'équipe branche au fil de l'eau.
 *
 * Les secrets ne reviennent jamais du serveur : un champ déjà rempli affiche
 * « déjà enregistré » et reste vide à la soumission — le serveur conserve
 * alors la valeur enregistrée.
 */
export function IntegrationsForm({ status }: { status: IntegrationsStatus }) {
  const [state, action, pending] = useActionState(saveIntegrations, initial);

  // Liste affichée : les lignes existantes plus celles ajoutées localement.
  const [rows, setRows] = useState(status.custom);
  const [sequence, setSequence] = useState(0);

  const addRow = () => {
    const id = `n${Date.now().toString(36)}${sequence}`;
    setSequence((value) => value + 1);
    setRows((current) => [
      ...current,
      { id, name: "", url: "", keySet: false },
    ]);
  };

  const removeRow = (id: string) => {
    setRows((current) => current.filter((row) => row.id !== id));
  };

  return (
    <section className="rounded-xl border border-line bg-surface p-5">
      <h2 className="text-sm font-semibold">Clés API</h2>
      <p className="mt-1 text-xs text-muted">
        SMS et services externes : renseignés ici, ils prennent effet
        immédiatement — aucun redéploiement, aucun passage par les variables
        d&apos;environnement. Réservé au super administrateur.
      </p>

      <form action={action} className="mt-4 space-y-5">
        {/* ————————————————— SMS ————————————————— */}
        <div className="rounded-xl border border-line bg-background/60 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted">
                Envoi de SMS
              </p>
              <p className="mt-0.5 text-[11px] text-muted">
                {status.sms.configured
                  ? `Transport prêt${status.sms.provider ? ` · ${status.sms.provider}` : ""}.`
                  : "Aucun transport : les SMS sont journalisés sans partir."}
              </p>
            </div>
            <label className="flex cursor-pointer items-center gap-2 text-xs font-medium">
              <input
                type="checkbox"
                name="smsEnabled"
                defaultChecked={status.sms.enabled}
                className="size-4 rounded border-line accent-[var(--brand)]"
              />
              Activer l&apos;envoi
            </label>
          </div>

          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="smsProvider" className={labelClass}>
                Fournisseur
              </label>
              <select
                id="smsProvider"
                name="smsProvider"
                defaultValue={status.sms.provider ?? "twilio"}
                className={inputClass}
              >
                <option value="twilio">Twilio</option>
                <option value="bulk">BulkSMS / autre (format Twilio)</option>
              </select>
            </div>
            <div>
              <label htmlFor="smsFrom" className={labelClass}>
                Numéro d&apos;expéditeur
              </label>
              <input
                id="smsFrom"
                name="smsFrom"
                defaultValue={status.sms.from ?? ""}
                placeholder="+242060000000"
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="smsSid" className={labelClass}>
                Identifiant (Account SID)
              </label>
              <input
                id="smsSid"
                name="smsSid"
                autoComplete="off"
                placeholder={
                  status.sms.accountSidSet ? "Déjà enregistré — laisser vide" : "AC…"
                }
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="smsToken" className={labelClass}>
                Clé secrète (Auth token)
              </label>
              <input
                id="smsToken"
                name="smsToken"
                type="password"
                autoComplete="new-password"
                placeholder={
                  status.sms.authTokenSet ? "Déjà enregistrée — laisser vide" : "••••••••"
                }
                className={inputClass}
              />
            </div>
          </div>
          <p className="mt-2 text-[11px] text-muted">
            Les identifiants sont stockés côté serveur et jamais renvoyés au
            navigateur. Chaque SMS reste facturé par le fournisseur.
          </p>
        </div>

        {/* ————————————————— Autres services ————————————————— */}
        <div className="rounded-xl border border-line bg-background/60 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted">
                Autres services API
              </p>
              <p className="mt-0.5 text-[11px] text-muted">
                Nom, URL et clé d&apos;un service à brancher (webhook, paiement,
                géolocalisation…).
              </p>
            </div>
            <button
              type="button"
              onClick={addRow}
              className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold text-foreground transition hover:border-brand hover:text-brand-dark"
            >
              + Ajouter un service
            </button>
          </div>

          {rows.length === 0 ? (
            <p className="mt-3 text-[11px] text-muted">Aucun service enregistré.</p>
          ) : (
            <ul className="mt-3 space-y-3">
              {rows.map((row) => (
                <li
                  key={row.id}
                  className="grid gap-2 rounded-lg border border-line bg-surface p-3 sm:grid-cols-[1fr_1.4fr_1fr_auto]"
                >
                  <input
                    name={`custom-${row.id}-name`}
                    defaultValue={row.name}
                    placeholder="Nom du service"
                    aria-label="Nom du service"
                    className={inputClass}
                  />
                  <input
                    name={`custom-${row.id}-url`}
                    defaultValue={row.url}
                    placeholder="https://…"
                    aria-label="URL du service"
                    className={inputClass}
                  />
                  <input
                    name={`custom-${row.id}-key`}
                    type="password"
                    autoComplete="new-password"
                    placeholder={row.keySet ? "Clé déjà enregistrée" : "Clé secrète"}
                    aria-label="Clé du service"
                    className={inputClass}
                  />
                  <button
                    type="button"
                    onClick={() => removeRow(row.id)}
                    aria-label={`Retirer ${row.name || "ce service"}`}
                    className="h-10 rounded-lg border border-line px-3 text-xs text-muted transition hover:border-accent-red hover:text-accent-red"
                  >
                    Retirer
                  </button>
                  {/* Identifiant transmis au serveur pour la ligne. */}
                  <input type="hidden" name="custom-order" value={row.id} />
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={pending}
            className="rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-dark disabled:opacity-60"
          >
            {pending ? "Enregistrement…" : "Enregistrer les clés"}
          </button>
          {state.error && (
            <p className="text-xs font-medium text-accent-red" role="alert">
              {state.error}
            </p>
          )}
          {state.ok && (
            <p className="text-xs font-medium text-brand-dark" role="status">
              {state.ok}
            </p>
          )}
        </div>
      </form>
    </section>
  );
}
