import Link from "next/link";
import { Suspense } from "react";
import type { Metadata } from "next";
import { Logo } from "@/components/logo";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { AssistantPanel } from "@/components/assistant-panel";
import { ClientLoginForm } from "./client-login-form";
import { LoginForm } from "./login-form";

// Page dépendant de `searchParams` (onglet et retour) : rendue à la requête,
// comme les autres pages qui lisent la session ou les paramètres.
export const instant = false;

export const metadata: Metadata = {
  title: "Connexion",
  description:
    "Connexion à l’espace client NATAPHIL GLOBAL LOGISTICS : vos colis, vos demandes et la messagerie avec l’équipe. Aide immédiate par l’assistant, ticket si besoin.",
};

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
  const rawTab = params.espace ?? params.tab;
  const tab = (Array.isArray(rawTab) ? rawTab[0] : rawTab) === "personnel"
    ? "personnel"
    : "client";

  const rawNext = params.next;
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
          <div className="rounded-2xl border border-line bg-surface p-5 shadow-sm sm:p-7">
            <div className="flex items-center gap-3">
              <Logo size="md" priority />
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand">
                  NATAPHIL GLOBAL LOGISTICS
                </p>
                <h1 className="text-lg font-semibold tracking-tight">
                  {tab === "personnel"
                    ? "Connexion du personnel"
                    : "Votre espace client"}
                </h1>
              </div>
            </div>

            <nav
              className="mt-5 grid grid-cols-2 gap-1 rounded-xl bg-background p-1"
              aria-label="Type de compte"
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
                Client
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
                Personnel
              </Link>
            </nav>

            {tab === "client" ? (
              <>
                <p className="mt-4 text-sm leading-relaxed text-muted">
                  Retrouvez tous vos colis — y compris ceux déposés au guichet
                  avec votre e-mail ou votre téléphone —, vos demandes de devis
                  et la messagerie avec l’équipe.
                </p>

                <Suspense
                  fallback={
                    <p className="mt-5 text-sm text-muted">Chargement…</p>
                  }
                >
                  <ClientLoginForm next={next} />
                </Suspense>

                <div className="mt-4 rounded-xl border border-line bg-background p-3 text-[11px] leading-relaxed text-muted">
                  La création de compte demande aussi un numéro de téléphone :
                  c’est lui qui rattache vos colis déposés en agence. Vous
                  recevez vos colis même sans compte, avec votre reçu.
                </div>
              </>
            ) : (
              <>
                <p className="mt-4 text-sm leading-relaxed text-muted">
                  Accès réservé à l’équipe : agents, agences et administration.
                  Les droits de chacun sont attribués depuis le tableau de bord.
                </p>
                <Suspense
                  fallback={
                    <p className="mt-5 text-sm text-muted">Chargement…</p>
                  }
                >
                  <LoginForm />
                </Suspense>
              </>
            )}

            <p className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-[11px] text-muted">
              <Link href="/" className="hover:text-foreground">
                ← Retour au site
              </Link>
              {tab === "client" && (
                <Link
                  href={`/login?espace=personnel&next=${encodeURIComponent(
                    "/admin",
                  )}`}
                  className="hover:text-foreground"
                >
                  Accès équipe →
                </Link>
              )}
            </p>
          </div>

          {/* ---------------------------------------------------------------- */}
          {/* Aide immédiate                                                   */}
          {/* ---------------------------------------------------------------- */}
          <div className="space-y-4">
            <div className="rounded-2xl border border-brand/15 bg-brand-soft/40 p-4">
              <h2 className="text-sm font-semibold text-brand-dark">
                Besoin d’aide avant de vous connecter ?
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                L’assistant répond tout de suite (horaires, bureaux, délais,
                suivi, compte). S’il ne sait pas, il ouvre un ticket : vous
                recevez une référence <span className="font-mono">SUP-…</span>{" "}
                à citer au téléphone, et l’équipe répond par e-mail.
              </p>
            </div>

            <AssistantPanel />
          </div>
        </div>

        <p className="mt-6 text-center text-xs text-muted">
          Le suivi public reste accessible sans compte ·{" "}
          <Link href="/suivi" className="font-medium text-brand hover:underline">
            suivre un colis
          </Link>
        </p>
      </main>

      <SiteFooter />
    </>
  );
}
