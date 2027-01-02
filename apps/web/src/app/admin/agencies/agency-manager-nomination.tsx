"use client";

import { useActionState, useState } from "react";
import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import { nominateAgencyManagerAction as nominateAgencyManager, type ManageState } from "./manage-actions";

type Member = { id: string; fullName: string; email: string };

/**
 * Nommer le responsable d'une agence **déjà ouverte**.
 *
 * Deux chemins, parce que les deux arrivent réellement :
 *
 *  - **rattacher un agent déjà enregistré** — le cas courant. Le responsable
 *    travaille déjà dans l'entreprise ; créer un second compte pour lui
 *    multiplierait les accès et les mots de passe perdus.
 *  - **nommer une nouvelle personne** — un compte est créé, et le mot de passe
 *    initial n'est affiché **qu'une fois** : il faut le noter tout de suite.
 *
 * Le retrait est un simple bouton : la personne garde son compte, elle perd
 * seulement la fonction sur ce dépôt.
 */
export function AgencyManagerNomination({
  agencyId,
  agencyName,
  manager,
  candidates,
  canManage,
}: {
  /** Nommer quelqu'un donne des droits : super administrateur seul. */
  canManage: boolean;
  agencyId: string;
  agencyName: string;
  manager: { id: string; fullName: string; email: string | null } | null;
  candidates: Member[];
}) {
  const text = useAdminText();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"existing" | "new">("existing");
  const [state, formAction, pending] = useActionState<ManageState, FormData>(
    nominateAgencyManager,
    { error: null, ok: null },
  );

  if (!canManage) {
    return manager ? (
      <p className="mt-3 rounded-lg border border-line bg-background px-3 py-2 text-[13px] text-muted">
        Responsable : <span className="font-medium text-foreground">{manager.fullName}</span>
      </p>
    ) : null;
  }

  // Un responsable déjà nommé : on n'affiche que le retrait, sans encombrer.
  if (manager && !open) {
    return (
      <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg border border-line bg-background px-3 py-2 text-[13px]">
        <span className="text-muted">
          Responsable :{" "}
          <span className="font-medium text-foreground">{manager.fullName}</span>
          {manager.email ? ` · ${manager.email}` : ""}
        </span>
        <button
          type="button"
          onClick={() => {
            setOpen(true);
            setMode("existing");
          }}
          className="ml-auto font-medium text-brand hover:underline"
        >
          Changer
        </button>
        <form action={formAction}>
          <input type="hidden" name="id" value={agencyId} />
          <input type="hidden" name="revoke" value="1" />
          <input type="hidden" name="userId" value={manager.id} />
          <button
            type="submit"
            className="text-muted underline-offset-2 hover:text-red-700 hover:underline"
          >{text("agencies/retirer-fonction")}</button>
        </form>
        {state.error && <p role="alert" className="w-full text-red-700">{state.error}</p>}
        {state.ok && <p role="status" className="w-full text-emerald-300">{state.ok}</p>}
      </div>
    );
  }

  if (!open) {
    return (
      <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/15 px-3 py-2 text-[13px] text-amber-200">
        <span>
          Aucun responsable : personne ne peut enregistrer de colis dans «{" "}
          {agencyName} ».
        </span>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="ml-auto font-semibold underline underline-offset-2"
        >
          Nommer un responsable
        </button>
      </div>
    );
  }

  return (
    <div className="mt-3 rounded-lg border border-line bg-background p-3">
      <div className="flex items-center justify-between">
        <p className="text-[13px] font-semibold">Responsable de « {agencyName} »</p>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="text-[13px] text-muted hover:text-foreground"
        >{text("faq/fermer")}</button>
      </div>

      <div className="mt-2 flex overflow-hidden rounded-lg border border-line text-[13px] font-medium">
        <button
          type="button"
          onClick={() => setMode("existing")}
          className={`px-3 py-1.5 ${
            mode === "existing" ? "bg-brand" : "bg-surface"
          }`}
        >{text("agencies/agent-deja")}</button>
        <button
          type="button"
          onClick={() => setMode("new")}
          className={`border-l border-line px-3 py-1.5 ${
            mode === "new" ? "bg-brand" : "bg-surface"
          }`}
        >
          Nouvelle personne
        </button>
      </div>

      <form action={formAction} className="mt-2 space-y-2">
        <input type="hidden" name="id" value={agencyId} />

        {mode === "existing" ? (
          <label className="block text-[13px] font-medium text-muted">
            Membre de l’équipe
            {candidates.length === 0 ? (
              <p className="mt-1 text-amber-300">{text("agencies/aucun-agent")}</p>
            ) : (
              <select
                name="userId"
                required
                className="mt-1 h-9 w-full rounded-lg border border-line bg-surface px-2 text-sm"
              >
                <option value="">{text("agencies/choisir-point")}</option>
                {candidates.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.fullName} — {member.email}
                  </option>
                ))}
              </select>
            )}
          </label>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="block text-[13px] font-medium text-muted">{text("agencies/nom-complet")}<input
                name="fullName"
                required
                className="mt-1 h-9 w-full rounded-lg border border-line bg-surface px-2 text-sm"
              />
            </label>
            <label className="block text-[13px] font-medium text-muted">{text("agencies/adresse-e-mail")}<input
                name="email"
                type="email"
                required
                className="mt-1 h-9 w-full rounded-lg border border-line bg-surface px-2 text-sm"
              />
            </label>
            <label className="block text-[13px] font-medium text-muted">{text("agencies/telephone-facultatif")}<input
                name="phone"
                className="mt-1 h-9 w-full rounded-lg border border-line bg-surface px-2 text-sm"
              />
            </label>
            <label className="block text-[13px] font-medium text-muted">{text("agencies/mot-de-passe-sinon")}<input
                name="password"
                type="text"
                className="mt-1 h-9 w-full rounded-lg border border-line bg-surface px-2 text-sm"
              />
            </label>
          </div>
        )}

        <button
          type="submit"
          disabled={pending}
          className="rounded-lg bg-brand px-3 py-1.5 text-[13px] font-semibold hover:bg-brand-dark disabled:opacity-50"
        >
          {pending ? "Enregistrement…" : "Nommer"}
        </button>

        {state.error && (
          <p role="alert" className="text-[13px] text-red-700">{state.error}</p>
        )}
        {state.ok && (
          <p role="status" className="text-[13px] text-emerald-300">{state.ok}</p>
        )}
      </form>
    </div>
  );
}
