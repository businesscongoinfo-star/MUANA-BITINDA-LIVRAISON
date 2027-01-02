"use client";

import { useActionState, useState } from "react";
import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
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
  const text = useAdminText();
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<ManageState, FormData>(
    assignStaff,
    { error: null, ok: null },
  );

  const active = staff.filter((member) => member.isActive);

  return (
    <div className="mt-3 rounded-lg border border-line bg-background px-3 py-2">
      <div className="flex flex-wrap items-center gap-2 text-[13px]">
        <span className="font-medium text-foreground">
          Effectif : {active.length}
        </span>
        <span className="text-muted">
          {active.length === 0
            ? text("agencies/personne-ne-peut")
            : active.length === 1
              ? text("agencies/agent-actif")
              : text("agencies/agents-actifs")}
        </span>
        {staff.length > active.length && (
          <span className="rounded-full bg-surface-2 px-1.5 py-0.5 text-muted">
            {staff.length - active.length}{" "}
            {text(
              staff.length - active.length > 1
                ? "agencies/desactives"
                : "agencies/desactive",
            )}
          </span>
        )}
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          className="ml-auto font-medium text-brand hover:underline"
        >
          {open ? text("faq/fermer") : text("agencies/affecter-agent")}
        </button>
      </div>

      {active.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[13px]">
          {active.map((member) => (
            <li key={member.id} className="flex items-center gap-1">
              <span className="text-foreground">{member.fullName}</span>
              {member.isManager && (
                <span className="rounded bg-brand/10 px-1 text-xs font-medium text-brand-dark">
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
                  title={text("agencies/retirer-agent").replace("{name}", member.fullName).replace("{agency}", agencyName)}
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
            <p className="text-[13px] text-muted">
              Aucun membre sans affectation. Les agents déjà rattachés à un
              autre dépôt ne sont pas proposés : les déplacer viderait le dépôt
              d&apos;origine. Pour en créer un, utilisez{" "}
              <span className="font-medium">{text("agencies/equipe")}</span>.
            </p>
          ) : (
            <>
              <label className="block text-[13px] font-medium text-muted">{text("agencies/agent-a-rattacher")}<select
                  name="userId"
                  required
                  defaultValue=""
                  className="mt-1 h-9 w-full rounded-lg border border-line bg-surface px-2 text-xs outline-none focus:border-brand focus:ring-2 focus:ring-brand/25"
                >
                  <option value="">{text("agencies/choisir-membre")}</option>
                  {candidates.map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.fullName} · {member.email}
                    </option>
                  ))}
                </select>
              </label>
              <p className="text-[13px] text-muted">{text("agencies/il-conserve")}</p>
              <button
                type="submit"
                disabled={pending}
                className="rounded-lg bg-brand px-3 py-1.5 text-xs font-medium hover:bg-brand-dark disabled:opacity-60"
              >
                {pending ? text("agencies/affectation-encours") : text("agencies/rattacher-depot")}
              </button>
            </>
          )}
          {state.error && <p role="alert" className="text-[13px] text-red-700">{state.error}</p>}
          {state.ok && <p role="status" className="text-[13px] text-emerald-300">{state.ok}</p>}
        </form>
      )}
    </div>
  );
}
