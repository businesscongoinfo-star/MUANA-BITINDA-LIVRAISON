import type { Metadata } from "next";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { currentLocale } from "@/lib/i18n/server";
import { motoTools } from "@/lib/moto/text";
import { Tracking } from "./tracking";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const { t } = motoTools(await currentLocale());
  // Le lien contient la clé de la course : il ne doit pas entrer dans un moteur de recherche.
  return { title: t("track-title"), robots: { index: false }, referrer: "no-referrer" };
}

/** Suivi d'une course : par le lien reçu, ou référence et téléphone. */
export default async function MotoTrackingPage({ searchParams }: PageProps<"/course-moto/suivi">) {
  const params = await searchParams;
  const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
  return (
    <>
      <SiteHeader active="moto" />
      <main id="main" className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 sm:py-10">
        <Tracking reference={one(params.ref).toUpperCase()} accessKey={one(params.cle)} isNew={one(params.nouvelle) === "1"} />
      </main>
      <SiteFooter />
    </>
  );
}
