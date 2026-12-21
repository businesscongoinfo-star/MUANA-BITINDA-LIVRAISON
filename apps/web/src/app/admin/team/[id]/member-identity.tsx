"use client";

import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import { useActionState } from "react";
import Link from "next/link";
import type { TeamMember } from "@/lib/api";
import {
  removeMember,
  saveMemberIdentity,
  setMemberActive,
  type FormState,
} from "../actions";

const initial: FormState = { error: null, ok: null };
const inputClass =
  "mt-1 h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-brand focus:ring-4 focus:ring-brand/15";

/**
 * Identité et statut du membre.
 *
 * Trois gestes distincts, volontairement séparés :
 *  - **corriger** l'identité (nom, e-mail de connexion, téléphone) ;
 *  - **suspendre** ou **réactiver** l'accès (réversible) ;
 *  - **retirer** de l'équipe (suspension + plus aucun pays de travail, mais
 *    l'historique des colis reste attaché au nom).
 *
 * Le retrait n'efface rien : un colis traité par quelqu'un doit garder la trace
 * de qui l'a traité. C'est écrit dans l'interface pour que personne ne
 * s'attende à un effacement.
 */
export function MemberIdentity({ member }: { member: TeamMember }) {
  const text = useAdminText();
  const [state, action, pending] = useActionState(saveMemberIdentity, initial);
  const [statusState, statusAction, statusPending] = useActionState(
    setMemberActive,
    initial,
  );
  const [removeState, removeAction, removePending] = useActionState(
    removeMember,
    initial,
  );

  return (
    <div className="space-y-4">
      <form
        action={action}
        className="rounded-xl border border-line bg-surface p-5"
      >
        <input type="hidden" name="id" value={member.id} />
        <h2 className="text-sm font-semibold">{text("team-[id]/identite")}</h2>
        <p className="mt-1 text-xs text-muted">
          L&apos;e-mail est l&apos;identifiant de connexion : le changer change
          la façon dont le membre se connecte.
        </p>

        {state.error && (
          <p className="mt-3 rounded-lg bg-rose-500/15 p-2 text-xs text-rose-300">
            {state.error}
          </p>
        )}
        {state.ok && (
          <p className="mt-3 rounded-lg bg-emerald-500/15 p-2 text-xs text-emerald-300">
            {state.ok}
          </p>
        )}

        <div className="mt-3 space-y-3">
          <label className="block text-xs font-medium text-muted">
            Nom complet
            <input
              name="fullName"
              defaultValue={member.fullName}
              minLength={2}
              maxLength={120}
              className={inputClass}
              required
            />
          </label>
          <label className="block text-xs font-medium text-muted">
            E-mail (identifiant de connexion)
            <input
              name="email"
              type="email"
              defaultValue={member.email}
              maxLength={160}
              className={inputClass}
              required
            />
          </label>
          <label className="block text-xs font-medium text-muted">
            {text("team-[id]/telephone")}
            <input
              name="phone"
              defaultValue={member.phone ?? ""}
              maxLength={32}
              className={inputClass}
            />
          </label>
        </div>

        <button
          type="submit"
          disabled={pending}
          className="mt-3 rounded-lg bg-brand px-3 py-2 text-xs font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
        >
          {pending ? "Enregistrement…" : text("team-[id]/enregistrer-l-identite")}
        </button>
      </form>

      <section className="rounded-xl border border-line bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">{text("team-[id]/acces-au-compte")}</h2>
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
              member.isActive
                ? "bg-emerald-500/15 text-emerald-300"
                : member.countries.length === 0
                  ? "bg-rose-500/15 text-rose-300"
                  : "bg-surface-2 text-muted"
            }`}
          >
            {member.isActive
              ? "Actif"
              : member.countries.length === 0
                ? text("team-[id]/retire-de-l-equipe")
                : "Suspendu"}
          </span>
        </div>
        <p className="mt-1 text-xs text-muted">
          {member.isActive
            ? "Le membre peut se connecter et recevoir des colis."
            : member.countries.length === 0
              ? text("team-[id]/le-membre-a-ete-retire-il-ne-peut-plus-se-conn")
              : text("team-[id]/le-membre-ne-peut-plus-se-connecter-l-api-refu")}
        </p>

        {statusState.error && (
          <p className="mt-3 rounded-lg bg-rose-500/15 p-2 text-xs text-rose-300">
            {statusState.error}
          </p>
        )}
        {statusState.ok && (
          <p className="mt-3 rounded-lg bg-emerald-500/15 p-2 text-xs text-emerald-300">
            {statusState.ok}
          </p>
        )}

        <div className="mt-3 flex flex-wrap gap-2">
          <form action={statusAction}>
            <input type="hidden" name="id" value={member.id} />
            <input
              type="hidden"
              name="active"
              value={member.isActive ? "false" : "true"}
            />
            <button
              type="submit"
              disabled={statusPending}
              className={`rounded-lg px-3 py-2 text-xs font-semibold disabled:opacity-50 ${
                member.isActive
                  ? "border border-amber-300 text-amber-300 hover:bg-amber-500/15"
                  : "bg-brand text-white hover:bg-brand-dark"
              }`}
            >
              {statusPending
                ? "En cours…"
                : member.isActive
                  ? text("team-[id]/suspendre-l-acces")
                  : text("team-[id]/reactiver-l-acces")}
            </button>
          </form>

          <Link
            href={`/admin/messages?to=${member.id}`}
            className="rounded-lg border border-line px-3 py-2 text-xs font-semibold hover:border-brand"
          >
            {text("team-[id]/envoyer-un-message")}
          </Link>
        </div>
      </section>

      <section className="rounded-xl border border-dashed border-rose-500/30 bg-rose-500/15/40 p-5">
        <h2 className="text-sm font-semibold text-rose-200">
          {text("team-[id]/supprimer-ce-membre")}
        </h2>
        <p className="mt-1 text-xs leading-relaxed text-rose-300">
          La fiche disparaît de la liste de l&apos;équipe. Si la personne a
          traité des colis, la suppression est refusée : ces dossiers gardent
          son nom, et l&apos;effacer rendrait les reçus anonymes. Utilisez alors
          « Suspendre l&apos;accès » — la connexion est coupée, l&apos;historique
          reste lisible.
        </p>

        {removeState.error && (
          <p className="mt-2 text-xs text-rose-300">{removeState.error}</p>
        )}
        {removeState.ok && (
          <div className="mt-2 rounded-lg bg-emerald-500/15 p-2">
            <p className="text-xs text-emerald-300">{removeState.ok}</p>
            <Link
              href="/admin/team"
              className="mt-1 inline-block text-[11px] font-semibold text-emerald-200 underline"
            >
              Retour à l&apos;équipe
            </Link>
          </div>
        )}

        <form action={removeAction} className="mt-3">
          <input type="hidden" name="id" value={member.id} />
          <button
            type="submit"
            disabled={removePending}
            onClick={(event) => {
              if (
                !window.confirm(
                  `Supprimer définitivement ${member.fullName} ? Si des colis citent cette personne, la suppression sera refusée.`,
                )
              ) {
                event.preventDefault();
              }
            }}
            className="rounded-lg border border-rose-300 px-3 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-500/20 disabled:opacity-50"
          >
            {removePending ? "Suppression…" : "Supprimer le membre"}
          </button>
        </form>
      </section>
    </div>
  );
}
