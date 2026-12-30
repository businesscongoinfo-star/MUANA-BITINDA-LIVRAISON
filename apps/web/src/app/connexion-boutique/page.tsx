import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ShopSignInForm } from "@/components/shop-account-forms";
import { ShopAccountShell } from "@/components/shop-account-shell";
import { decodeSessionUser } from "@/lib/firebase-session";
import { dictionary } from "@/lib/i18n";
import { currentLocale } from "@/lib/i18n/server";
import { readSession } from "@/lib/server-api";
import { shopReturn } from "@/lib/shop-account";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = dictionary(await currentLocale()).shopAccount;
  return { title: t.loginTitle, description: t.loginIntro };
}

/** Connexion d'une boutique, séparée de la connexion client. */
export default async function ShopSignInPage({
  searchParams,
}: PageProps<"/connexion-boutique">) {
  const next = shopReturn((await searchParams).next);
  const locale = await currentLocale();
  const t = dictionary(locale).shopAccount;
  if (decodeSessionUser((await readSession()).token)) redirect(next);

  return (
    <ShopAccountShell locale={locale} title={t.loginTitle} intro={t.loginIntro}>
      <ShopSignInForm next={next} locale={locale} />
    </ShopAccountShell>
  );
}
