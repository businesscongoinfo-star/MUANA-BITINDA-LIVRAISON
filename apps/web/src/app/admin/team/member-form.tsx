"use client";

import { useActionState, useState } from "react";
import {
  ALL_PERMISSIONS,
  PERMISSION_LABELS,
  ROLE_DESCRIPTIONS,
  ROLE_LABELS,
  type Permission,
  type Role,
} from "@mb/shared";
import { STAFF_ROLE_OPTIONS } from "@/lib/roles";
import { CountryMultiSelect } from "@/components/country-select";
import type { Agency } from "@/lib/api";
import { submitMember, type FormState } from "./actions";

const initial: FormState = { error: null, ok: null };
const inputClass =
  "mt-1 h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-brand focus:ring-4 focus:ring-brand/15";

const ROLES: Role[] = STAFF_ROLE_OPTIONS;

export function MemberForm({ agencies }: { agencies: Agency[] }) {
  const [state, action, pending] = useActionState(submitMember, initial);
  const [role, setRole] = useState<Role>("AGENT");
  const [countries, setCountries] = useState<string[]>([]);
  const [permissions, setPermissions] = useState<string[]>([]);

  return (
    <form
      action={action}
      className="rounded-xl border border-line bg-surface p-5"
    >
      <h2 className="text-sm font-semibold">Ajouter un membre</h2>
      <p className="mt-1 text-xs text-muted">
        Un email, un rôle, et les pays sur lesquels la personne travaille.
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

      <div className="mt-3 space-y-3">
        <label className="block text-xs font-medium text-muted">
          Nom complet *
          <input name="fullName" required className={inputClass} />
        </label>
        <label className="block text-xs font-medium text-muted">
          Email *
          <input name="email" type="email" required className={inputClass} />
        </label>
        <label className="block text-xs font-medium text-muted">
          Téléphone
          <input
            name="phone"
            placeholder="+243 8xx xxx xxx"
            className={inputClass}
          />
        </label>

        <div>
          <p className="text-xs font-medium text-muted">Rôle *</p>
          <div className="mt-1 grid grid-cols-2 gap-1.5">
            {ROLES.map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => setRole(option)}
                className={`rounded-lg border px-2.5 py-2 text-left text-xs transition-colors ${
                  role === option
                    ? "border-brand bg-brand/10 text-brand-dark"
                    : "border-line text-muted hover:border-brand/40"
                }`}
              >
                <span className="block font-semibold">
                  {ROLE_LABELS[option]}
                </span>
              </button>
            ))}
          </div>
          <input type="hidden" name="role" value={role} />
          <p className="mt-1 text-[11px] text-muted">
            {ROLE_DESCRIPTIONS[role]}
          </p>
        </div>

        <label className="block text-xs font-medium text-muted">
          Agence de rattachement
          <select name="agencyId" className={inputClass}>
            <option value="">Aucune</option>
            {agencies.map((agency) => (
              <option key={agency.id} value={agency.id}>
                {agency.code} — {agency.city}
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
          />
        </div>

        <fieldset>
          <legend className="text-xs font-medium text-muted">
            Permissions supplémentaires
          </legend>
          <div className="mt-1 space-y-1">
            {ALL_PERMISSIONS.map((permission: Permission) => (
              <label
                key={permission}
                className="flex items-center gap-2 rounded-md px-1 py-1 text-xs text-muted hover:bg-black/[0.02]"
              >
                <input
                  type="checkbox"
                  name="permissions"
                  value={permission}
                  checked={permissions.includes(permission)}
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
              </label>
            ))}
          </div>
        </fieldset>
      </div>

      <button
        type="submit"
        disabled={pending}
        className="mt-4 w-full rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
      >
        {pending ? "Ajout…" : "Ajouter le membre"}
      </button>
    </form>
  );
}
