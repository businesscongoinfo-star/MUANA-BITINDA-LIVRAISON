import Link from "next/link";
import { redirect } from "next/navigation";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { ClientShopConversations } from "@/components/shop-contact";
import { ApiError, listClientConversations, type ClientConversation } from "@/lib/api";
import { readSession } from "@/lib/server-api";

export const instant = false;
export const metadata = { title: "Mes messages avec les boutiques" };

/**
 * Messages du client avec les boutiques.
 *
 * Une page à part plutôt qu'un panneau de l'espace client : une conversation
 * se lit en hauteur, sur téléphone surtout, et elle doit pouvoir être ouverte
 * depuis un e-mail (`/compte/espace/messages`) sans faire défiler un tableau
 * de bord entier.
 *
 * `?vendor=<adresse>` présélectionne la conversation d'une boutique : le lien
 * « Contacter la boutique » d'une commande y mène directement.
 */
export default async function ClientMessagesPage({
  searchParams,
}: {
  searchParams: Promise<{ vendor?: string }>;
}) {
  const session = await readSession();
  if (!session.token) redirect("/compte?next=/compte/espace/messages");

  const params = await searchParams;
  let conversations: ClientConversation[] = [];
  let error: string | null = null;

  try {
    const result = await listClientConversations(session);
    conversations = result.data;
  } catch (cause) {
    if (cause instanceof ApiError && (cause.status === 401 || cause.status === 403)) {
      redirect("/compte?next=/compte/espace/messages");
    }
    error =
      cause instanceof ApiError
        ? cause.message
        : "Vos conversations sont momentanément indisponibles.";
  }

  // La boutique demandée passe en tête : c'est celle qu'on venait voir.
  if (params.vendor) {
    const wanted = params.vendor;
    conversations = [
      ...conversations.filter((row) => row.vendorSlug === wanted),
      ...conversations.filter((row) => row.vendorSlug !== wanted),
    ];
  }

  return (
    <>
      <SiteHeader active="client" />

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6 sm:py-10">
        <nav className="text-xs text-muted">
          <Link href="/compte/espace" className="hover:text-brand-dark">
            Mon espace
          </Link>{" "}
          / <span className="text-foreground">Messages boutiques</span>
        </nav>

        <header className="mt-3 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
              Mes messages avec les boutiques
            </h1>
            <p className="mt-1 max-w-2xl text-sm text-muted">
              Vos questions sur un article, les réponses des vendeurs et leurs
              disponibilités, conservées au même endroit.
            </p>
          </div>
          <Link
            href="/boutique"
            className="rounded-xl bg-brand px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-dark"
          >
            Parcourir la boutique
          </Link>
        </header>

        {error && (
          <p className="mt-4 rounded-xl border border-rose-500/30 bg-rose-500/15 p-3 text-xs text-rose-300">
            {error}
          </p>
        )}

        <div className="mt-5">
          {conversations.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-line bg-surface p-8 text-center">
              <p className="text-sm font-medium">Aucune conversation pour le moment.</p>
              <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-muted">
                Ouvrez la page d’un article et cliquez sur « Écrire à la
                boutique » : votre question arrive directement chez le vendeur,
                et sa réponse s’affiche ici.
              </p>
              <Link
                href="/boutique"
                className="mt-4 inline-block rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-dark"
              >
                Voir les articles
              </Link>
            </div>
          ) : (
            <ClientShopConversations conversations={conversations} />
          )}
        </div>
      </main>

      <SiteFooter />
    </>
  );
}
