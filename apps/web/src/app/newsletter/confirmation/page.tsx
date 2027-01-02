import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PageBanner } from "@/components/page-banner";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { dictionary } from "@/lib/i18n";
import { currentLocale } from "@/lib/i18n/server";
import { ConfirmForm } from "./confirm-form";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = dictionary(await currentLocale()).newsletter;
  return { title: t.confirmTitle, robots: { index: false } };
}

/**
 * Confirmation d'une inscription à la newsletter.
 *
 * Un bouton plutôt qu'une confirmation à l'ouverture : certaines messageries
 * ouvrent les liens à l'avance, ce qui inscrirait quelqu'un sans son accord.
 */
export default async function ConfirmNewsletterPage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string; code?: string }>;
}) {
  const { id, code } = await searchParams;
  if (typeof id !== "string" || typeof code !== "string") redirect("/");
  const t = dictionary(await currentLocale()).newsletter;
  return (
    <>
      <SiteHeader />
      <main className="flex-1">
        <PageBanner title={t.confirmTitle} intro={t.confirmText} photo="avion-chargement" />
        <div className="mx-auto w-full max-w-7xl px-4 py-10 sm:px-6">
          <ConfirmForm id={id} code={code} />
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
