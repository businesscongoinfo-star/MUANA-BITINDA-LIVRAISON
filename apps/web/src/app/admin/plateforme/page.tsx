import Link from "next/link";
import { IconArrowRight } from "@/components/icons";
import { card, cardTitle } from "@/app/fournisseur/styles";
import { getSiteSettings } from "@/lib/api";
import { adminText } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";
import { IdentityForm, LogoForm, ModuleSwitches } from "./platform-client";

export const instant = false;
export const metadata = { title: "Identité et modules" };

const LISTS = [
  ["/admin/customers", "plateforme/lien-clients"],
  ["/admin/boutiques", "plateforme/lien-boutiques"],
  ["/admin/team", "plateforme/lien-equipe"],
  ["/admin/boutique", "plateforme/lien-articles"],
  ["/admin/agencies", "plateforme/lien-agences"],
  ["/admin/faq", "plateforme/lien-faq"],
] as const;

/** Nom, logo et parties ouvertes du site (`settings.manage`, vérifié par l'API). */
export default async function PlatformPage() {
  const text = adminText(await currentLocale());
  const site = await getSiteSettings();

  return (
    <>
      <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{text("plateforme/titre")}</h1>
      <p className="mt-1 max-w-2xl text-sm text-muted">{text("plateforme/intro")}</p>

      <section className={`${card} mt-6 p-5 sm:p-6`}>
        <h2 className={cardTitle}>{text("plateforme/identite")}</h2>
        <p className="mt-1 max-w-2xl text-sm text-muted">{text("plateforme/identite-aide")}</p>
        <div className="mt-5 grid gap-8 lg:grid-cols-2">
          <IdentityForm name={site.brandName} shortName={site.shortName} />
          <LogoForm version={site.logoVersion} />
        </div>
      </section>

      <section className={`${card} mt-6`}>
        <div className="p-5 pb-3 sm:px-6">
          <h2 className={cardTitle}>{text("plateforme/modules")}</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted">{text("plateforme/modules-aide")}</p>
        </div>
        <ModuleSwitches features={site.features} />
      </section>

      <section className={`${card} mt-6 p-5 sm:p-6`}>
        <h2 className={cardTitle}>{text("plateforme/bloquer")}</h2>
        <p className="mt-1 text-sm text-muted">{text("plateforme/bloquer-aide")}</p>
        <ul className="mt-3 grid gap-x-6 sm:grid-cols-2">
          {LISTS.map(([href, key]) => (
            <li key={href}>
              <Link
                href={href}
                className="flex min-h-11 items-center justify-between gap-3 text-[15px] hover:text-brand-dark"
              >
                {text(key)}
                <IconArrowRight className="size-4 shrink-0 text-muted" />
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
