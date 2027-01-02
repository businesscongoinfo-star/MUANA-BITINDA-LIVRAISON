import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SignOutTo } from "@/components/shop-account-forms";
import { SceneVideo } from "@/components/dashboard/scene-video";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { button } from "@/app/fournisseur/styles";
import { getSiteSettings } from "@/lib/api";
import { PHONE_DISPLAY, telHref } from "@/lib/contact";
import { decodeSessionUser } from "@/lib/firebase-session";
import { currentLocale } from "@/lib/i18n/server";
import { readMoto, SPACES_DOOR } from "@/lib/moto/server";
import { motoTools } from "@/lib/moto/text";
import type { Spaces } from "@/lib/moto/types";
import { readSession } from "@/lib/server-api";
import { SpaceSignIn } from "./sign-in";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const { t } = motoTools(await currentLocale());
  return { title: t("door-title"), robots: { index: false } };
}

/**
 * Porte des motards et des e-commerçants.
 *
 * Une seule page pour les deux : le compte dit lui-même quel espace est le
 * sien. Ces comptes sont créés par la direction, il n'y a rien à ouvrir ici.
 */
export default async function SpacesDoor({ searchParams }: PageProps<"/espace-livraison">) {
  const raw = (await searchParams).next;
  const wanted = Array.isArray(raw) ? raw[0] : raw;
  const next = wanted && /^\/(motard|partenaire)(\/|\?|$)/.test(wanted) ? wanted : SPACES_DOOR;
  const site = await getSiteSettings();
  const { t } = motoTools(await currentLocale(site.defaultLocale));

  const session = await readSession();
  const user = decodeSessionUser(session.token);
  const spaces = user ? await readMoto<Spaces>("me").catch(() => null) : null;
  const mine = [
    spaces?.rider?.active ? "/motard" : null,
    spaces?.merchant?.active ? "/partenaire" : null,
  ].filter((path): path is string => path !== null);
  if (mine.length > 0) redirect(mine.find((path) => next.startsWith(path)) ? next : mine[0]);
  const suspended = Boolean(spaces && (spaces.rider || spaces.merchant));

  return (
    <>
      <SiteHeader site={site} />
      <main id="main" className="mx-auto grid w-full max-w-6xl flex-1 items-center gap-8 px-4 py-8 sm:px-6 sm:py-12 lg:grid-cols-2 lg:gap-14">
        <div className="min-w-0">
          <h1 className="text-3xl normal-case">{t("door-title")}</h1>
          {user ? (
            <>
              <p role="status" className="mt-3 max-w-xl text-[15px] leading-relaxed text-muted">
                {t(!spaces ? "door-unreachable" : suspended ? "door-suspended" : "door-none", { email: user.email ?? "" })}
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <SignOutTo href={SPACES_DOOR} className={button}>{t("other-account")}</SignOutTo>
                <a href={telHref(site.phone)} className="inline-flex min-h-11 items-center rounded-lg border border-line px-4 text-sm font-medium tabular-nums">
                  {PHONE_DISPLAY(site.phone)}
                </a>
              </div>
            </>
          ) : (
            <>
              <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-muted">{t("door-text")}</p>
              <SpaceSignIn next={next} />
            </>
          )}
        </div>
        <div className="rounded-2xl bg-[#0a2a1f] p-4 max-lg:hidden">
          <SceneVideo name="moto" className="h-96 w-full object-contain" />
        </div>
      </main>
      <SiteFooter site={site} compact />
    </>
  );
}
