import type { Metadata } from "next";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { OrderLookup } from "@/components/order-lookup";
import { currentLocale } from "@/lib/i18n/server";
import { dictionary } from "@/lib/i18n";

export const metadata: Metadata = {
  title: "Suivre une commande",
  description:
    "Retrouvez une commande passée dans la boutique NATAPHIL avec sa référence et les 4 derniers chiffres du téléphone.",
};

export const instant = false;

/**
 * Suivi d'une commande.
 *
 * Le client n'a pas de compte pour commander : il relit donc sa commande avec
 * sa référence **et** les 4 derniers chiffres de son téléphone. Le serveur ne
 * dit jamais lequel des deux est faux — sinon une référence devinée suffirait
 * à confirmer qu'une commande existe.
 */
export default async function OrderTrackingPage() {
  const locale = await currentLocale();
  const t = dictionary(locale).shop;

  return (
    <>
      <SiteHeader active="boutique" />
      <main className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
        <h1 className="text-2xl font-semibold tracking-tight">{t.searchOrder}</h1>
        <OrderLookup t={t} locale={locale} />
      </main>
      <SiteFooter />
    </>
  );
}
