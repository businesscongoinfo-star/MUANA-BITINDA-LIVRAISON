import type { Metadata } from "next";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { getSiteSettings, postalAddress } from "@/lib/api";
import { currentLocale } from "@/lib/i18n/server";
import { dictionary } from "@/lib/i18n";

export const instant = false;

export const metadata: Metadata = {
  title: "Politique de confidentialité",
  description:
    "Quelles données nous traitons pour acheminer un colis, pourquoi, combien de temps, et comment exercer vos droits.",
};

/**
 * Politique de confidentialité.
 *
 * Même principe que les conditions : le texte vient du dictionnaire, la page
 * ne garde que la structure. Les coordonnées (`{address}`, `{email}`) sont
 * injectées depuis les réglages du site.
 */
export default async function PrivacyPage() {
  const site = await getSiteSettings();
  const locale = await currentLocale(site.defaultLocale);
  const privacy = dictionary(locale).legal.privacy;
  const contact = site.supportEmail ?? site.email;

  return (
    <>
      <SiteHeader />

      <main className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-brand">
          {privacy.kicker}
        </p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
          {privacy.title}
        </h1>
        <p className="mt-2 text-sm text-muted">{privacy.updated}</p>

        <div className="prose-sm mt-6 space-y-5 text-sm leading-relaxed text-muted [&_h2]:mt-6 [&_h2]:text-sm [&_h2]:font-semibold [&_h2]:text-foreground [&_li]:mt-1 [&_ul]:mt-2 [&_ul]:list-disc [&_ul]:pl-5">
          {privacy.sections.map((section) => (
            <section key={section.heading} id={section.id}>
              <h2>{section.heading}</h2>
              {section.paragraphs?.map((paragraph, index) => (
                <p key={index} className={index > 0 ? "mt-2" : undefined}>
                  {paragraph
                    .replaceAll("{brand}", site.brandName)
                    .replaceAll("{address}", postalAddress(site))
                    .replaceAll("{email}", contact)}
                </p>
              ))}
              {section.bullets && (
                <ul>
                  {section.bullets.map((item) => (
                    <li key={item}>
                      {item
                        .replaceAll("{brand}", site.brandName)
                        .replaceAll("{email}", contact)}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </div>
      </main>

      <SiteFooter />
    </>
  );
}
