import Link from "next/link";
import { redirect } from "next/navigation";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import {
  ApiError,
  getSiteSettings,
  listClientShipments,
  listSupportThreads,
  type Shipment,
  type SupportThread,
} from "@/lib/api";
import { dictionary } from "@/lib/i18n";
import { currentLocale } from "@/lib/i18n/server";
import { readSession } from "@/lib/server-api";
import { SupportPanel } from "./support-client";

export const instant = false;
export const metadata = { title: "Support et réclamations" };

/**
 * Support de l'espace client.
 *
 * La page pré-charge les conversations et les colis (pour le sélecteur de
 * réclamation) ; les échanges suivants se font sans rechargement, avec le
 * jeton Firebase du navigateur.
 */
export default async function SupportPage() {
  const session = await readSession();
  if (!session.token) redirect("/compte?next=/compte/espace/support");

  const { features } = await getSiteSettings();
  const locale = await currentLocale();

  let threads: SupportThread[] = [];
  let shipments: Shipment[] = [];
  let error: string | null = null;

  try {
    [threads, shipments] = await Promise.all([
      listSupportThreads(session).catch(() => []),
      listClientShipments(session)
        .then((page) => page.data as Shipment[])
        .catch(() => []),
    ]);
  } catch (cause) {
    if (
      cause instanceof ApiError &&
      (cause.status === 401 || cause.status === 403)
    ) {
      redirect("/compte?next=/compte/espace/support");
    }
    error =
      cause instanceof ApiError
        ? cause.message
        : "Le support n’est pas joignable pour le moment.";
  }

  return (
    <>
      <SiteHeader active="client" />

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 sm:py-10">
        <nav className="text-xs text-muted">
          <Link href="/compte/espace" className="hover:text-brand-dark">
            Mon espace
          </Link>{" "}
          / <span className="text-foreground">Support</span>
        </nav>

        <header className="mt-3">
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
            Support et réclamations
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-muted">
            Posez votre question, déclarez un colis abîmé ou une livraison
            manquante. Chaque dossier reçoit une référence et une réponse
            écrite, conservée ici.
          </p>
        </header>

        {error && (
          <p role="alert" className="mt-4 rounded-xl border border-rose-500/30 bg-rose-500/15 p-3 text-xs text-rose-300">
            {error}
          </p>
        )}

        {!features.support && (
          <p className="mt-4 rounded-xl bg-amber-500/15 p-4 text-[15px] text-warn">
            {dictionary(locale).closed.support}
          </p>
        )}

        <div className="mt-6">
          <SupportPanel threads={threads} shipments={shipments} />
        </div>

        <p className="mt-8 rounded-xl border border-dashed border-line p-3 text-xs leading-relaxed text-muted">
          L’assistant répond à partir de vos colis enregistrés et des questions
          publiées. Il ne fixe ni prix ni remboursement : ces décisions
          appartiennent à l’équipe, qui répond dans la conversation.
        </p>
      </main>

      <SiteFooter />
    </>
  );
}
