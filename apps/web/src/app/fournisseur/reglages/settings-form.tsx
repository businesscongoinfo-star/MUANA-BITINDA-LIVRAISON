"use client";

import { adminText } from "@/lib/i18n/screens";
import { useActionState, useState } from "react";
import { EMPTY_ACTION_STATE } from "@/lib/action-state";
import { saveVendorShop } from "../actions";
import { CountrySelect } from "../ui";
import { button, fieldLabel as label, input } from "../styles";
import { PasswordCard } from "../password-card";
import { ShopBannerField, ShopLogoField } from "../shop-photo-field";
import { LogoutButton } from "../logout-button";
import type { Locale } from "@mb/shared";
import { keepForm } from "@/lib/keep-form";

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
  // Vide = pas de couleur propre : le champ couleur ne sait pas dire « aucune ».
  const [accent, setAccent] = useState(shop.accentColor);

  return (
    <div className="space-y-3">
      <form
        id="vendor-settings"
        action={save} onSubmit={keepForm(save)}
        className="grid gap-3 rounded-xl border border-line bg-surface p-4 sm:grid-cols-2"
      >
        <label className="block sm:col-span-2">
          <span className={label}>{text("fournisseur/nom")}</span>
          <input name="name" defaultValue={shop.name} maxLength={80} className={input} />
        </label>
        {/* Le logo se photographie ou se choisit : plus d'adresse à coller. */}
        <ShopLogoField initial={shop.logoUrl} />
        <ShopBannerField initial={shop.bannerUrl} />
        <fieldset className="sm:col-span-2">
          <legend className={label}>{text("vendeur/couleur")}</legend>
          <div className="mt-1.5 flex flex-wrap items-center gap-4">
            <input type="hidden" name="accentColor" value={accent} />
            <input
              type="color"
              aria-label={text("vendeur/couleur")}
              value={accent || "#2fe084"}
              onChange={(event) => setAccent(event.target.value)}
              className="h-11 w-16 cursor-pointer rounded-lg border border-line bg-background p-1"
            />
            <label className="flex min-h-11 items-center gap-2.5 text-[15px]">
              <input
                type="checkbox"
                checked={accent === ""}
                onChange={(event) => setAccent(event.target.checked ? "" : "#2fe084")}
                className="size-5 accent-[var(--brand)]"
              />
              {text("vendeur/couleur-aucune")}
            </label>
          </div>
        </fieldset>
        <label className="block sm:col-span-2">
          <span className={label}>{text("fournisseur/description")}</span>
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
        <CountrySelect value={shop.country} label={text("settings/pays")} />
        <label className="block">
          <span className={label}>{text("agencies/telephone")}</span>
          <input name="phone" maxLength={32} defaultValue={shop.phone} className={input} />
        </label>
        <label className="block">
          <span className={label}>{text("fournisseur/contact")}</span>
          <input name="contactName" maxLength={120} defaultValue={shop.contactName} className={input} />
        </label>
        <label className="block sm:col-span-2">
          <span className={label}>{text("fournisseur/email")}</span>
          <input name="email" type="email" maxLength={160} defaultValue={shop.email} className={input} />
        </label>
        <label className="block sm:col-span-2">
          <span className={label}>{text("fournisseur/retrait")}</span>
          <input name="pickupInfo" maxLength={400} defaultValue={shop.pickupInfo} className={input} />
        </label>
        <label className="flex min-h-11 items-center gap-3 text-[15px]">
          <input
            type="checkbox"
            name="open"
            defaultChecked={open}
            className="size-5 accent-[var(--brand)]"
          />
          {text("vendeur/ouverte")}
        </label>
        <div className="flex items-end justify-end">
          <button type="submit" disabled={saving} className={button}>
            {saving ? text("vendeur/enregistrement") : text("fournisseur/enregistrer")}
          </button>
        </div>
        {state.error && <p role="alert" className="sm:col-span-2 text-[13px] text-rose-300">{state.error}</p>}
        {state.ok && <p role="status" className="sm:col-span-2 text-[13px] text-emerald-300">{state.ok}</p>}
      </form>

      <div className="rounded-xl border border-line bg-surface">
        <PasswordCard locale={locale} />
      </div>

      {/* Sortie de secours : un poste partagé au comptoir ne doit pas rester
          connecté à la boutique du voisin. */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface p-4">
        <div>
          <p className="text-[15px] font-semibold text-foreground">{text("vendeur/quitter")}</p>
          <p className="text-xs text-muted">
            {text("vendeur/quitter-texte")}
          </p>
        </div>
        <LogoutButton />
      </div>
    </div>
  );
}
