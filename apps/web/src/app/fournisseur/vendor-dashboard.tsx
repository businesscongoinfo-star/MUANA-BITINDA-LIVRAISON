"use client";

import { useRouter } from "next/navigation";
import { startTransition, useActionState, useEffect, useState } from "react";
import { EMPTY_ACTION_STATE } from "@/lib/action-state";
import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import { SHOP_HOME } from "@/lib/shop-account";
import { createVendor } from "./actions";
import { CountrySelect, Notice } from "./ui";
import { button, fieldLabel as label, input } from "./styles";

/** « Maison Kongo » → « maison-kongo ». */
function slugOf(value: string, typing = false): string {
  const slug = value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+/, "")
    .slice(0, 40);
  // Pendant la frappe, le tiret final reste : on allait écrire la suite.
  return typing ? slug : slug.replace(/-+$/, "");
}

/** Formulaire d'ouverture : nom, adresse, contact. */
export function VendorApplyForm({ contactName = "" }: { contactName?: string }) {
  const router = useRouter();
  const text = useAdminText();
  const [state, save, saving] = useActionState(createVendor, EMPTY_ACTION_STATE);
  const [name, setName] = useState("");
  // `null` tant que le vendeur n'y touche pas : l'adresse suit le nom.
  const [slug, setSlug] = useState<string | null>(null);

  // Boutique créée : on entre dans l'espace vendeur.
  useEffect(() => {
    if (state.ok) router.replace(SHOP_HOME);
  }, [state.ok, router]);

  return (
    <form
      onSubmit={(event) => {
        // Un refus (« adresse déjà prise ») ne doit pas vider le formulaire.
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => save(data));
      }}
      className="grid gap-3 rounded-xl border border-line bg-surface p-4 sm:grid-cols-2">
      <label className="block">
        <span className={label}>{text("fournisseur/nom-requis")}</span>
        <input
          name="name"
          required
          minLength={2}
          maxLength={80}
          value={name}
          onChange={(event) => setName(event.target.value)}
          className={input}
        />
      </label>
      <label className="block">
        <span className={label}>{text("fournisseur/adresse-requise")}</span>
        <span className="mt-1.5 flex items-center rounded-lg border border-line bg-background focus-within:border-brand">
          <span className="pl-3 text-[15px] text-muted">/boutique/b/</span>
          <input
            name="slug"
            required
            minLength={2}
            maxLength={40}
            pattern="[a-z0-9\\-]+"
            value={slug ?? slugOf(name)}
            onChange={(event) => setSlug(slugOf(event.target.value, true))}
            className="min-h-11 min-w-0 flex-1 bg-transparent pr-3 text-[15px] outline-none"
          />
        </span>
        <span className="mt-1 block text-xs text-muted">
          {text("vendeur/adresse-aide")}
        </span>
      </label>
      <label className="block">
        <span className={label}>{text("fournisseur/ville")}</span>
        <input name="city" maxLength={120} className={input} />
      </label>
      <CountrySelect value="CG" label={text("fournisseur/pays")} />
      <label className="block">
        <span className={label}>{text("fournisseur/telephone")}</span>
        <input
          name="phone"
          type="tel"
          autoComplete="tel"
          required
          minLength={6}
          maxLength={32}
          className={input}
        />
      </label>
      <label className="block">
        <span className={label}>{text("fournisseur/contact")}</span>
        <input
          name="contactName"
          defaultValue={contactName}
          autoComplete="name"
          maxLength={120}
          className={input}
        />
      </label>
      <label className="block sm:col-span-2">
        <span className={label}>{text("fournisseur/description")}</span>
        <textarea name="description" rows={2} maxLength={400} className={input} />
      </label>
      <label className="block">
        <span className={label}>{text("fournisseur/devise")}</span>
        <select name="currency" defaultValue="XAF" className={input}>
          {["XAF", "CDF", "USD", "EUR", "XOF", "NGN"].map((code) => (
            <option key={code} value={code}>
              {code}
            </option>
          ))}
        </select>
      </label>
      <div className="flex items-end">
        <button type="submit" disabled={saving || Boolean(state.ok)} className={`${button} w-full`}>
          {text("fournisseur/creer")}
        </button>
      </div>

      {state.error && (
        <div className="sm:col-span-2">
          <Notice tone="danger">{state.error}</Notice>
        </div>
      )}
    </form>
  );
}
