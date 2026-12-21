"use client";

import { useActionState } from "react";
import { EMPTY_ACTION_STATE } from "@/lib/action-state";
import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import { createVendor } from "./actions";

const input =
  "mt-1 w-full rounded-lg border border-line bg-surface px-2.5 py-2 text-xs outline-none focus:border-brand focus:ring-2 focus:ring-brand/25";
const label = "text-[11px] font-medium text-muted";
const button =
  "rounded-lg bg-brand px-3 py-2 text-[11px] font-semibold text-white hover:bg-brand-dark disabled:opacity-60";

/** Formulaire d'ouverture : nom, adresse, contact. */
export function VendorApplyForm() {
  const text = useAdminText();
  const [state, save, saving] = useActionState(createVendor, EMPTY_ACTION_STATE);

  return (
    <form action={save} className="grid gap-3 rounded-xl border border-line bg-surface p-4 sm:grid-cols-2">
      <label className="block">
        <span className={label}>{text("fournisseur/nom-requis")}</span>
        <input name="name" required maxLength={80} className={input} />
      </label>
      <label className="block">
        <span className={label}>{text("fournisseur/adresse-requise")}</span>
        <input name="slug" required maxLength={40} placeholder="monsieur-cafe" className={input} />
        <span className="mt-1 block text-[10px] text-muted">
          /boutique/b/<span className="font-mono">votre-adresse</span>
        </span>
      </label>
      <label className="block">
        <span className={label}>{text("fournisseur/ville")}</span>
        <input name="city" maxLength={120} className={input} />
      </label>
      <label className="block">
        <span className={label}>{text("fournisseur/pays")}</span>
        <input name="country" maxLength={40} placeholder="CG" className={input} />
      </label>
      <label className="block">
        <span className={label}>{text("fournisseur/telephone")}</span>
        <input name="phone" maxLength={32} className={input} />
      </label>
      <label className="block">
        <span className={label}>{text("fournisseur/contact")}</span>
        <input name="contactName" maxLength={120} className={input} />
      </label>
      <label className="block sm:col-span-2">
        <span className={label}>{text("fournisseur/description")}</span>
        <textarea name="description" rows={2} maxLength={400} className={input} />
      </label>
      <label className="block">
        <span className={label}>{text("fournisseur/devise")}</span>
        <select name="currency" defaultValue="USD" className={input}>
          {["USD", "EUR", "CDF", "XAF", "XOF", "NGN"].map((code) => (
            <option key={code} value={code}>
              {code}
            </option>
          ))}
        </select>
      </label>
      <div className="flex items-end">
        <button type="submit" disabled={saving} className={button}>
          {text("fournisseur/creer")}
        </button>
      </div>

      {state.error && (
        <p className="sm:col-span-2 rounded-lg bg-rose-500/15 px-3 py-2 text-[11px] text-rose-300">
          {state.error}
        </p>
      )}
      {state.ok && (
        <p className="sm:col-span-2 rounded-lg bg-emerald-500/15 px-3 py-2 text-[11px] text-emerald-300">
          {state.ok}
        </p>
      )}
    </form>
  );
}

/**
 * Note : le tableau de bord de la boutique a été découpé en pages distinctes
 * (`/fournisseur/commandes`, `/produits`, `/clients`, `/equipe`, `/reglages`,
 * `/factures`). Ce fichier ne garde que le formulaire d'ouverture, affiché
 * quand le compte n'a pas encore de boutique.
 */
