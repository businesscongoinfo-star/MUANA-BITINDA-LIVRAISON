import { PageBanner } from "@/components/page-banner";
import { ClosedPage } from "@/components/closed-page";
import { getSiteSettings } from "@/lib/api";
import { Photo } from "@/components/photo";
import Link from "next/link";
import type { Metadata } from "next";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { currentLocale } from "@/lib/i18n/server";
import { dictionary } from "@/lib/i18n";
import { SHOP_OPEN, SHOP_SIGN_IN } from "@/lib/shop-account";

export const instant = false;

/**
 * Parcours fournisseur : les trois étapes, visibles depuis le header et tous
 * les CTA « ouvrir ma boutique ».
 *
 * Le bouton principal ouvre `/ouvrir-ma-boutique` : compte vendeur puis
 * boutique, sans passer par l'inscription des clients.
 */
export async function generateMetadata(): Promise<Metadata> {
  const t = dictionary(await currentLocale()).shop;
  return { title: t.bvTitle, description: t.bvIntro };
}

export default async function BecomeVendorPage() {
  const { features } = await getSiteSettings();
  const locale = await currentLocale();
  const t = dictionary(locale).shop;
  if (!features.shop || !features.vendorSignup) {
    return (
      <ClosedPage service="vendorSignup">
        <Link
          href={SHOP_SIGN_IN}
          className="inline-flex min-h-11 items-center rounded-lg border border-white/40 px-5 text-sm font-medium hover:border-white"
        >
          {t.bvCtaLogin}
        </Link>
      </ClosedPage>
    );
  }

  const steps = [
    { title: t.bvStep1, text: t.bvStep1T },
    { title: t.bvStep2, text: t.bvStep2T },
    { title: t.bvStep3, text: t.bvStep3T },
  ];

  return (
    <>
      <SiteHeader />
      <main id="main" className="flex-1">
        <PageBanner title={t.bvTitle} intro={t.bvIntro} scene="boutique">
          <div className="flex flex-wrap gap-3">
            <Link
              href={SHOP_OPEN}
              className="inline-flex min-h-12 items-center rounded-lg bg-brand px-6 text-[15px] font-semibold hover:bg-brand-light"
            >
              {t.bvCtaNew}
            </Link>
            <Link
              href={SHOP_SIGN_IN}
              className="inline-flex min-h-12 items-center rounded-lg border border-white/40 px-5 text-[15px] font-medium hover:border-white"
            >
              {t.bvCtaLogin}
            </Link>
          </div>
        </PageBanner>

        <div className="mx-auto grid w-full max-w-7xl items-center gap-10 px-4 py-12 sm:px-6 lg:grid-cols-2 lg:gap-16 lg:py-16">
          {/* Une vraie suite d'étapes : le trait relie ce qui s'enchaîne. */}
          <ol>
            {steps.map((step, index) => (
              <li key={step.title} className="relative flex gap-5 pb-8 last:pb-0">
                {index < steps.length - 1 && (
                  <span aria-hidden className="absolute bottom-0 left-5 top-10 w-px bg-line" />
                )}
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand text-base font-bold">
                  {index + 1}
                </span>
                <div>
                  <h2 className="pt-1.5 text-lg normal-case">{step.title}</h2>
                  <p className="mt-1 text-[15px] leading-relaxed text-muted">{step.text}</p>
                </div>
              </li>
            ))}
          </ol>
          <div>
            <Photo
              name="boutique-wax"
              rounded="rounded-2xl"
              sizes="(min-width: 1024px) 600px, 100vw"
              className="aspect-3/2 w-full"
            />
            <p className="mt-4 text-sm leading-relaxed text-muted">
              {t.bvNote}{" "}
              <Link href="/boutique" className="text-foreground underline underline-offset-4">
                {t.allShops}
              </Link>
            </p>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
