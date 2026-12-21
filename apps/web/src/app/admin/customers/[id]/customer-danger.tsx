"use client";

import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import type { Customer } from "@/lib/api";
import {
  deleteCustomerAction,
  setCustomerActive,
  type FormState,
} from "../actions";

const initial: FormState = { error: null, ok: null };

/**
 * Statut et suppression d'une fiche client.
 *
 * Deux gestes nettement séparés, comme sur une agence ou un membre :
 *  - **suspendre / rétablir** l'accès à l'espace client (réversible) ;
 *  - **supprimer** la fiche (définitif). L'API refuse si la personne est
 *    expéditrice ou destinataire d'un colis, et le dit : les reçus et le suivi
 *    doivent garder le nom. On affiche ce refus tel quel.
 *
 * Après une suppression réussie, l'écran de détail n'a plus de sens : on
 * renvoie vers la liste, qui est déjà à jour.
 */
export function CustomerDanger({ customer }: { customer: Customer }) {
  const text = useAdminText();
  const router = useRouter();
  const [statusState, statusAction, statusPending] = useActionState(
    setCustomerActive,
    initial,
  );
  const [deleteState, deleteAction, deleting] = useActionState(
    deleteCustomerAction,
    initial,
  );

  useEffect(() => {
    if (deleteState.deleted) router.replace("/admin/customers");
  }, [deleteState.deleted, router]);

  return (
    <section className="rounded-xl border border-line bg-surface p-5">
      <h2 className="text-sm font-semibold">{text("customers-[id]/acces-et-suppression")}</h2>

      <div className="mt-3 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="max-w-md">
          <p className="text-xs leading-relaxed text-muted">
            <span className="font-semibold text-foreground">
              {customer.isActive ? text("customers-[id]/acces-ouvert") : text("customers-[id]/acces-suspendu")}
            </span>{" "}
            {customer.isActive
              ? text("customers-[id]/le-client-peut-suivre-ses-colis-depuis-son-esp")
              : text("customers-[id]/le-client-ne-peut-plus-consulter-ses-colis-ret")}
          </p>
          {statusState.error && (
            <p className="mt-2 text-xs text-rose-300">{statusState.error}</p>
          )}
          {statusState.ok && (
            <p className="mt-2 text-xs text-emerald-300">{statusState.ok}</p>
          )}
          <form action={statusAction} className="mt-3">
            <input type="hidden" name="id" value={customer.id} />
            <input
              type="hidden"
              name="active"
              value={customer.isActive ? "false" : "true"}
            />
            <button
              type="submit"
              disabled={statusPending}
              className={`rounded-lg px-3 py-2 text-xs font-semibold disabled:opacity-50 ${
                customer.isActive
                  ? "border border-amber-300 text-amber-300 hover:bg-amber-500/15"
                  : "bg-brand text-white hover:bg-brand-dark"
              }`}
            >
              {statusPending
                ? "En cours…"
                : customer.isActive
                  ? text("customers-[id]/suspendre-l-acces-client")
                  : text("customers-[id]/retablir-l-acces-client")}
            </button>
          </form>
        </div>

        <div className="w-full max-w-md rounded-lg border border-rose-500/30 bg-rose-500/15/60 p-3">
          <p className="text-xs leading-relaxed text-rose-200">
            <span className="font-semibold">{text("customers-[id]/supprimer-ce-client")}</span> La fiche
            disparaît du fichier clients. Refusé si la personne est expéditrice
            ou destinataire d&apos;un colis : le reçu et le suivi deviendraient
            anonymes. Dans ce cas, suspendez l&apos;accès.
          </p>
          {deleteState.error && (
            <p className="mt-2 text-xs font-medium text-rose-300">
              {deleteState.error}
            </p>
          )}
          {deleteState.ok && (
            <p className="mt-2 text-xs text-emerald-300">
              {deleteState.ok}{" "}
              <Link href="/admin/customers" className="font-semibold underline">
                {text("customers-[id]/retour-a-la-liste")}
              </Link>
            </p>
          )}
          <form action={deleteAction} className="mt-3">
            <input type="hidden" name="id" value={customer.id} />
            <button
              type="submit"
              disabled={deleting}
              onClick={(event) => {
                if (
                  !window.confirm(
                    `Supprimer définitivement la fiche de ${customer.fullName} ? Cette action est irréversible.`,
                  )
                ) {
                  event.preventDefault();
                }
              }}
              className="rounded-lg bg-rose-700 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-800 disabled:opacity-50"
            >
              {deleting ? "Suppression…" : "Supprimer la fiche"}
            </button>
          </form>
        </div>
      </div>
    </section>
  );
}
