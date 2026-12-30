import type { Metadata } from "next";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { OrderLookup } from "@/components/order-lookup";
import { currentLocale } from "@/lib/i18n/server";
import { dictionary } from "@/lib/i18n";

export const instant = false;

export const metadata: Metadata = {
  title: "Suivre une commande",
  description:
    "Retrouvez une commande passée dans la boutique NATAPHIL avec sa référence et les 4 derniers chiffres du téléphone.",
};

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
      <main className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
        <h1 className="text-3xl">{t.searchOrder}</h1>
        <p className="mt-2 max-w-xl text-[15px] leading-relaxed text-muted">{t.lookupIntro}</p>
        <OrderLookup t={t} locale={locale} reference={reference} />
      </main>
      <SiteFooter />
    </>
  );
}
