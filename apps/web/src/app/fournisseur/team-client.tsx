"use client";

import { useActionState, useState } from "react";
import type { VendorTeamMember } from "@/lib/api";
import { EMPTY_ACTION_STATE } from "@/lib/action-state";
import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import {
  addVendorTeamMember,
  removeVendorTeamMember,
  updateVendorTeamMember,
} from "./actions";
import { PageHeader, button, ghost, input } from "./ui";

const ROLES = [
  { id: "MANAGER", key: "fournisseur/role-manager" as const },
  { id: "PREPARER", key: "fournisseur/role-preparer" as const },
  { id: "SUPPORT", key: "fournisseur/role-support" as const },
];

/** Une personne de l'équipe, avec ses droits. */
function TeamRow({ member }: { member: VendorTeamMember }) {
  const text = useAdminText();
  const [state, save, saving] = useActionState(updateVendorTeamMember, EMPTY_ACTION_STATE);
  const [removeState, remove, removing] = useActionState(removeVendorTeamMember, EMPTY_ACTION_STATE);
  const [confirm, setConfirm] = useState(false);

  return (
    <li className="border-b border-line px-3 py-3 last:border-b-0">
      <form action={save} className="grid gap-2 sm:grid-cols-[1fr_150px_auto] sm:items-end">
        <input type="hidden" name="id" value={member.id} />
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 text-[12px] font-medium text-slate-900">
            {member.fullName ?? member.memberId}
            {!member.active && (
              <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">
                désactivé
              </span>
            )}
          </p>
          <p className="truncate text-[11px] text-muted">
            {member.email ?? "—"}
            {member.note ? ` · ${member.note}` : ""}
          </p>
          <div className="mt-1 flex flex-wrap gap-3 text-[11px]">
            <label className="flex items-center gap-1.5">
              <input type="checkbox" name="canManageProducts" defaultChecked={member.canManageProducts} />
              {text("fournisseur/droit-produits")}
            </label>
            <label className="flex items-center gap-1.5">
              <input type="checkbox" name="canManageOrders" defaultChecked={member.canManageOrders} />
              {text("fournisseur/droit-commandes")}
            </label>
            <label className="flex items-center gap-1.5">
              <input type="checkbox" name="canManageSettings" defaultChecked={member.canManageSettings} />
              {text("fournisseur/droit-reglages")}
            </label>
          </div>
        </div>
        <label className="block">
          <span className="text-[11px] font-medium text-slate-600">{text("fournisseur/role")}</span>
          <select name="role" defaultValue={member.role} className={input}>
            {ROLES.map((role) => (
              <option key={role.id} value={role.id}>
                {text(role.key)}
              </option>
            ))}
          </select>
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <button type="submit" disabled={saving} className={button}>
            {text("fournisseur/enregistrer")}
          </button>
        </div>
        {state.error && <p className="sm:col-span-3 text-[11px] text-rose-700">{state.error}</p>}
        {state.ok && <p className="sm:col-span-3 text-[11px] text-emerald-800">{state.ok}</p>}
      </form>

      <div className="mt-2 flex items-center gap-2">
        {confirm ? (
          <>
            <form action={remove}>
              <input type="hidden" name="id" value={member.id} />
              <button
                type="submit"
                disabled={removing}
                className="rounded-lg bg-rose-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                Confirmer le retrait
              </button>
            </form>
            <button type="button" onClick={() => setConfirm(false)} className={ghost}>
              Annuler
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={() => setConfirm(true)}
            className="text-[11px] font-medium text-rose-700 hover:underline"
          >
            {text("fournisseur/equipe-retirer")}
          </button>
        )}
        {removeState.error && <p className="text-[11px] text-rose-700">{removeState.error}</p>}
      </div>
    </li>
  );
}

/**
 * Équipe de la boutique.
 *
 * On rattache une personne **déjà inscrite**, par son e-mail : le vendeur n'a
 * pas accès à l'annuaire du personnel, et l'on ne crée pas de compte dans le
 * dos de l'opérateur. Les droits sont bornés : un préparateur ne publie pas.
 */
export function TeamClient({ team }: { team: VendorTeamMember[] }) {
  const text = useAdminText();
  const [state, add, adding] = useActionState(addVendorTeamMember, EMPTY_ACTION_STATE);
  const [open, setOpen] = useState(false);

  return (
    <div className="space-y-3">
      <PageHeader
        title={text("fournisseur/equipe-titre")}
        description={text("fournisseur/equipe-texte")}
        action={
          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            className="rounded-lg bg-brand px-3 py-2 text-[11px] font-semibold text-white hover:bg-brand-dark"
          >
            + {text("fournisseur/equipe-ajouter")}
          </button>
        }
      />

      {open && (
        <form action={add} className="grid gap-2 rounded-xl border border-line bg-white p-3 sm:grid-cols-2">
          <label className="block">
            <span className="text-[11px] font-medium text-slate-600">
              {text("fournisseur/equipe-email")}
            </span>
            <input name="email" type="email" required className={input} />
          </label>
          <label className="block">
            <span className="text-[11px] font-medium text-slate-600">{text("fournisseur/role")}</span>
            <select name="role" defaultValue="PREPARER" className={input}>
              {ROLES.map((role) => (
                <option key={role.id} value={role.id}>
                  {text(role.key)}
                </option>
              ))}
            </select>
          </label>
          <div className="flex flex-wrap items-center gap-3 text-[11px] sm:col-span-2">
            <label className="flex items-center gap-1.5">
              <input type="checkbox" name="canManageProducts" defaultChecked />
              {text("fournisseur/droit-produits")}
            </label>
            <label className="flex items-center gap-1.5">
              <input type="checkbox" name="canManageOrders" defaultChecked />
              {text("fournisseur/droit-commandes")}
            </label>
            <label className="flex items-center gap-1.5">
              <input type="checkbox" name="canManageSettings" />
              {text("fournisseur/droit-reglages")}
            </label>
          </div>
          <div className="flex items-end">
            <button type="submit" disabled={adding} className={button}>
              {text("fournisseur/equipe-ajouter")}
            </button>
          </div>
          {state.error && <p className="sm:col-span-2 text-[11px] text-rose-700">{state.error}</p>}
          {state.ok && <p className="sm:col-span-2 text-[11px] text-emerald-800">{state.ok}</p>}
        </form>
      )}

      {team.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line bg-white px-4 py-10 text-center text-[11px] text-muted">
          {text("fournisseur/equipe-vide")}
        </p>
      ) : (
        <ul className="rounded-xl border border-line bg-white">
          {team.map((member) => (
            <TeamRow key={member.id} member={member} />
          ))}
        </ul>
      )}
    </div>
  );
}
