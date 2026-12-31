import Link from "next/link";
import { ApiError, listVendorConversations, type VendorConversation } from "@/lib/api";
import { readSession } from "@/lib/server-api";
import { loadVendor } from "../data";
import { currentLocale } from "@/lib/i18n/server";
import { adminText } from "@/lib/i18n/screens";
import { button } from "../styles";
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
  const text = adminText(await currentLocale());
  const context = await loadVendor();
  if (!context) {
    return (
      <div className="rounded-xl border border-line bg-surface p-6">
        <h1 className="text-lg font-semibold">{text("vendeur/msg-ouvrir-titre")}</h1>
        <p className="mt-1 text-sm text-muted">
          {text("vendeur/msg-ouvrir-texte")}
        </p>
        <Link
          href="/fournisseur"
          className={`${button} mt-4`}
        >
          {text("vendeur/msg-ouvrir-bouton")}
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
        : text("vendeur/msg-indisponibles");
  }

  const unread = conversations.reduce((sum, row) => sum + row.unread, 0);

  return (
    <div>
      <header className="mb-4 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl normal-case">{text("vendeur/msg-titre")}</h1>
          <p className="mt-1 text-sm text-muted">
            {text("vendeur/msg-intro")}
          </p>
        </div>
        {unread > 0 && (
          <span className="rounded-full bg-rose-600 px-2.5 py-1 text-[13px] font-semibold text-white">
            {text("vendeur/msg-non-lus").replace("{count}", String(unread))}
          </span>
        )}
      </header>

      {error && (
        <p role="alert" className="mb-3 rounded-lg border border-rose-500/30 bg-rose-500/15 p-3 text-xs text-danger">
          {error}
        </p>
      )}

      <VendorMessages conversations={conversations} />
    </div>
  );
}
