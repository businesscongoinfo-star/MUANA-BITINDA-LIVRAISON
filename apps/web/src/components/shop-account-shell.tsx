import type { ReactNode } from "react";
import { Photo } from "@/components/photo";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { dictionary } from "@/lib/i18n";
import type { Locale } from "@mb/shared";

/**
 * Cadre commun des pages de compte boutique : le formulaire d'un côté, la
 * boutique de l'autre. Sur téléphone, le formulaire passe en premier.
 */
export function ShopAccountShell({
  locale,
  title,
  intro,
  showBenefits = true,
  children,
}: {
  locale: Locale;
  title: string;
  intro: string;
  /** Les avantages s'adressent à qui ouvre une boutique, pas à un employé invité. */
  showBenefits?: boolean;
  children: ReactNode;
}) {
  const t = dictionary(locale).shopAccount;

  return (
    <>
      <SiteHeader />
      <main
        id="main"
        className="mx-auto grid w-full max-w-6xl flex-1 gap-8 px-4 py-8 sm:px-6 sm:py-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] lg:gap-14"
      >
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight normal-case sm:text-3xl">
            {title}
          </h1>
          <p className="mt-2 max-w-xl text-[15px] leading-relaxed text-muted">{intro}</p>
          <div className="mt-7">{children}</div>
        </div>

        <aside className="min-w-0 lg:pt-2">
          <Photo
            name="boutique-wax"
            rounded="rounded-2xl"
            sizes="(min-width: 1024px) 384px, 100vw"
            className="aspect-3/2 w-full lg:aspect-4/5"
          />
          {showBenefits && (
            <>
              <h2 className="mt-5 text-base font-semibold normal-case">{t.whyTitle}</h2>
              <ul className="mt-2 divide-y divide-line text-[15px] text-muted">
                {[t.why1, t.why2, t.why3].map((line) => (
                  <li key={line} className="py-2.5">
                    {line}
                  </li>
                ))}
              </ul>
            </>
          )}
        </aside>
      </main>
      <SiteFooter />
    </>
  );
}
