import Image from "next/image";
import Link from "next/link";
import type { Metadata } from "next";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { currentLocale } from "@/lib/i18n/server";
import { dictionary } from "@/lib/i18n";

export const instant = false;

/**
 * Parcours fournisseur : les trois étapes, visibles depuis le header et tous
 * les CTA « ouvrir ma boutique ».
 *
 * Le bouton principal crée le compte (`/compte?inscription=1`) puis amène
 * directement au formulaire de boutique (`next=/fournisseur`) — un fournisseur
 * ne doit jamais chercher où s'inscrire.
 */
export async function generateMetadata(): Promise<Metadata> {
  const t = dictionary(await currentLocale()).shop;
  return { title: t.bvTitle, description: t.bvIntro };
}

export default async function BecomeVendorPage() {
  const locale = await currentLocale();
  const t = dictionary(locale).shop;

  const steps = [
    { title: t.bvStep1, text: t.bvStep1T },
    { title: t.bvStep2, text: t.bvStep2T },
    { title: t.bvStep3, text: t.bvStep3T },
  ];

  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6 sm:py-14">
        <div className="grid items-center gap-6 md:grid-cols-[1fr_1fr] md:gap-10">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{t.bvTitle}</h1>
            <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-muted">{t.bvIntro}</p>
          </div>
          <Image
            src="/3d/boutique.webp"
            alt=""
            width={1200}
            height={1000}
            priority
            unoptimized
            className="mx-auto w-full max-w-sm md:max-w-none"
          />
        </div>

        <ol className="mt-8 grid gap-4 sm:grid-cols-3">
          {steps.map((step, i) => (
            <li
              key={step.title}
              className="rounded-2xl border border-line bg-surface p-4"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-soft text-sm font-bold text-brand">
                {i + 1}
              </span>
              <h2 className="mt-3 text-base normal-case">{step.title}</h2>
              <p className="mt-1 text-[15px] leading-relaxed text-muted">{step.text}</p>
            </li>
          ))}
        </ol>

        <div className="mt-8 rounded-2xl border border-brand/40 bg-brand-soft/40 p-5 sm:p-6">
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href="/compte?inscription=1&next=/fournisseur"
              className="rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold hover:bg-brand-dark"
            >
              {t.bvCtaNew}
            </Link>
            <Link
              href="/login?espace=client&next=/fournisseur"
              className="rounded-xl border border-line bg-surface px-5 py-2.5 text-sm font-semibold hover:border-brand/50"
            >
              {t.bvCtaLogin}
            </Link>
            <Link href="/boutique" className="text-[13px] font-medium text-brand hover:underline">
              {t.allShops}
            </Link>
          </div>
          <p className="mt-3 text-[13px] text-muted">{t.bvNote}</p>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
