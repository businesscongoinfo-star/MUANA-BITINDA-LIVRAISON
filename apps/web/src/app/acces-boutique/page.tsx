import type { Metadata } from "next";
import { ShopAccountShell } from "@/components/shop-account-shell";
import { dictionary } from "@/lib/i18n";
import { currentLocale } from "@/lib/i18n/server";
import { ActivateForm } from "./activate-form";

// Page dépendante du navigateur (Firebase) : rendue à la requête.
export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = dictionary(await currentLocale()).shopAccount;
  return { title: t.codeTitle, description: t.codeIntro };
}

/**
 * Activation d'un code d'équipe, volontairement **hors connexion** : le
 * collègue n'a pas encore de compte, c'est le code qui prouve son invitation.
 */
export default async function VendorAccessPage() {
  const locale = await currentLocale();
  const t = dictionary(locale).shopAccount;

  return (
    <ShopAccountShell
      locale={locale}
      title={t.codeTitle}
      intro={t.codeIntro}
      showBenefits={false}
    >
      <ActivateForm locale={locale} />
    </ShopAccountShell>
  );
}
