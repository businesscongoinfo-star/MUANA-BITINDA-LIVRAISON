import Link from "next/link";
import { Suspense } from "react";
import type { Metadata } from "next";
import { Logo } from "@/components/logo";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { AssistantPanel } from "@/components/assistant-panel";
import { ClientLoginForm } from "./client-login-form";
import { LoginForm } from "./login-form";
import { currentLocale } from "@/lib/i18n/server";
import { dictionary } from "@/lib/i18n";
import { redirect } from "next/navigation";
import { isShopPath, SHOP_SIGN_IN } from "@/lib/shop-account";
import { branded } from "@/lib/brand";

// Page dépendant de `searchParams` (onglet et retour) : rendue à la requête,
// comme les autres pages qui lisent la session ou les paramètres.
export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  await currentLocale();
  return {
    title: "Connexion",
    description:
      branded("Connexion à l’espace client NATAPHIL GLOBAL LOGISTICS : vos colis, vos demandes et la messagerie avec l’équipe. Aide immédiate par l’assistant, ticket si besoin."),
  };
}

/**
 * Entrée commune du site : **client** et **personnel**.
 *
 * Avant, cette page ne parlait qu'à l'équipe (« Espace administration ») :
 * un client qui cherchait à se connecter tombait sur un formulaire qui ne le
 * concernait pas. Les deux accès partagent maintenant le même écran, avec
 * l'onglet client sélectionné par défaut quand on arrive du site public.
 *
 * Les paramètres sont lus en `searchParams` (rendu à la requête) : l'onglet
 * actif est donc dans l'URL, partageable, et le retour après connexion aussi.
 */
export default async function LoginPage({
  searchParams,
}: PageProps<"/login">) {
  const params = await searchParams;
  const locale = await currentLocale();
  const t = dictionary(locale).loginPage;
  const rawTab = params.espace ?? params.tab;
  const tab = (Array.isArray(rawTab) ? rawTab[0] : rawTab) === "personnel"
    ? "personnel"
    : "client";

  const rawNext = params.next;
  // Une boutique a sa propre porte : anciens liens et favoris y sont renvoyés.
  const wanted = Array.isArray(rawNext) ? rawNext[0] : rawNext;
  if (rawTab === "boutique" || (tab === "client" && isShopPath(wanted))) {
    redirect(
      isShopPath(wanted)
        ? `${SHOP_SIGN_IN}?next=${encodeURIComponent(wanted!)}`
        : SHOP_SIGN_IN,
    );
  }

  const next = (() => {
    const value = Array.isArray(rawNext) ? rawNext[0] : rawNext;
    const safe =
      value?.startsWith("/") && !value.startsWith("//") ? value : null;
    // Une destination d'administration n'a pas de sens pour un client : il y
    // serait renvoyé vers cette page en boucle. Le lien « Accès équipe » de
    // l'ancienne page peut encore traîner avec `?next=/admin`.
    if (tab === "client" && safe?.startsWith("/admin")) return "/compte/espace";
    return safe ?? (tab === "personnel" ? "/admin" : "/compte/espace");
  })();

  return (
    <>
      <SiteHeader />

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6 sm:py-12">
        <div className="grid gap-6 lg:grid-cols-[1fr_0.95fr] lg:items-start lg:gap-8">
          {/* ---------------------------------------------------------------- */}
          {/* Connexion / inscription                                          */}
          {/* ---------------------------------------------------------------- */}
          {/* `min-w-0` sur les deux colonnes : sans cela, la largeur minimale
              de l'assistant (boutons, en-tête) élargissait la grille et faisait
              déborder la page de 47 px sur un écran de 320 px. */}
          <div className="min-w-0 rounded-2xl border border-line bg-surface p-5 shadow-sm sm:p-7">
            <div className="flex items-center gap-3">
              <Logo size="md" priority />
              <div>
                <h1 className="text-lg font-semibold tracking-tight">
                  {tab === "personnel"
                    ? t.staffTitle
                    : t.clientTitle}
                </h1>
              </div>
            </div>

            <nav
              className="mt-5 grid grid-cols-3 gap-1 rounded-xl bg-background p-1"
              aria-label={t.accountTypeLabel}
            >
              <Link
                href={`/login?espace=client&next=${encodeURIComponent(
                  tab === "client" ? next : "/compte/espace",
                )}`}
                aria-current={tab === "client" ? "page" : undefined}
                className={`rounded-lg px-3 py-2 text-center text-sm font-semibold transition-colors ${
                  tab === "client"
                    ? "bg-surface text-brand-dark shadow-sm"
                    : "text-muted hover:text-foreground"
                }`}
              >
                {t.clientTab}
              </Link>
              <Link
                href={SHOP_SIGN_IN}
                className="rounded-lg px-3 py-2 text-center text-sm font-semibold text-muted transition-colors hover:text-foreground"
              >
                {dictionary(locale).shopAccount.tab}
              </Link>
              <Link
                href={`/login?espace=personnel&next=${encodeURIComponent(
                  tab === "personnel" ? next : "/admin",
                )}`}
                aria-current={tab === "personnel" ? "page" : undefined}
                className={`rounded-lg px-3 py-2 text-center text-sm font-semibold transition-colors ${
                  tab === "personnel"
                    ? "bg-surface text-brand-dark shadow-sm"
                    : "text-muted hover:text-foreground"
                }`}
              >
                {t.staffTab}
              </Link>
            </nav>

            {tab === "client" ? (
              <>
                <p className="mt-4 text-sm leading-relaxed text-muted">
                  {t.clientIntro}
                </p>

                <Suspense
                  fallback={
                    <p className="mt-5 text-sm text-muted">{t.loading}</p>
                  }
                >
                  <ClientLoginForm next={next} locale={locale} />
                </Suspense>

                <div className="mt-4 rounded-xl border border-line bg-background p-3 text-[13px] leading-relaxed text-muted">
                  {t.clientNote}
                </div>

              </>
            ) : (
              <>
                <p className="mt-4 text-sm leading-relaxed text-muted">
                  {t.staffIntro}
                </p>
                <Suspense
                  fallback={
                    <p className="mt-5 text-sm text-muted">{t.loading}</p>
                  }
                >
                  <LoginForm locale={locale} />
                </Suspense>
              </>
            )}

            <p className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-[13px] text-muted">
              <Link href="/" className="hover:text-foreground">
                {t.backToSite}
              </Link>
              {tab === "client" && (
                <Link
                  href={`/login?espace=personnel&next=${encodeURIComponent(
                    "/admin",
                  )}`}
                  className="hover:text-foreground"
                >
                  {t.staffLink}
                </Link>
              )}
            </p>
          </div>

          {/* ---------------------------------------------------------------- */}
          {/* Aide immédiate                                                   */}
          {/* ---------------------------------------------------------------- */}
          <div className="min-w-0 space-y-4">
            <div className="rounded-2xl border border-brand/15 bg-brand-soft/40 p-4">
              <h2 className="text-sm font-semibold text-brand-dark">
                {t.helpTitle}
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                {t.helpIntro}{" "}
                <span className="font-mono">SUP-…</span> {t.helpIntroTail}
              </p>
            </div>

            <AssistantPanel locale={locale} />
          </div>
        </div>

        <p className="mt-6 text-center text-xs text-muted">
          {t.publicTrackingLead} ·{" "}
          <Link href="/suivi" className="font-medium text-brand hover:underline">
            {t.publicTrackingLink}
          </Link>
        </p>
      </main>

      <SiteFooter />
    </>
  );
}
