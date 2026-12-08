import { redirect } from "next/navigation";
import Link from "next/link";
import { Logo } from "@/components/logo";
import { AssistantDock } from "@/components/assistant-panel";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { decodeSessionUser } from "@/lib/firebase-session";
import { readSession } from "@/lib/server-api";
import { ClientAuthForm } from "./client-auth-form";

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

  // `?inscription=1` (lien « Créer mon compte » du site) ouvre directement le
  // formulaire d'inscription, sans repasser par la connexion.
  const wanted = params.inscription ?? params.mode;
  const value = Array.isArray(wanted) ? wanted[0] : wanted;
  const initialMode =
    value === "1" || value === "inscription" || value === "signup"
      ? "signup"
      : "signin";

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
                Espace client
              </h1>
              <p className="text-xs text-muted">
                NATAPHIL GLOBAL LOGISTICS — Congo, Afrique et international
              </p>
            </div>
          </div>

          <p className="mt-5 text-sm leading-relaxed text-muted">
            Retrouvez tous vos colis, déposez une demande de livraison et suivez
            les devis de l’agence. Un seul compte, quel que soit le pays
            d’expédition.
          </p>

          <ClientAuthForm next={next} initialMode={initialMode} />
        </div>

        <p className="mt-5 text-center text-xs text-muted">
          Vous avez un reçu sous la main ?{" "}
          <Link href="/client" className="font-medium text-brand hover:underline">
            Suivre un colis
          </Link>
        </p>
      </main>

      <AssistantDock />

      <SiteFooter />
    </>
  );
}
