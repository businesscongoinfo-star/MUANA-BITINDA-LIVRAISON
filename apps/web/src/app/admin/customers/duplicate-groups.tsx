"use client";

import Link from "next/link";
import { useActionState } from "react";
import type { DuplicateGroup } from "@/lib/api";
import { mergeCustomers, type MergeState } from "./merge-actions";

const initial: MergeState = { error: null, ok: null };

/**
 * Bandeau « fiches en double », avec fusion.
 *
 * Le guichet crée une fiche à la volée quand sa recherche ne trouve rien :
 * « christian mavinga kufutuka » existait deux fois, même numéro, colis
 * répartis entre les deux dossiers. La liste ne le signalait pas, et aucune
 * action ne permettait de réparer.
 *
 * On garde par défaut la fiche **la plus ancienne** — c'est celle qui porte
 * l'historique — et l'on absorbe les autres : leurs colis sont réaffectés,
 * leurs champs vides comblent ceux de la fiche gardée, rien n'est écrasé.
 */
export function DuplicateGroups({ groups }: { groups: DuplicateGroup[] }) {
  const [state, action, pending] = useActionState(mergeCustomers, initial);

  if (groups.length === 0) return null;

  const total = groups.reduce((sum, group) => sum + group.merge.length, 0);

  return (
    <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/15/60 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-xs font-semibold text-amber-200">
          {total} fiche{total > 1 ? "s" : ""} en double
          {groups.length > 1
            ? ` sur ${groups.length} numéros de téléphone`
            : " sur un numéro de téléphone"}
        </p>
        <p className="text-[13px] text-amber-300">
          Même numéro, deux dossiers : les colis du client sont répartis entre
          eux.
        </p>
      </div>

      {state.ok && (
        <p role="status" className="mt-2 rounded-lg bg-emerald-500/15 px-3 py-2 text-[13px] text-emerald-200">
          {state.ok}
        </p>
      )}
      {state.error && (
        <p role="alert" className="mt-2 rounded-lg bg-rose-500/15 px-3 py-2 text-[13px] text-rose-300">
          {state.error}
        </p>
      )}

      <ul className="mt-3 space-y-2">
        {groups.map((group) => (
          <li
            key={group.keep.id}
            className="rounded-lg border border-amber-500/30 bg-surface p-3"
          >
            <form action={action}>
              <input type="hidden" name="keepId" value={group.keep.id} />

              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-medium">
                    {group.keep.fullName}
                    <span className="ml-2 font-mono text-[13px] font-normal text-muted">
                      {group.keep.phone}
                    </span>
                  </p>
                  <p className="mt-0.5 text-[13px] text-muted">
                    Fiche conservée · {group.keep.shipments} colis
                    {group.keep.city ? ` · ${group.keep.city}` : ""}
                    {group.keep.email ? ` · ${group.keep.email}` : ""}
                  </p>
                </div>
                <Link
                  href={`/admin/customers/${group.keep.id}`}
                  className="text-[13px] font-medium text-brand hover:underline"
                >
                  Ouvrir
                </Link>
              </div>

              <div className="mt-2 space-y-1 border-t border-line pt-2">
                {group.merge.map((item) => (
                  <label
                    key={item.id}
                    className="flex items-start gap-2 text-[13px]"
                  >
                    <input
                      type="checkbox"
                      name="mergeIds"
                      value={item.id}
                      defaultChecked
                      className="mt-0.5 size-3.5 accent-[var(--brand)]"
                    />
                    <span className="min-w-0">
                      <span className="font-medium text-foreground">
                        {item.fullName}
                      </span>
                      <span className="text-muted">
                        {" "}
                        · {item.shipments} colis
                        {item.city ? ` · ${item.city}` : ""}
                        {item.email ? ` · ${item.email}` : ""}
                      </span>
                    </span>
                  </label>
                ))}
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button
                  type="submit"
                  disabled={pending}
                  className="rounded-lg bg-brand px-3 py-1.5 text-[13px] font-semibold hover:bg-brand-dark disabled:opacity-60"
                >
                  {pending ? "Fusion…" : "Fusionner dans la fiche conservée"}
                </button>
                <span className="text-[13px] text-muted">
                  Les colis des fiches cochées rejoignent la fiche conservée ;
                  aucun n&apos;est supprimé.
                </span>
              </div>
            </form>
          </li>
        ))}
      </ul>
    </div>
  );
}
