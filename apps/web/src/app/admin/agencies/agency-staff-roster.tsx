"use client";

import { useActionState, useState } from "react";
import {
  assignAgencyStaffAction as assignStaff,
  type ManageState,
} from "./manage-actions";

type Member = { id: string; fullName: string; email: string };

/**
 * Effectif d'un dépôt : qui y travaille, et comment en ajouter.
 *
 * La page parlait des responsables, jamais des agents. Un dépôt pouvait donc
 * rester ouvert sans personne pour y enregistrer un colis, et rattacher un
 * agent existant obligeait à passer par la fiche Équipe, chercher la personne
 * puis choisir l'agence dans une liste de toutes les villes du réseau.
 *
 * Ici le sens est inversé : on part du dépôt et l'on choisit qui l'on y
 * affecte. Retirer quelqu'un le laisse dans l'équipe, sans affectation — rien
 * n'est supprimé.
 */
export function AgencyStaffRoster({
  agencyId,
  agencyName,
  staff,
  candidates,
}: {
  agencyId: string;
  agencyName: string;
  staff: {
    id: string;
    fullName: string;
    email: string;
    role: string;
    isManager: boolean;
    isActive: boolean;
  }[];
  candidates: Member[];
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<ManageState, FormData>(
    assignStaff,
    { error: null, ok: null },
  );

  const active = staff.filter((member) => member.isActive);

  return (
    <div className="mt-3 rounded-lg border border-line bg-background px-3 py-2">
      <div className="flex flex-wrap items-center gap-2 text-[11px]">
        <span className="font-medium text-foreground">
          Effectif : {active.length}
        </span>
        <span className="text-muted">
          {active.length === 0
            ? "— personne ne peut enregistrer de colis dans ce dépôt"
            : active.length === 1
              ? "agent actif"
              : "agents actifs"}
        </span>
        {staff.length > active.length && (
          <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-slate-600">
            {staff.length - active.length} désactivé
            {staff.length - active.length > 1 ? "s" : ""}
          </span>
        )}
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          className="ml-auto font-medium text-brand hover:underline"
        >
          {open ? "Fermer" : "Affecter un agent"}
        </button>
      </div>

      {active.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px]">
          {active.map((member) => (
            <li key={member.id} className="flex items-center gap-1">
              <span className="text-foreground">{member.fullName}</span>
              {member.isManager && (
                <span className="rounded bg-brand/10 px-1 text-[10px] font-medium text-brand-dark">
                  responsable
                </span>
              )}
              <form action={formAction}>
                <input type="hidden" name="agencyId" value={agencyId} />
                <input type="hidden" name="userId" value={member.id} />
                <input type="hidden" name="detach" value="1" />
                <button
                  type="submit"
                  disabled={pending}
                  title={`Retirer ${member.fullName} de ${agencyName} (la fiche reste dans l'équipe)`}
                  className="text-muted hover:text-red-700 disabled:opacity-50"
                >
                  ×
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}

      {open && (
        <form action={formAction} className="mt-2 space-y-2 border-t border-line pt-2">
          <input type="hidden" name="agencyId" value={agencyId} />
          {candidates.length === 0 ? (
            <p className="text-[11px] text-muted">
              Aucun membre sans affectation. Les agents déjà rattachés à un
              autre dépôt ne sont pas proposés : les déplacer viderait le dépôt
              d&apos;origine. Pour en créer un, utilisez{" "}
              <span className="font-medium">Équipe</span>.
            </p>
          ) : (
            <>
              <label className="block text-[11px] font-medium text-muted">
                Agent à rattacher
                <select
                  name="userId"
                  required
                  defaultValue=""
                  className="mt-1 h-9 w-full rounded-lg border border-line bg-surface px-2 text-xs outline-none focus:border-brand focus:ring-2 focus:ring-brand/25"
                >
                  <option value="">— Choisir un membre —</option>
                  {candidates.map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.fullName} · {member.email}
                    </option>
                  ))}
                </select>
              </label>
              <p className="text-[11px] text-muted">
                Il conserve son rôle et ses permissions ; il voit désormais les
                colis enregistrés dans ce dépôt.
              </p>
              <button
                type="submit"
                disabled={pending}
                className="rounded-lg bg-brand px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-dark disabled:opacity-60"
              >
                {pending ? "Affectation…" : "Rattacher à ce dépôt"}
              </button>
            </>
          )}
          {state.error && <p className="text-[11px] text-red-700">{state.error}</p>}
          {state.ok && <p className="text-[11px] text-emerald-700">{state.ok}</p>}
        </form>
      )}
    </div>
  );
}
