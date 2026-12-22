"use client";

import { adminText } from "@/lib/i18n/screens";
import { useActionState, useState } from "react";
import { EMPTY_ACTION_STATE } from "@/lib/action-state";
import { saveVendorShop } from "../actions";
import { button, input } from "../ui";
import { PasswordCard } from "../password-card";
import { ShopBannerField, ShopLogoField } from "../shop-photo-field";
import { LogoutButton } from "../logout-button";
import type { Locale } from "@mb/shared";

export type ShopFields = {
  name: string;
  description: string;
  city: string;
  country: string;
  phone: string;
  contactName: string;
  email: string;
  pickupInfo: string;
  logoUrl: string;
  bannerUrl: string;
  accentColor: string;
};

const label = "text-[11px] font-medium text-muted";

/**
 * Paramètres de la boutique.
 *
 * Tout est pré-rempli avec la fiche réelle : le formulaire précédent envoyait
 * des chaînes vides pour les champs qu'il n'affichait pas, ce qui effaçait la
 * description et la ville à chaque enregistrement.
 */
export function SettingsForm({
  shop,
  open,
  locale,
}: {
  shop: ShopFields;
  open: boolean;
  locale: Locale;
}) {
  const text = adminText(locale);
  const [state, save, saving] = useActionState(saveVendorShop, EMPTY_ACTION_STATE);
  const [isOpen, setIsOpen] = useState(open);

  return (
    <div className="space-y-3">
      <form
        id="vendor-settings"
        action={save}
        className="grid gap-3 rounded-xl border border-line bg-surface p-4 sm:grid-cols-2"
      >
        <label className="block sm:col-span-2">
          <span className={label}>{text("fournisseur/nom")}</span>
          <input name="name" defaultValue={shop.name} maxLength={80} className={input} />
        </label>
        {/* Le logo se photographie ou se choisit : plus d'adresse à coller. */}
        <ShopLogoField initial={shop.logoUrl} />
        <ShopBannerField initial={shop.bannerUrl} />
        <label className="block">
          <span className={label}>Couleur d’accent de la vitrine</span>
          <input
            type="color"
            name="accentColor"
            defaultValue={shop.accentColor || "#00e575"}
            className="h-9 w-16 cursor-pointer rounded-lg border border-line bg-surface p-1"
          />
        </label>
        <label className="block sm:col-span-2">
          <span className={label}>Description</span>
          <textarea
            name="description"
            rows={2}
            maxLength={400}
            defaultValue={shop.description}
            className={input}
          />
        </label>
        <label className="block">
          <span className={label}>{text("settings/ville")}</span>
          <input name="city" maxLength={120} defaultValue={shop.city} className={input} />
        </label>
        <label className="block">
          <span className={label}>{text("settings/pays")}</span>
          <input name="country" maxLength={40} defaultValue={shop.country} className={input} />
        </label>
        <label className="block">
          <span className={label}>{text("agencies/telephone")}</span>
          <input name="phone" maxLength={32} defaultValue={shop.phone} className={input} />
        </label>
        <label className="block">
          <span className={label}>Responsable</span>
          <input name="contactName" maxLength={120} defaultValue={shop.contactName} className={input} />
        </label>
        <label className="block sm:col-span-2">
          <span className={label}>E-mail</span>
          <input name="email" type="email" maxLength={160} defaultValue={shop.email} className={input} />
        </label>
        <label className="block sm:col-span-2">
          <span className={label}>Où retirer mes articles</span>
          <input name="pickupInfo" maxLength={400} defaultValue={shop.pickupInfo} className={input} />
        </label>
        <label className="flex items-center gap-2 text-[11px]">
          <input
            type="checkbox"
            name="open"
            defaultChecked={open}
            onChange={(event) => setIsOpen(event.target.checked)}
          />
          {isOpen ? "Boutique ouverte (décocher pour fermer)" : "Boutique fermée (cocher pour ouvrir)"}
        </label>
        <div className="flex items-end justify-end">
          <button type="submit" disabled={saving} className={button}>
            {saving ? "Enregistrement…" : "Enregistrer"}
          </button>
        </div>
        {state.error && <p className="sm:col-span-2 text-[11px] text-rose-300">{state.error}</p>}
        {state.ok && <p className="sm:col-span-2 text-[11px] text-emerald-300">{state.ok}</p>}
      </form>

      <div className="rounded-xl border border-line bg-surface">
        <PasswordCard locale={locale} />
      </div>

      {/* Sortie de secours : un poste partagé au comptoir ne doit pas rester
          connecté à la boutique du voisin. */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface p-4">
        <div>
          <p className="text-[13px] font-semibold text-foreground">Quitter cet appareil</p>
          <p className="text-[10px] text-muted">
            Ferme la session sur ce téléphone ou cet ordinateur. Les données enregistrées restent
            intactes.
          </p>
        </div>
        <LogoutButton />
      </div>
    </div>
  );
}
