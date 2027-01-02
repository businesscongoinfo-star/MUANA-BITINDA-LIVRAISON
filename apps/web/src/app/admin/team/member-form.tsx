"use client";

import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import { useActionState, useState } from "react";
import {
  ALL_PERMISSIONS,
  PERMISSION_LABELS,
  type Permission,
  type Role,
} from "@mb/shared";
import { STAFF_ROLE_OPTIONS } from "@/lib/roles";
import { CountryMultiSelect } from "@/components/country-select";
import type { Agency } from "@/lib/api";
import { submitMember, type FormState } from "./actions";
import { RoleSelect } from "./role-select";
import { keepForm } from "@/lib/keep-form";

const initial: FormState = { error: null, ok: null };
const inputClass =
  "mt-1 h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-brand focus:ring-4 focus:ring-brand/15";

/** Le responsable moto se nomme dans « Pays et responsables », avec son secteur. */
const ROLES: Role[] = STAFF_ROLE_OPTIONS.filter((role) => role !== "MOTO_MANAGER");

export function MemberForm({ agencies }: { agencies: Agency[] }) {
  const text = useAdminText();
  const [state, action, pending] = useActionState(submitMember, initial);
  const [role, setRole] = useState<Role>("AGENT");
  const [countries, setCountries] = useState<string[]>([]);
  const [permissions, setPermissions] = useState<string[]>([]);
  // Une création réussie repart d'un formulaire vide ; un refus garde la saisie.
  const [seen, setSeen] = useState(state);
  const [round, setRound] = useState(0);
  if (seen !== state) {
    setSeen(state);
    if (state.ok) {
      setRole("AGENT");
      setCountries([]);
      setPermissions([]);
      setRound(round + 1);
    }
  }

  return (
    <form
      key={round}
      action={action} onSubmit={keepForm(action)}
      className="rounded-xl border border-line bg-surface p-5"
    >
      <h2 className="text-sm font-semibold">{text("team/ajouter-un-membre")}</h2>
      <p className="mt-1 text-xs text-muted">
        {text("team/un-email-un-role-et-les-pays-sur-lesquels-la-p")}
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
          {text("team/telephone")}
          <input
            name="phone"
            placeholder="+243 8xx xxx xxx"
            className={inputClass}
          />
        </label>

        <RoleSelect
          name="role"
          value={role}
          onChange={setRole}
          roles={ROLES}
          label={text("team/role")}
          required
        />

        <label className="block text-xs font-medium text-muted">
          Service (agence de rattachement)
          <select name="agencyId" className={inputClass}>
            <option value="">{text("team/aucun-ne-verra-que-ses-propres-saisies")}</option>
            {agencies.map((agency) => (
              <option key={agency.id} value={agency.id}>
                {agency.country} · {agency.code} — {agency.city} ({agency.name})
              </option>
            ))}
          </select>
          <span className="mt-1 block text-[13px] font-normal text-muted">
            Le colis enregistré par ce membre est visible par les agents de ce
            service et par le bureau de destination. Sans rattachement, il ne
            voit que les colis qu&apos;il a saisis lui-même.
          </span>
        </label>

        <div>
          <p className="text-xs font-medium text-muted">{text("settings/pays-de-travail")}</p>
          <CountryMultiSelect
            name="countries"
            value={countries}
            onChange={setCountries}
          />
        </div>

        <fieldset>
          <legend className="text-xs font-medium text-muted">
            {text("team/permissions-supplementaires")}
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
        className="mt-4 w-full rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold hover:bg-brand-dark disabled:opacity-50"
      >
        {pending ? "Ajout…" : "Ajouter le membre"}
      </button>
    </form>
  );
}
