import { ClosedPage } from "@/components/closed-page";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { VendorApplyForm } from "@/app/fournisseur/vendor-dashboard";
import { ShopSignUpForm, SignOutTo } from "@/components/shop-account-forms";
import { ShopAccountShell } from "@/components/shop-account-shell";
import { getSiteSettings, getVendorSession } from "@/lib/api";
import { decodeSessionUser } from "@/lib/firebase-session";
import { dictionary } from "@/lib/i18n";
import { currentLocale } from "@/lib/i18n/server";
import { readSession } from "@/lib/server-api";
import { SHOP_HOME, SHOP_SIGN_IN } from "@/lib/shop-account";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = dictionary(await currentLocale()).shopAccount;
  return { title: t.openTitle, description: t.openIntro };
}

/**
 * Ouverture d'une boutique, de bout en bout : le compte, puis la boutique.
 *
 * L'étape vient de la session, pas de l'adresse : qui s'arrête après la
 * première retrouve la seconde en revenant.
 */
export default async function OpenShopPage() {
  const locale = await currentLocale();
  const t = dictionary(locale).shopAccount;
  const session = await readSession();
  const user = decodeSessionUser(session.token);

  if (user) {
    const current = await getVendorSession(session).catch(() => null);
    if (current?.vendor) redirect(SHOP_HOME);
  }

  const { features } = await getSiteSettings();
  if (!features.shop || !features.vendorSignup) return <ClosedPage service="vendorSignup" />;

  const step = user ? 2 : 1;
  const steps = [t.stepAccount, t.stepShop];

  return (
    <ShopAccountShell locale={locale} title={t.openTitle} intro={t.openIntro}>
      <ol className="mb-6 flex max-w-xl gap-3" aria-label={t.stepOf.replace("{n}", String(step))}>
        {steps.map((label, index) => {
          const reached = index < step;
          return (
            <li
              key={label}
              aria-current={index + 1 === step ? "step" : undefined}
              className={`flex-1 border-t-2 pt-2 text-sm ${
                reached ? "border-brand font-medium text-foreground" : "border-line text-muted"
              }`}
            >
              {index + 1}. {label}
            </li>
          );
        })}
      </ol>

      {user ? (
        <>
          <p className="mb-4 max-w-xl text-[15px] text-muted">{t.shopHint}</p>
          <VendorApplyForm contactName={user.name ?? ""} />
          <p className="mt-4 flex flex-wrap items-center gap-x-3 text-sm text-muted">
            {user.email && t.connectedAs.replace("{email}", user.email)}
            <SignOutTo href={SHOP_SIGN_IN}>{t.switchAccount}</SignOutTo>
          </p>
        </>
      ) : (
        <>
          <p className="mb-4 max-w-xl text-[15px] text-muted">{t.accountHint}</p>
          <ShopSignUpForm locale={locale} />
        </>
      )}
    </ShopAccountShell>
  );
}
