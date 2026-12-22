"use client";

import { useActionState, useState } from "react";
import type { VendorInvite, VendorTeamMember } from "@/lib/api";
import { EMPTY_ACTION_STATE } from "@/lib/action-state";
import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import {
  addVendorTeamMember,
  cancelVendorInvite,
  inviteVendorTeamMember,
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
          <p className="flex flex-wrap items-center gap-2 text-[12px] font-medium text-foreground">
            {member.fullName ?? member.memberEmail ?? member.memberId}
            {member.pendingActivation && (
              <span className="rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200">
                code non utilisé
              </span>
            )}
            {!member.active && !member.pendingActivation && (
              <span className="rounded-full bg-surface-2 px-1.5 py-0.5 text-[10px] text-muted">
                désactivé
              </span>
            )}
          </p>
          <p className="truncate text-[11px] text-muted">
            {member.memberEmail || member.email || "—"}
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
          <span className="text-[11px] font-medium text-muted">{text("fournisseur/role")}</span>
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
        {state.error && <p className="text-[11px] text-rose-300 sm:col-span-3">{state.error}</p>}
        {state.ok && <p className="text-[11px] text-emerald-300 sm:col-span-3">{state.ok}</p>}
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
            className="text-[11px] font-medium text-rose-300 hover:underline"
          >
            {text("fournisseur/equipe-retirer")}
          </button>
        )}
        {removeState.error && <p className="text-[11px] text-rose-300">{removeState.error}</p>}
      </div>
    </li>
  );
}

/**
 * Code d'accès d'un membre, avec le geste qui compte : le **copier**.
 *
 * Le propriétaire doit le dicter au téléphone ou l'envoyer par WhatsApp ; un
 * code en police à chasse fixe, sur une seule ligne, se lit sans erreur. Le
 * bouton copie le code seul, sans phrase autour.
 */
function InviteCard({ invite }: { invite: VendorInvite }) {
  const [state, cancel, cancelling] = useActionState(cancelVendorInvite, EMPTY_ACTION_STATE);
  const [copied, setCopied] = useState(false);
  const expires = new Date(invite.expiresAt);
  const days = Math.max(0, Math.ceil((expires.getTime() - Date.now()) / 86_400_000));

  return (
    <li className="border-b border-line px-3 py-2.5 last:border-b-0">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-[12px] font-medium text-foreground">
            {invite.fullName || invite.email}
          </p>
          <p className="truncate text-[11px] text-muted">
            {invite.email} · {invite.role}
          </p>
        </div>
        <span className="shrink-0 text-[10px] text-muted">
          {days > 0 ? `valable ${days} j` : "expire aujourd’hui"}
        </span>
      </div>

      {/* Le code sur sa propre ligne : il doit rester lisible en entier sur un
          téléphone, c'est ce qu'on dicte. */}
      <div className="mt-1.5 flex flex-wrap items-center gap-2">
        <code className="rounded-lg bg-slate-900 px-2.5 py-1.5 font-mono text-[14px] font-bold tracking-[0.18em] text-white">
          {invite.code}
        </code>
        <button
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(invite.code);
              setCopied(true);
              window.setTimeout(() => setCopied(false), 2000);
            } catch {
              // Presse-papiers refusé : le code reste lisible à l'écran.
            }
          }}
          className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[11px] font-medium hover:border-brand/40"
        >
          {copied ? "Copié ✓" : "Copier"}
        </button>
        <form action={cancel} className="ml-auto">
          <input type="hidden" name="id" value={invite.id} />
          <button
            type="submit"
            disabled={cancelling}
            className="text-[11px] font-medium text-rose-300 hover:underline disabled:opacity-50"
          >
            Annuler le code
          </button>
        </form>
      </div>
      {state.error && <p className="w-full text-[11px] text-rose-300">{state.error}</p>}
    </li>
  );
}

/**
 * Équipe de la boutique.
 *
 * Deux voies, dans cet ordre :
 *  1. **Inviter par code** — le cas normal. Le propriétaire saisit nom et
 *     e-mail, un code s'affiche, il le donne au collègue qui choisit son mot de
 *     passe sur `/acces-boutique`. Aucun compte du personnel n'est requis.
 *  2. **Rattacher un collègue déjà inscrit** — reste utile quand la personne a
 *     déjà un compte (elle a oublié son code, ou travaille déjà ailleurs).
 */
export function TeamClient({
  team,
  invites,
  canManage = true,
}: {
  team: VendorTeamMember[];
  invites: VendorInvite[];
  canManage?: boolean;
}) {
  const text = useAdminText();
  const [state, invite, inviting] = useActionState(inviteVendorTeamMember, EMPTY_ACTION_STATE);
  const [attachState, attach, attaching] = useActionState(addVendorTeamMember, EMPTY_ACTION_STATE);
  const [mode, setMode] = useState<"closed" | "invite" | "attach">("closed");

  if (!canManage) {
    return (
      <div className="space-y-3">
        <PageHeader title={text("fournisseur/equipe-titre")} description={text("fournisseur/equipe-texte")} />
        <p className="rounded-xl border border-amber-500/30 bg-amber-500/15 px-3 py-2 text-[11px] text-amber-200">
          Seul le propriétaire de la boutique gère l’équipe et les codes d’accès.
        </p>
        {team.length > 0 && (
          <ul className="rounded-xl border border-line bg-surface">
            {team.map((member) => (
              <li key={member.id} className="border-b border-line px-3 py-2.5 text-[12px] last:border-b-0">
                <p className="font-medium text-foreground">{member.fullName ?? member.memberEmail ?? member.memberId}</p>
                <p className="text-[11px] text-muted">
                  {member.role} · {member.memberEmail ?? "—"}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <PageHeader
        title={text("fournisseur/equipe-titre")}
        description="Invitez un collègue : il reçoit un code d’accès, choisit son mot de passe, et arrive sur son propre tableau de bord."
        action={
          <button
            type="button"
            onClick={() => setMode((value) => (value === "invite" ? "closed" : "invite"))}
            className="rounded-lg bg-brand px-3 py-2 text-[11px] font-semibold hover:bg-brand-dark"
          >
            + {text("fournisseur/equipe-inviter-code")}
          </button>
        }
      />

      {mode === "invite" && (
        <form action={invite} className="grid gap-2 rounded-xl border border-line bg-surface p-3 sm:grid-cols-2">
          <label className="block">
            <span className="text-[11px] font-medium text-muted">{text("team/nom-du-collegue")}</span>
            <input name="fullName" maxLength={80} placeholder="Chantal Mboungou" className={input} />
          </label>
          <label className="block">
            <span className="text-[11px] font-medium text-muted">
              {text("fournisseur/equipe-email")}
            </span>
            <input name="email" type="email" required autoComplete="off" className={input} />
          </label>
          <label className="block">
            <span className="text-[11px] font-medium text-muted">{text("fournisseur/role")}</span>
            <select name="role" defaultValue="PREPARER" className={input}>
              {ROLES.map((role) => (
                <option key={role.id} value={role.id}>
                  {text(role.key)}
                </option>
              ))}
            </select>
          </label>
          <div className="flex flex-wrap items-end gap-3 text-[11px]">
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
          <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
            <button type="submit" disabled={inviting} className={button}>
              {inviting ? "Création…" : "Créer le code d’accès"}
            </button>
            <button type="button" onClick={() => setMode("closed")} className={ghost}>
              Fermer
            </button>
          </div>
          <p className="text-[10px] text-muted sm:col-span-2">
            Le code s’affiche une fois, valable 7 jours. Le collègue l’utilise sur{" "}
            <span className="font-mono">/acces-boutique</span> pour choisir son mot de passe.
          </p>
          {state.error && <p className="text-[11px] text-rose-300 sm:col-span-2">{state.error}</p>}
          {state.ok && <p className="text-[11px] text-emerald-300 sm:col-span-2">{state.ok}</p>}
        </form>
      )}

      {invites.length > 0 && (
        <section className="rounded-xl border border-line bg-surface">
          <h2 className="border-b border-line px-3 py-2.5 text-[13px] font-semibold text-foreground">
            {text("fournisseur/equipe-code-titre")}
          </h2>
          <ul>
            {invites.map((item) => (
              <InviteCard key={item.id} invite={item} />
            ))}
          </ul>
        </section>
      )}

      {team.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line bg-surface px-4 py-10 text-center text-[11px] text-muted">
          {text("fournisseur/equipe-vide")}
        </p>
      ) : (
        <ul className="rounded-xl border border-line bg-surface">
          {team.map((member) => (
            <TeamRow key={member.id} member={member} />
          ))}
        </ul>
      )}

      <section className="rounded-xl border border-line bg-surface p-3">
        {mode === "attach" ? (
          <form action={attach} className="grid gap-2 sm:grid-cols-2">
            <p className="text-[12px] font-semibold text-foreground sm:col-span-2">
              Rattacher un collègue déjà inscrit
            </p>
            <label className="block">
              <span className="text-[11px] font-medium text-muted">
                {text("fournisseur/equipe-email")}
              </span>
              <input name="email" type="email" required className={input} />
            </label>
            <label className="block">
              <span className="text-[11px] font-medium text-muted">{text("fournisseur/role")}</span>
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
            </div>
            <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
              <button type="submit" disabled={attaching} className={button}>
                Rattacher
              </button>
              <button type="button" onClick={() => setMode("closed")} className={ghost}>
                Annuler
              </button>
            </div>
            {attachState.error && (
              <p className="text-[11px] text-rose-300 sm:col-span-2">{attachState.error}</p>
            )}
            {attachState.ok && (
              <p className="text-[11px] text-emerald-300 sm:col-span-2">{attachState.ok}</p>
            )}
          </form>
        ) : (
          <p className="text-[11px] text-muted">
            La personne a déjà un compte NATAPHIL ?{" "}
            <button
              type="button"
              onClick={() => setMode("attach")}
              className="font-medium text-brand hover:underline"
            >
              Rattachez-la par son e-mail
            </button>
            .
          </p>
        )}
      </section>
    </div>
  );
}
