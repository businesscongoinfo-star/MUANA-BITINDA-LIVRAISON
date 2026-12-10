"use client";

import { useActionState } from "react";
import { EMPTY_ACTION_STATE } from "@/lib/action-state";
import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import type { ShopStaff, TeamMemberOption } from "@/lib/api";
import { addShopStaff, removeShopStaff, updateShopStaff } from "./actions";

const input =
  "mt-1 w-full rounded-lg border border-line bg-surface px-2.5 py-2 text-xs outline-none focus:border-brand focus:ring-2 focus:ring-brand/25";

const ROLES = [
  { value: "MANAGER", key: "boutique/equipe-role-manager" },
  { value: "PREPARER", key: "boutique/equipe-role-preparer" },
  { value: "SUPPORT", key: "boutique/equipe-role-support" },
] as const;

/**
 * Équipe de la boutique.
 *
 * On ne crée pas de compte ici : un compte se crée dans « Équipe », qui gère
 * Firebase et les rôles. Cet écran accorde un **droit boutique** sur un compte
 * existant — publier des articles, traiter des commandes, régler la boutique.
 *
 * Séparer les deux évite un second annuaire de personnes, avec deux mots de
 * passe à désactiver le jour d'un départ.
 */
export function ShopStaffPanel({
  staff,
  members,
}: {
  staff: ShopStaff[];
  members: TeamMemberOption[];
}) {
  const text = useAdminText();
  const [state, add, adding] = useActionState(addShopStaff, EMPTY_ACTION_STATE);

  const byId = new Map(members.map((member) => [member.id, member]));
  const available = members.filter(
    (member) => !staff.some((entry) => entry.memberId === member.id),
  );

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-sm font-semibold">{text("boutique/equipe-titre")}</h2>
        <p className="mt-1 max-w-2xl text-[11px] leading-relaxed text-muted">
          {text("boutique/equipe-sous-titre")}
        </p>
      </div>

      <form
        action={add}
        className="grid gap-3 rounded-xl border border-line bg-surface p-4 sm:grid-cols-2"
      >
        <label className="block">
          <span className="text-[11px] font-medium text-muted">
            {text("boutique/equipe-membre")}
          </span>
          <select name="memberId" required className={input} defaultValue="">
            <option value="" disabled>
              —
            </option>
            {available.map((member) => (
              <option key={member.id} value={member.id}>
                {member.fullName}
                {member.email ? ` · ${member.email}` : ""}
              </option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="text-[11px] font-medium text-muted">{text("boutique/equipe-role")}</span>
          <select name="role" className={input} defaultValue="PREPARER">
            {ROLES.map((role) => (
              <option key={role.value} value={role.value}>
                {text(role.key)}
              </option>
            ))}
          </select>
        </label>

        <fieldset className="sm:col-span-2">
          <legend className="text-[11px] font-medium text-muted">
            {text("boutique/equipe-acces")}
          </legend>
          <div className="mt-1 flex flex-wrap gap-4 text-[11px]">
            <label className="flex items-center gap-1.5">
              <input type="checkbox" name="canManageProducts" defaultChecked />
              {text("boutique/equipe-articles")}
            </label>
            <label className="flex items-center gap-1.5">
              <input type="checkbox" name="canManageOrders" defaultChecked />
              {text("boutique/equipe-commandes")}
            </label>
            <label className="flex items-center gap-1.5">
              <input type="checkbox" name="canManageSettings" />
              {text("boutique/equipe-reglages")}
            </label>
          </div>
        </fieldset>

        <label className="block sm:col-span-2">
          <span className="text-[11px] font-medium text-muted">{text("boutique/equipe-note")}</span>
          <input name="note" className={input} />
        </label>

        {state.error && (
          <p className="sm:col-span-2 text-[11px] text-rose-700">{state.error}</p>
        )}

        <div className="sm:col-span-2">
          <button
            type="submit"
            disabled={adding || available.length === 0}
            className="rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
          >
            {text("boutique/equipe-ajouter")}
          </button>
        </div>
      </form>

      {staff.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line bg-surface p-6 text-center text-xs text-muted">
          {text("boutique/equipe-aucun")}
        </p>
      ) : (
        <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
          {staff.map((entry) => (
            <StaffRow
              key={entry.id}
              entry={entry}
              name={byId.get(entry.memberId)?.fullName ?? entry.memberId}
              email={byId.get(entry.memberId)?.email ?? null}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function StaffRow({
  entry,
  name,
  email,
}: {
  entry: ShopStaff;
  name: string;
  email: string | null;
}) {
  const text = useAdminText();
  const [state, save, saving] = useActionState(updateShopStaff, EMPTY_ACTION_STATE);
  const [, remove, removing] = useActionState(removeShopStaff, EMPTY_ACTION_STATE);

  return (
    <li className="p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold">{name}</p>
          {email && <p className="text-[11px] text-muted">{email}</p>}
          {entry.note && <p className="mt-1 text-[11px] italic text-muted">{entry.note}</p>}
        </div>
        <span
          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ring-inset ${
            entry.active
              ? "bg-emerald-50 text-emerald-700 ring-emerald-200"
              : "bg-slate-100 text-slate-600 ring-slate-200"
          }`}
        >
          {entry.active ? text("boutique/equipe-actif") : text("boutique/equipe-inactif")}
        </span>
      </div>

      <form action={save} className="mt-3 flex flex-wrap items-end gap-3">
        <input type="hidden" name="id" value={entry.id} />
        <label className="block">
          <span className="text-[10px] font-medium text-muted">{text("boutique/equipe-role")}</span>
          <select name="role" defaultValue={entry.role} className={input}>
            {ROLES.map((role) => (
              <option key={role.value} value={role.value}>
                {text(role.key)}
              </option>
            ))}
          </select>
        </label>

        <div className="flex flex-wrap gap-3 text-[11px]">
          <label className="flex items-center gap-1.5">
            <input
              type="checkbox"
              name="canManageProducts"
              defaultChecked={entry.canManageProducts}
            />
            {text("boutique/equipe-articles")}
          </label>
          <label className="flex items-center gap-1.5">
            <input type="checkbox" name="canManageOrders" defaultChecked={entry.canManageOrders} />
            {text("boutique/equipe-commandes")}
          </label>
          <label className="flex items-center gap-1.5">
            <input
              type="checkbox"
              name="canManageSettings"
              defaultChecked={entry.canManageSettings}
            />
            {text("boutique/equipe-reglages")}
          </label>
        </div>

        <label className="flex items-center gap-1.5 text-[11px]">
          <input type="hidden" name="active" value="false" />
          <input
            type="checkbox"
            name="active"
            value="true"
            defaultChecked={entry.active}
          />
          {text("boutique/equipe-actif")}
        </label>

        <button
          type="submit"
          disabled={saving}
          className="rounded-lg bg-brand px-3 py-2 text-[11px] font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
        >
          {text("boutique/enregistrer")}
        </button>
        {state.error && <p className="basis-full text-[11px] text-rose-700">{state.error}</p>}
      </form>

      <form action={remove} className="mt-2">
        <input type="hidden" name="id" value={entry.id} />
        <button
          type="submit"
          disabled={removing}
          className="text-[11px] text-rose-700 underline-offset-2 hover:underline disabled:opacity-50"
        >
          {text("boutique/equipe-retirer")}
        </button>
      </form>
    </li>
  );
}
