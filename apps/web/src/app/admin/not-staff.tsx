import Link from "next/link";
import { button, ghost } from "@/app/fournisseur/styles";
import { SignOutTo } from "@/components/shop-account-forms";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { dictionary } from "@/lib/i18n";
import { currentLocale } from "@/lib/i18n/server";
import { SPACES_DOOR } from "@/lib/moto/server";
import { motoTools } from "@/lib/moto/text";
import { SHOP_HOME } from "@/lib/shop-account";

/** Compte client ou boutique à la porte du personnel, ou accès coupé par la direction. */
export async function NotStaff({ email, disabled = false }: { email: string; disabled?: boolean }) {
  const locale = await currentLocale();
  const t = dictionary(locale).shopAccount;
  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto w-full max-w-xl flex-1 px-4 py-14 sm:px-6">
        <h1 className="text-2xl font-semibold tracking-tight normal-case">{disabled ? t.staffClosedTitle : t.staffOnlyTitle}</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-muted">
          {(disabled ? t.staffClosedText : t.staffOnlyText).replace("{email}", email)}
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <SignOutTo href="/login?espace=personnel" className={button}>
            {t.signOut}
          </SignOutTo>
          {!disabled && (
            <>
              <Link href="/compte/espace" className={ghost}>{t.goClientSpace}</Link>
              <Link href={SHOP_HOME} className={ghost}>{t.goShopSpace}</Link>
              <Link href={SPACES_DOOR} className={ghost}>{motoTools(locale).t("door-title")}</Link>
            </>
          )}
        </div>
      </main>
      <SiteFooter compact />
    </>
  );
}
