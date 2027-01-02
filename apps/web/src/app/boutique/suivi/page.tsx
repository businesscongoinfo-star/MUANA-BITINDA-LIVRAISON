import { PageBanner } from "@/components/page-banner";
import type { Metadata } from "next";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { OrderLookup } from "@/components/order-lookup";
import { currentLocale } from "@/lib/i18n/server";
import { dictionary } from "@/lib/i18n";
import { branded } from "@/lib/brand";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  await currentLocale();
  return {
    title: "Suivre une commande",
    description:
      branded("Retrouvez une commande passée dans la boutique NATAPHIL avec sa référence et les 4 derniers chiffres du téléphone."),
  };
}

/**
 * Suivi d'une commande.
 *
 * Le client n'a pas de compte pour commander : il relit donc sa commande avec
 * sa référence **et** les 4 derniers chiffres de son téléphone. Le serveur ne
 * dit jamais lequel des deux est faux — sinon une référence devinée suffirait
 * à confirmer qu'une commande existe.
 */
export default async function OrderTrackingPage({
  searchParams,
}: {
  searchParams: Promise<{ reference?: string }>;
}) {
  const locale = await currentLocale();
  const t = dictionary(locale).shop;
  // Référence transmise par un lien (« Suivre ma commande » de l'espace
  // client) : elle est pré-remplie, le client n'a plus qu'à saisir son
  // téléphone — le second facteur, qui reste obligatoire.
  const params = await searchParams;
  const reference = params.reference?.trim().slice(0, 40);

  return (
    <>
      <SiteHeader active="boutique" />
      <main className="flex-1">
        <PageBanner title={t.searchOrder} intro={t.lookupIntro} scene="boutique" />
        <div className="mx-auto w-full max-w-3xl px-4 pb-12 pt-4 sm:px-6">
          <OrderLookup t={t} locale={locale} reference={reference} />
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
