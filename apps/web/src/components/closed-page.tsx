import type { ReactNode } from "react";
import { PageBanner } from "@/components/page-banner";
import { SiteFooter, SiteHeader, type Section } from "@/components/site-chrome";
import { getSiteSettings } from "@/lib/api";
import { PHONE_DISPLAY, telHref } from "@/lib/contact";
import { dictionary } from "@/lib/i18n";
import { currentLocale } from "@/lib/i18n/server";

/** Page d'un service que l'administration a fermé, avec de quoi nous joindre. */
export async function ClosedPage({
  service,
  active,
  children,
}: {
  service: "shop" | "vendorSignup" | "moto";
  active?: Section;
  children?: ReactNode;
}) {
  const site = await getSiteSettings();
  const t = dictionary(await currentLocale(site.defaultLocale));
  return (
    <>
      <SiteHeader active={active} site={site} />
      <main className="flex-1">
        <PageBanner title={t.closed[service].title} intro={t.closed[service].text} photo={service === "moto" ? "livraison-moto" : "boutique-wax"}>
          <div className="flex flex-wrap gap-3">
            <a
              href={telHref(site.phone)}
              className="inline-flex min-h-11 items-center rounded-lg bg-brand px-5 text-sm font-semibold tabular-nums hover:bg-brand-light"
            >
              {t.nav.call} {PHONE_DISPLAY(site.phone)}
            </a>
            {children}
          </div>
        </PageBanner>
      </main>
      <SiteFooter site={site} />
    </>
  );
}
