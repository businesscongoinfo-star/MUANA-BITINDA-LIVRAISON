"use client";

import { useActionState, useState } from "react";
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
}: {
  agencyId: string;
  agencyName: string;
  manager: { id: string; fullName: string; email: string | null } | null;
  candidates: Member[];
}) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"existing" | "new">("existing");
  const [state, formAction, pending] = useActionState<ManageState, FormData>(
    nominateAgencyManager,
    { error: null, ok: null },
  );

  // Un responsable déjà nommé : on n'affiche que le retrait, sans encombrer.
  if (manager && !open) {
    return (
      <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg border border-line bg-background px-3 py-2 text-[11px]">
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
          >
            Retirer la fonction
          </button>
        </form>
        {state.error && <p className="w-full text-red-700">{state.error}</p>}
        {state.ok && <p className="w-full text-emerald-700">{state.ok}</p>}
      </div>
    );
  }

  if (!open) {
    return (
      <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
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
        <p className="text-[11px] font-semibold">Responsable de « {agencyName} »</p>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="text-[11px] text-muted hover:text-foreground"
        >
          Fermer
        </button>
      </div>

      <div className="mt-2 flex overflow-hidden rounded-lg border border-line text-[11px] font-medium">
        <button
          type="button"
          onClick={() => setMode("existing")}
          className={`px-3 py-1.5 ${
            mode === "existing" ? "bg-brand text-white" : "bg-surface"
          }`}
        >
          Agent déjà enregistré
        </button>
        <button
          type="button"
          onClick={() => setMode("new")}
          className={`border-l border-line px-3 py-1.5 ${
            mode === "new" ? "bg-brand text-white" : "bg-surface"
          }`}
        >
          Nouvelle personne
        </button>
      </div>

      <form action={formAction} className="mt-2 space-y-2">
        <input type="hidden" name="id" value={agencyId} />

        {mode === "existing" ? (
          <label className="block text-[11px] font-medium text-muted">
            Membre de l’équipe
            {candidates.length === 0 ? (
              <p className="mt-1 text-amber-800">
                Aucun agent disponible sans affectation : utilisez « Nouvelle
                personne ».
              </p>
            ) : (
              <select
                name="userId"
                required
                className="mt-1 h-9 w-full rounded-lg border border-line bg-surface px-2 text-sm"
              >
                <option value="">Choisir…</option>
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
            <label className="block text-[11px] font-medium text-muted">
              Nom complet
              <input
                name="fullName"
                required
                className="mt-1 h-9 w-full rounded-lg border border-line bg-surface px-2 text-sm"
              />
            </label>
            <label className="block text-[11px] font-medium text-muted">
              Adresse e-mail
              <input
                name="email"
                type="email"
                required
                className="mt-1 h-9 w-full rounded-lg border border-line bg-surface px-2 text-sm"
              />
            </label>
            <label className="block text-[11px] font-medium text-muted">
              Téléphone (facultatif)
              <input
                name="phone"
                className="mt-1 h-9 w-full rounded-lg border border-line bg-surface px-2 text-sm"
              />
            </label>
            <label className="block text-[11px] font-medium text-muted">
              Mot de passe initial (sinon généré)
              <input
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
          className="rounded-lg bg-brand px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
        >
          {pending ? "Enregistrement…" : "Nommer"}
        </button>

        {state.error && (
          <p className="text-[11px] text-red-700">{state.error}</p>
        )}
        {state.ok && (
          <p className="text-[11px] text-emerald-700">{state.ok}</p>
        )}
      </form>
    </div>
  );
}
