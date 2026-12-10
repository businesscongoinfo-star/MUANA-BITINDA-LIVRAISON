"use client";

import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import { useActionState } from "react";
import type { Agency } from "@/lib/api";
import {
  closeAgency,
  deleteAgencyAction,
  reopenAgency,
  saveAgency,
  type ManageState,
} from "./manage-actions";

const initial: ManageState = { error: null, ok: null };
const inputClass =
  "mt-1 h-9 w-full rounded-lg border border-line bg-surface px-2.5 text-sm outline-none focus:border-brand focus:ring-4 focus:ring-brand/15";

/**
 * Carte de gestion d'une agence : renommer, fermer, rouvrir, supprimer.
 *
 * Trois gestes distincts, trois conséquences distinctes :
 *  - **enregistrer** corrige une fiche ;
 *  - **fermer** retire l'agence du réseau actif : elle reste dans cette liste,
 *    avec son historique et son responsable ;
 *  - **supprimer** efface la fiche pour de bon. Les colis qui la citent
 *    conservent son nom (gravé au moment de la suppression), et la suppression
 *    laisse une trace dans l'historique. C'est le geste à choisir pour une
 *    agence créée par erreur — pas pour un bureau qui ferme.
 */
export function AgencyManager({ agency }: { agency: Agency }) {
  const text = useAdminText();
  const [state, action, pending] = useActionState(saveAgency, initial);
  const [closeState, closeAction, closing] = useActionState(
    closeAgency,
    initial,
  );
  const [reopenState, reopenAction, reopening] = useActionState(
    reopenAgency,
    initial,
  );
  const [deleteState, deleteAction, deleting] = useActionState(
    deleteAgencyAction,
    initial,
  );

  return (
    <details className="mt-3 border-t border-line pt-3">
      <summary className="cursor-pointer text-xs font-medium text-brand hover:underline">
        {text("agencies/gerer-cette-agence")}
      </summary>

      <form action={action} className="mt-3 space-y-2">
        <input type="hidden" name="id" value={agency.id} />

        {state.error && (
          <p className="rounded-lg bg-rose-50 p-2 text-[11px] text-rose-800">
            {state.error}
          </p>
        )}
        {state.ok && (
          <p className="rounded-lg bg-emerald-50 p-2 text-[11px] text-emerald-800">
            {state.ok}
          </p>
        )}

        <label className="block text-[11px] font-medium text-muted">
          Nom de l&apos;agence
          <input
            name="name"
            defaultValue={agency.name}
            minLength={2}
            maxLength={120}
            className={inputClass}
          />
        </label>

        <div className="grid gap-2 sm:grid-cols-2">
          <label className="block text-[11px] font-medium text-muted">
            Ville
            <input name="city" defaultValue={agency.city} className={inputClass} />
          </label>
          <label className="block text-[11px] font-medium text-muted">
            Code pays
            <input
              name="country"
              defaultValue={agency.country}
              maxLength={2}
              className={`${inputClass} uppercase`}
            />
          </label>
        </div>

        <label className="block text-[11px] font-medium text-muted">
          Adresse
          <input
            name="address"
            defaultValue={agency.address ?? ""}
            className={inputClass}
          />
        </label>

        <label className="block text-[11px] font-medium text-muted">
          {text("agencies/telephone")}
          <input
            name="phone"
            defaultValue={agency.phone ?? ""}
            className={inputClass}
          />
        </label>

        <label className="flex items-center justify-between gap-3 rounded-lg border border-line px-2.5 py-2">
          <span className="text-[11px] text-muted">
            {agency.isActive ? "Agence ouverte" : text("agencies/agence-fermee")}
          </span>
          <select
            name="isActive"
            defaultValue={agency.isActive ? "true" : "false"}
            className="h-8 rounded-lg border border-line px-2 text-xs"
          >
            <option value="true">Ouverte</option>
            <option value="false">{text("agencies/fermee")}</option>
          </select>
        </label>

        <button
          type="submit"
          disabled={pending}
          className="rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
        >
          {pending ? "Enregistrement…" : "Enregistrer"}
        </button>
      </form>

      {agency.isActive && (
        <form
          action={closeAction}
          className="mt-3 rounded-lg border border-dashed border-rose-200 bg-rose-50/40 p-2.5"
        >
          <input type="hidden" name="id" value={agency.id} />
          <p className="text-[11px] leading-relaxed text-rose-800">
            Fermer l&apos;agence : plus aucun colis ne peut y être enregistré.
            Les expéditions déjà passées par elle restent lisibles.
          </p>
          {closeState.error && (
            <p className="mt-1 text-[11px] text-rose-800">{closeState.error}</p>
          )}
          {closeState.ok && (
            <p className="mt-1 text-[11px] text-emerald-800">{closeState.ok}</p>
          )}
          <button
            type="submit"
            disabled={closing}
            onClick={(event) => {
              if (
                !window.confirm(
                  `Fermer définitivement « ${agency.name} » ? Les colis déjà traités restent consultables.`,
                )
              ) {
                event.preventDefault();
              }
            }}
            className="mt-2 rounded-lg border border-rose-300 px-2.5 py-1 text-[11px] font-semibold text-rose-800 hover:bg-rose-100 disabled:opacity-50"
          >
            {closing ? "Fermeture…" : "Fermer l'agence"}
          </button>
        </form>
      )}

      {/* Suppression réelle : la fiche disparaît, les colis gardent son nom. */}
      <form
        action={deleteAction}
        className="mt-3 rounded-lg border border-rose-200 bg-rose-50/60 p-2.5"
      >
        <input type="hidden" name="id" value={agency.id} />
        {/* Le nom voyage avec la suppression : la carte disparaît, la
            confirmation s'affiche en bannière en haut de la liste. */}
        <input type="hidden" name="name" value={agency.name} />
        <p className="text-[11px] leading-relaxed text-rose-900">
          <span className="font-semibold">Supprimer l&apos;agence.</span> Elle
          quitte le réseau et disparaît de cette liste. Les colis déjà traités
          gardent son nom sur le suivi et les reçus, et la suppression est
          enregistrée dans l&apos;historique avec votre nom.
        </p>
        {deleteState.error && (
          <p className="mt-1 text-[11px] text-rose-800">{deleteState.error}</p>
        )}
        {deleteState.ok && (
          <p className="mt-1 text-[11px] text-emerald-800">{deleteState.ok}</p>
        )}
        {/* Une agence créée par erreur se supprime ; un bureau qui ferme se
            ferme. Le rappel évite le clic réflexe sur le bouton rouge. */}
        <p className="mt-1 text-[10px] leading-relaxed text-rose-700/80">
          Pour un bureau qui cesse son activité, préférez « Fermer » : la fiche,
          son responsable et l&apos;historique restent visibles.
        </p>
        <button
          type="submit"
          disabled={deleting}
          onClick={(event) => {
            if (
              !window.confirm(
                `Supprimer « ${agency.name} » ? La fiche disparaît pour de bon. Les colis passés par elle gardent son nom, et la suppression est tracée dans l'historique.`,
              )
            ) {
              event.preventDefault();
            }
          }}
          className="mt-2 rounded-lg bg-rose-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-800 disabled:opacity-50"
        >
          {deleting ? "Suppression…" : "Supprimer l'agence"}
        </button>
      </form>

      {/* Agence déjà fermée : on propose de la rouvrir, et on dit clairement
          qu'elle reste dans la liste — la suppression n'efface pas les colis
          passés par elle. */}
      {!agency.isActive && (
        <form
          action={reopenAction}
          className="mt-3 rounded-lg border border-dashed border-emerald-200 bg-emerald-50/40 p-2.5"
        >
          <input type="hidden" name="id" value={agency.id} />
          <p className="text-[11px] leading-relaxed text-emerald-900">
            Agence fermée : elle reste visible ici (les colis qui y sont passés
            la citent) mais n&apos;accepte plus de nouveaux envois.
          </p>
          {reopenState.error && (
            <p className="mt-1 text-[11px] text-rose-800">{reopenState.error}</p>
          )}
          {reopenState.ok && (
            <p className="mt-1 text-[11px] text-emerald-800">{reopenState.ok}</p>
          )}
          <button
            type="submit"
            disabled={reopening}
            className="mt-2 rounded-lg border border-emerald-300 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
          >
            {reopening ? text("agencies/reouverture") : "Rouvrir l'agence"}
          </button>
        </form>
      )}
    </details>
  );
}
