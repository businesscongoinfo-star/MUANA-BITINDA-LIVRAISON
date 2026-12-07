"use client";

import { useActionState, useState } from "react";
import {
  ALL_PERMISSIONS,
  PERMISSION_LABELS,
  ROLE_DESCRIPTIONS,
  ROLE_LABELS,
  ROLE_PERMISSIONS,
  type Role,
} from "@mb/shared";
import { STAFF_ROLE_OPTIONS } from "@/lib/roles";
import { CountryMultiSelect } from "@/components/country-select";
import type { Agency, TeamMember } from "@/lib/api";
import { saveMember, type FormState } from "../actions";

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
  const [state, action, pending] = useActionState(saveMember, initial);
  const [role, setRole] = useState<Role>(member.role);
  const [countries, setCountries] = useState<string[]>(member.countries);
  const [permissions, setPermissions] = useState<string[]>(member.permissions);
  const [active, setActive] = useState(member.isActive);

  const inherited = ROLE_PERMISSIONS[role] ?? [];

  return (
    <form
      action={action}
      className="rounded-xl border border-line bg-surface p-5"
    >
      <input type="hidden" name="id" value={member.id} />
      <h2 className="text-sm font-semibold">Rôle, pays et permissions</h2>
      <p className="mt-1 text-xs text-muted">
        L&apos;administrateur garde le contrôle : le rôle détermine les
        permissions héritées, les cases ajoutent des droits supplémentaires.
      </p>

      {state.error && (
        <p className="mt-3 rounded-lg bg-rose-50 p-2 text-xs text-rose-800">
          {state.error}
        </p>
      )}
      {state.ok && (
        <p className="mt-3 rounded-lg bg-emerald-50 p-2 text-xs text-emerald-800">
          {state.ok}
        </p>
      )}

      <div className="mt-4 space-y-4">
        <div>
          <p className="text-xs font-medium text-muted">Rôle</p>
          <div className="mt-1 grid gap-1.5 sm:grid-cols-2">
            {ROLES.map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => setRole(option)}
                className={`rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
                  role === option
                    ? "border-brand bg-brand/10 text-brand-dark"
                    : "border-line text-muted hover:border-brand/40"
                }`}
              >
                <span className="block font-semibold">
                  {ROLE_LABELS[option]}
                </span>
                <span className="block text-[10px] opacity-80">
                  {ROLE_DESCRIPTIONS[option]}
                </span>
              </button>
            ))}
          </div>
          <input type="hidden" name="role" value={role} />
        </div>

        <label className="block text-xs font-medium text-muted">
          Agence de rattachement
          <select
            name="agencyId"
            defaultValue={member.agencyId ?? ""}
            className={inputClass}
          >
            <option value="">Aucune</option>
            {agencies.map((agency) => (
              <option key={agency.id} value={agency.id}>
                {agency.code} — {agency.city} ({agency.country})
              </option>
            ))}
          </select>
        </label>

        <div>
          <p className="text-xs font-medium text-muted">Pays de travail</p>
          <CountryMultiSelect
            name="countries"
            value={countries}
            onChange={setCountries}
            placeholder="Ajouter un pays"
          />
        </div>

        <fieldset>
          <legend className="text-xs font-medium text-muted">
            Permissions supplémentaires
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
                    inheritedPermission ? "text-muted/70" : "text-muted"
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
                    <span className="rounded bg-black/[0.04] px-1 text-[10px]">
                      rôle
                    </span>
                  )}
                </label>
              );
            })}
          </div>
          <p className="mt-1 text-[11px] text-muted">
            Les permissions grisées sont héritées du rôle et ne peuvent pas être
            retirées individuellement.
          </p>
        </fieldset>

        <label className="flex items-center justify-between gap-3 rounded-lg border border-line px-3 py-2.5">
          <span>
            <span className="block text-xs font-medium">
              {active ? "Compte actif" : "Compte suspendu"}
            </span>
            <span className="block text-[11px] text-muted">
              Un compte suspendu ne peut plus se connecter ni recevoir de colis.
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
        className="mt-4 w-full rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
      >
        {pending ? "Enregistrement…" : "Enregistrer les modifications"}
      </button>
    </form>
  );
}
