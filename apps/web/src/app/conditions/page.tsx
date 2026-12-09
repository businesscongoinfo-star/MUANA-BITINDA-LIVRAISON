import type { Metadata } from "next";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { getSiteSettings, postalAddress } from "@/lib/api";
import { currentLocale } from "@/lib/i18n/server";
import { dictionary } from "@/lib/i18n";

export const instant = false;

export const metadata: Metadata = {
  title: "Conditions d’utilisation",
  description:
    "Règles d’expédition, objets interdits, responsabilité, réclamations et utilisation de l’espace client.",
};

/**
 * Conditions d'utilisation.
 *
 * Le texte juridique vit dans le dictionnaire (`legal.terms`) : chaque section
 * est un titre + une liste de paragraphes, ce qui permet de le traduire sans
 * dupliquer la mise en page. Le HTML reste ici, le contenu non.
 */
export default async function TermsPage() {
  const site = await getSiteSettings();
  const locale = await currentLocale(site.defaultLocale);
  const terms = dictionary(locale).legal.terms;
  const contact = site.supportEmail ?? site.email;
  /**
   * Les gabarits (`{brand}`, `{email}`) sont remplis depuis les Réglages :
   * sans cela, la page affichait littéralement « {brand} organise… ».
   */
  const fill = (value: string) =>
    value
      .replaceAll("{brand}", site.brandName)
      .replaceAll("{email}", contact)
      .replaceAll("{address}", postalAddress(site));

  return (
    <>
      <SiteHeader />

      <main className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-brand">
          {terms.kicker}
        </p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
          {terms.title}
        </h1>
        <p className="mt-2 text-sm text-muted">
          {terms.version} · {site.brandName}
        </p>

        <div className="mt-6 space-y-5 text-sm leading-relaxed text-muted [&_h2]:mt-6 [&_h2]:text-sm [&_h2]:font-semibold [&_h2]:text-foreground [&_li]:mt-1 [&_ul]:mt-2 [&_ul]:list-disc [&_ul]:pl-5">
          {terms.sections.map((section) => (
            <section key={section.heading} id={section.id}>
              <h2>{section.heading}</h2>
              {section.paragraphs?.map((paragraph, index) => (
                <p key={index} className={index > 0 ? "mt-2" : undefined}>
                  {fill(paragraph)}
                </p>
              ))}
              {section.bullets && (
                <ul>
                  {section.bullets.map((item) => (
                    <li key={item}>{fill(item)}</li>
                  ))}
                </ul>
              )}
              {section.after?.map((paragraph, index) => (
                <p key={`after-${index}`} className="mt-2">
                  {fill(paragraph)}
                </p>
              ))}
            </section>
          ))}
        </div>
      </main>

      <SiteFooter />
    </>
  );
}
