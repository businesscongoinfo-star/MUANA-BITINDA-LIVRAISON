"use client";

import { useActionState } from "react";
import type { ShopOrderStatus } from "@/lib/api";
import { EMPTY_ACTION_STATE } from "@/lib/action-state";
import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import { setVendorOrderStatus } from "../../actions";
import { button, ghost } from "../../ui";

/**
 * Les actions qui font avancer la commande, dans l'ordre où on les fait.
 *
 * Un seul bouton principal à la fois : valider tant que la commande est
 * nouvelle, puis « en préparation », puis « prête ». Le reste est grisé plutôt
 * que caché, pour que le vendeur voie où il en est.
 */
export function OrderActions({
  id,
  status,
  readOnly = false,
}: {
  id: string;
  status: ShopOrderStatus;
  /** Le compte n'a pas le droit « commandes » : on n'affiche pas les boutons. */
  readOnly?: boolean;
}) {
  const text = useAdminText();
  const [state, save, saving] = useActionState(setVendorOrderStatus, EMPTY_ACTION_STATE);

  if (readOnly) {
    return (
      <p className="rounded-xl border border-line bg-surface px-3 py-2.5 text-[11px] text-muted">
        Consultation seule : votre accès ne permet pas de faire avancer cette commande.
      </p>
    );
  }

  return (
    <div className="rounded-xl border border-line bg-surface px-3 py-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-medium text-muted">Faire avancer :</span>
        <form action={save}>
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="status" value="CONFIRMED" />
          <button
            type="submit"
            disabled={saving || status !== "NEW"}
            className={status === "NEW" ? button : ghost}
          >
            {text("fournisseur/valider-commande")}
          </button>
        </form>
        <form action={save}>
          <input type="hidden" name="id" value={id} />
          <button
            type="submit"
            name="status"
            value="PREPARING"
            disabled={saving || status === "PREPARING" || status === "READY"}
            className={status === "CONFIRMED" ? button : ghost}
          >
            {text("fournisseur/en-preparation")}
          </button>
        </form>
        <form action={save}>
          <input type="hidden" name="id" value={id} />
          <button
            type="submit"
            name="status"
            value="READY"
            disabled={saving || status === "READY"}
            className={ghost}
          >
            {text("fournisseur/marquer-prete")}
          </button>
        </form>
      </div>
      {state.error && <p className="mt-1 text-[11px] text-rose-300">{state.error}</p>}
      {state.ok && <p className="mt-1 text-[11px] text-emerald-300">{state.ok}</p>}
    </div>
  );
}
