"use client";

import { useActionState } from "react";
import { EMPTY_ACTION_STATE } from "@/lib/action-state";
import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import type { ShopSettings } from "@/lib/api";
import { button, fieldLabel as label, input } from "@/app/fournisseur/styles";
import { saveShopSettings } from "./actions";

/** Centimes → valeur de champ, sans « ,00 » inutile. */
const money = (cents: number) => (cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2));

/**
 * Réglages de la boutique.
 *
 * Un seul formulaire : ces valeurs se lisent ensemble (frais de livraison et
 * seuil de gratuité, délai et horaires de retrait). Les enregistrer séparément
 * obligerait à rouvrir cinq écrans pour régler une seule politique.
 */
export function ShopSettingsForm({
  settings,
  mobileMoney,
}: {
  settings: ShopSettings;
  /** Mobile Money réellement branché ; `null` si l'API n'a pas répondu. */
  mobileMoney: boolean | null;
}) {
  const text = useAdminText();
  const [state, save, saving] = useActionState(saveShopSettings, EMPTY_ACTION_STATE);

  return (
    <form action={save} className="grid gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-surface-2 px-3 py-2">
        <label className="flex items-center gap-2 text-[15px] font-medium">
          <input type="checkbox" name="enabled" defaultChecked={settings.enabled} />
          {text("boutique/reglages-boutique-ouverte")}
        </label>
      </div>

      <label className="block sm:col-span-2">
        <span className={label}>{text("boutique/reglages-accroche")}</span>
        <input name="tagline" defaultValue={settings.tagline} className={input} />
      </label>

      <label className="block sm:col-span-2">
        <span className={label}>{text("boutique/reglages-intro")}</span>
        <textarea name="intro" rows={3} defaultValue={settings.intro} className={input} />
      </label>

      <label className="block">
        <span className={label}>{text("boutique/reglages-devise")}</span>
        <select name="defaultCurrency" defaultValue={settings.defaultCurrency} className={input}>
          {["USD", "EUR", "CDF", "XAF", "XOF", "NGN"].map((code) => (
            <option key={code} value={code}>
              {code}
            </option>
          ))}
        </select>
      </label>

      <label className="block">
        <span className={label}>{text("boutique/reglages-delai")}</span>
        <input name="preparationDelay" defaultValue={settings.preparationDelay} className={input} />
      </label>

      <label className="block">
        <span className={label}>{text("boutique/reglages-frais-livraison")}</span>
        <input
          name="deliveryFee"
          inputMode="decimal"
          defaultValue={money(settings.deliveryFeeCents)}
          className={input}
        />
        <span className="mt-1 block text-[13px] text-muted">{text("boutique/frais-devise")}</span>
      </label>

      <label className="block">
        <span className={label}>{text("boutique/reglages-livraison-offerte")}</span>
        <input
          name="freeDeliveryFrom"
          inputMode="decimal"
          defaultValue={money(settings.freeDeliveryFromCents)}
          className={input}
        />
      </label>

      <label className="block sm:col-span-2">
        <span className={label}>{text("boutique/reglages-retrait")}</span>
        <textarea name="pickupInfo" rows={2} defaultValue={settings.pickupInfo} className={input} />
      </label>

      <label className="block">
        <span className={label}>{text("boutique/reglages-horaires")}</span>
        <input name="pickupHours" defaultValue={settings.pickupHours} className={input} />
      </label>

      <label className="block">
        <span className={label}>{text("boutique/reglages-whatsapp")}</span>
        <input name="whatsapp" defaultValue={settings.whatsapp} className={input} />
      </label>

      <label className="block">
        <span className={label}>{text("boutique/reglages-email")}</span>
        <input name="email" type="email" defaultValue={settings.email} className={input} />
      </label>

      <label className="block">
        <span className={label}>{text("boutique/reglages-confirmation")}</span>
        <input
          name="confirmationMessage"
          defaultValue={settings.confirmationMessage}
          className={input}
        />
      </label>

      <label className="block sm:col-span-2">
        <span className={label}>{text("boutique/reglages-conditions")}</span>
        <textarea name="terms" rows={3} defaultValue={settings.terms} className={input} />
      </label>

      <div className="sm:col-span-2 rounded-lg border border-line p-3">
        <p className="text-[15px] font-medium">{text("boutique/reglages-paiement-en-ligne")}</p>
        <p className={`mt-1 text-sm ${mobileMoney ? "text-ok" : "text-muted"}`}>
          {text(
            mobileMoney === null
              ? "boutique/momo-inconnu"
              : mobileMoney
                ? "boutique/momo-actif"
                : "boutique/momo-inactif",
          )}
        </p>
        <label className="mt-2 block">
          <span className={label}>{text("boutique/reglages-paiement-note")}</span>
          <input name="paymentNote" defaultValue={settings.paymentNote} className={input} />
        </label>
      </div>

      {state.error && (
        <p role="alert" className="sm:col-span-2 rounded-lg bg-rose-500/15 px-3 py-2 text-sm text-rose-300">
          {state.error}
        </p>
      )}
      {state.ok && (
        <p role="status" className="sm:col-span-2 rounded-lg bg-emerald-500/15 px-3 py-2 text-sm text-emerald-300">
          {state.ok}
        </p>
      )}

      <div className="sm:col-span-2">
        <button
          type="submit"
          disabled={saving}
          className={button}
        >
          {saving ? text("boutique/enregistrement") : text("boutique/enregistrer")}
        </button>
      </div>
    </form>
  );
}
