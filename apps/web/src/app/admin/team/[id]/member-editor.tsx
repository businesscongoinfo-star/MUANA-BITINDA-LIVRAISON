"use client";

import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import { useActionState, useState } from "react";
import {
  ALL_PERMISSIONS,
  PERMISSION_LABELS,
  ROLE_PERMISSIONS,
  type Role,
} from "@mb/shared";
import { STAFF_ROLE_OPTIONS } from "@/lib/roles";
import { CountryMultiSelect } from "@/components/country-select";
import type { Agency, TeamMember } from "@/lib/api";
import { saveMember, type FormState } from "../actions";
import { RoleSelect } from "../role-select";
import { keepForm } from "@/lib/keep-form";

const initial: FormState = { error: null, ok: null };
const ROLES: Role[] = STAFF_ROLE_OPTIONS;
const inputClass =
  "mt-1 h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-brand focus:ring-4 focus:ring-brand/15";

export function MemberEditor({
  member,
  agencies,
}: {
  member: TeamMember;
  agencies: Agency[];
}) {
  const text = useAdminText();
  const [state, action, pending] = useActionState(saveMember, initial);
  const [role, setRole] = useState<Role>(member.role);
  const [countries, setCountries] = useState<string[]>(member.countries);
  const [permissions, setPermissions] = useState<string[]>(member.permissions);
  const [active, setActive] = useState(member.isActive);

  const inherited = ROLE_PERMISSIONS[role] ?? [];

  return (
    <form
      action={action} onSubmit={keepForm(action)}
      className="rounded-xl border border-line bg-surface p-5"
    >
      <input type="hidden" name="id" value={member.id} />
      <h2 className="text-sm font-semibold">{text("team-[id]/role-pays-et-permissions")}</h2>
      <p className="mt-1 text-xs text-muted">
        L&apos;administrateur garde le contrôle : le rôle détermine les
        permissions héritées, les cases ajoutent des droits supplémentaires.
      </p>

      {state.error && (
        <p role="alert" className="mt-3 rounded-lg bg-rose-500/15 p-2 text-xs text-rose-300">
          {state.error}
        </p>
      )}
      {state.ok && (
        <p role="status" className="mt-3 rounded-lg bg-emerald-500/15 p-2 text-xs text-emerald-300">
          {state.ok}
        </p>
      )}

      <div className="mt-4 space-y-4">
        <RoleSelect
          name="role"
          value={role}
          onChange={setRole}
          roles={ROLES}
        />

        <label className="block text-xs font-medium text-muted">
          Agence de rattachement
          <select
            name="agencyId"
            defaultValue={member.agencyId ?? ""}
            className={inputClass}
          >
            <option value="">{text("team-[id]/aucune")}</option>
            {agencies.map((agency) => (
              <option key={agency.id} value={agency.id}>
                {agency.code} — {agency.city} ({agency.country})
              </option>
            ))}
          </select>
        </label>

        <div>
          <p className="text-xs font-medium text-muted">{text("settings/pays-de-travail")}</p>
          <CountryMultiSelect
            name="countries"
            value={countries}
            onChange={setCountries}
            placeholder={text("team-[id]/ajouter-un-pays")}
          />
        </div>

        <fieldset>
          <legend className="text-xs font-medium text-muted">
            {text("team-[id]/permissions-supplementaires")}
          </legend>
          <div className="mt-1 space-y-1">
            {ALL_PERMISSIONS.map((permission) => {
              const inheritedPermission = (inherited as string[]).includes(
                permission,
              );
              return (
                <label
                  key={permission}
                  className={`flex items-center gap-2 rounded-md px-1 py-1 text-xs ${
                    inheritedPermission ? "text-muted" : "text-muted"
                  }`}
                >
                  <input
                    type="checkbox"
                    name="permissions"
                    value={permission}
                    checked={
                      inheritedPermission || permissions.includes(permission)
                    }
                    disabled={inheritedPermission}
                    onChange={(event) =>
                      setPermissions((current) =>
                        event.target.checked
                          ? [...current, permission]
                          : current.filter((item) => item !== permission),
                      )
                    }
                    className="size-3.5 accent-[var(--brand)]"
                  />
                  {PERMISSION_LABELS[permission]}
                  {inheritedPermission && (
                    <span className="rounded bg-black/[0.04] px-1 text-xs">
                      {text("team-[id]/role-inherite")}
                    </span>
                  )}
                </label>
              );
            })}
          </div>
          <p className="mt-1 text-[13px] text-muted">
            {text("team-[id]/les-permissions-grisees-sont-heritees-du-role")}
          </p>
        </fieldset>

        <label className="flex items-center justify-between gap-3 rounded-lg border border-line px-3 py-2.5">
          <span>
            <span className="block text-xs font-medium">
              {active ? "Compte actif" : "Compte suspendu"}
            </span>
            <span className="block text-[13px] text-muted">
              {text("team-[id]/un-compte-suspendu-ne-peut-plus-se-connecter-n")}
            </span>
          </span>
          <input
            type="checkbox"
            name="isActive"
            value="true"
            checked={active}
            onChange={(event) => setActive(event.target.checked)}
            className="size-4 accent-[var(--brand)]"
          />
        </label>
      </div>

      <button
        type="submit"
        disabled={pending}
        className="mt-4 w-full rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold hover:bg-brand-dark disabled:opacity-50"
      >
        {pending ? "Enregistrement…" : "Enregistrer les modifications"}
      </button>
    </form>
  );
}
