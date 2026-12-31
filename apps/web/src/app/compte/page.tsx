import { redirect } from "next/navigation";
import Link from "next/link";
import { Logo } from "@/components/logo";
import { AssistantDock } from "@/components/assistant-panel";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { decodeSessionUser } from "@/lib/firebase-session";
import { readSession } from "@/lib/server-api";
import { ClientAuthForm } from "./client-auth-form";
import { currentLocale } from "@/lib/i18n/server";
import { dictionary } from "@/lib/i18n";
import { isShopPath, SHOP_OPEN } from "@/lib/shop-account";

export const instant = false;
export const metadata = { title: "Mon compte client" };

/**
 * Entrée de l'espace client.
 *
 * Sert deux choses :
 *  - **connecté** : le client est renvoyé vers son tableau de bord, sans lui
 *    remontrer un formulaire de connexion ;
 *  - **anonyme** : connexion ou inscription en ligne.
 *
 * Le lien « Espace client » du site pointe vers `/client` (suivi vérifié par
 * reçu). Celui-ci est le compte permanent, qui liste *tous* les colis.
 */
export default async function AccountEntry({
  searchParams,
}: PageProps<"/compte">) {
  const params = await searchParams;
  const raw = params.next;
  const requested = (Array.isArray(raw) ? raw[0] : raw) ?? "/compte/espace";
  const next =
    requested.startsWith("/") && !requested.startsWith("//")
      ? requested
      : "/compte/espace";

  // Une boutique n'ouvre pas un compte client : elle a son propre parcours.
  if (isShopPath(next)) redirect(SHOP_OPEN);

  // `?inscription=1` (lien « Créer mon compte » du site) ouvre directement le
  // formulaire d'inscription, sans repasser par la connexion.
  const wanted = params.inscription ?? params.mode;
  const value = Array.isArray(wanted) ? wanted[0] : wanted;
  const initialMode =
    value === "1" || value === "inscription" || value === "signup"
      ? "signup"
      : "signin";

  const locale = await currentLocale();
  const t = dictionary(locale).accountPage;
  const session = await readSession();
  if (session.token && decodeSessionUser(session.token)) {
    redirect(next);
  }

  return (
    <>
      <SiteHeader active="client" />

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-10 sm:px-6 sm:py-14">
        <div className="rounded-2xl border border-line bg-surface p-6 shadow-sm sm:p-8">
          <div className="flex items-center gap-3">
            <Logo size="md" priority />
            <div>
              <h1 className="text-lg font-semibold tracking-tight">
                {t.title}
              </h1>
              <p className="text-xs text-muted">
                {t.subtitle}
              </p>
            </div>
          </div>

          <p className="mt-5 text-sm leading-relaxed text-muted">
            {t.intro}
          </p>

          {params.supprime === "1" && (
            <p role="status" className="mb-4 mt-4 rounded-lg bg-emerald-500/12 px-4 py-3 text-sm text-ok">
              {dictionary(locale).clientSpace.deletion.done}
            </p>
          )}

          <ClientAuthForm next={next} initialMode={initialMode} locale={locale} />
        </div>

        <p className="mt-5 text-center text-xs text-muted">
          {t.hasReceipt}{" "}
          <Link href="/client" className="font-medium text-brand hover:underline">
            {t.trackParcel}
          </Link>
        </p>
      </main>

      <AssistantDock locale={locale} />

      <SiteFooter />
    </>
  );
}
