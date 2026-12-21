import Link from "next/link";
import { ApiError, listVendorConversations, type VendorConversation } from "@/lib/api";
import { readSession } from "@/lib/server-api";
import { loadVendor } from "../data";
import { VendorMessages } from "./messages-client";

export const instant = false;
export const metadata = { title: "Messages clients" };

/**
 * Messages des clients, côté boutique.
 *
 * Accessible à toute l'équipe active (propriétaire ou membre) : répondre à une
 * question sur un article fait partie de la préparation des commandes. Les
 * conversations sont retrouvées par le compte connecté, jamais par un
 * identifiant de boutique reçu du navigateur.
 */
export default async function VendorMessagesPage() {
  const context = await loadVendor();
  if (!context) {
    return (
      <div className="rounded-xl border border-line bg-surface p-6">
        <h1 className="text-lg font-semibold">Ouvrez votre boutique</h1>
        <p className="mt-1 text-sm text-muted">
          Les messages des clients apparaîtront ici dès que votre boutique sera
          ouverte.
        </p>
        <Link
          href="/fournisseur"
          className="mt-4 inline-block rounded-lg bg-brand px-3 py-2 text-[11px] font-semibold text-white"
        >
          Ouvrir ma boutique
        </Link>
      </div>
    );
  }

  // La lecture passe par la session du cookie, comme le reste du back-office :
  // l'API retrouve la boutique par le compte, jamais par l'URL.
  const session = await readSession();
  let conversations: VendorConversation[] = [];
  let error: string | null = null;
  try {
    conversations = await listVendorConversations(session);
  } catch (cause) {
    error =
      cause instanceof ApiError
        ? cause.message
        : "Les messages sont momentanément indisponibles.";
  }

  const unread = conversations.reduce((sum, row) => sum + row.unread, 0);

  return (
    <div>
      <header className="mb-4 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold tracking-tight sm:text-xl">Messages clients</h1>
          <p className="mt-0.5 text-xs text-muted">
            Les questions posées depuis vos articles et votre vitrine.
          </p>
        </div>
        {unread > 0 && (
          <span className="rounded-full bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white">
            {unread} message{unread > 1 ? "s" : ""} non lu{unread > 1 ? "s" : ""}
          </span>
        )}
      </header>

      {error && (
        <p className="mb-3 rounded-lg border border-rose-500/30 bg-rose-500/15 p-3 text-xs text-rose-300">
          {error}
        </p>
      )}

      <VendorMessages conversations={conversations} />
    </div>
  );
}
