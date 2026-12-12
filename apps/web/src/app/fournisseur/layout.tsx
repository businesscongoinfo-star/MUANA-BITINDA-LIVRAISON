import { redirect } from "next/navigation";
import { decodeSessionUser } from "@/lib/firebase-session";
import {
  getVendorSession,
  listVendorConversations,
  listVendorOrders,
} from "@/lib/api";
import { readSession } from "@/lib/server-api";
import { ShopNav, type ShopNavGroup } from "./shop-nav";

export const instant = false;

/**
 * Coquille du back-office de la boutique.
 *
 * Volontairement distinct de `/admin` : un vendeur n'est pas un membre du
 * personnel, il n'a aucune permission de l'entreprise. Ici, l'écran est celui
 * d'un back-office de boutique — menu sombre à gauche sur ordinateur, barre
 * repliable sur téléphone — et non la coquille du site public : une boutique se
 * gère comme un outil de travail, pas comme une page qu'on visite.
 *
 * Le contrôle fin (possède-t-il une boutique ?) est fait par chaque page :
 * sans boutique, on affiche le formulaire d'ouverture, pas un menu vide.
 */
export default async function VendorLayout({ children }: { children: React.ReactNode }) {
  const session = await readSession();
  const user = decodeSessionUser(session.token);
  if (!user) redirect("/login?espace=client&next=/fournisseur");

  let shopName = "Ma boutique";
  let slug = "";
  let pending = 0;
  let unreadMessages = 0;
  let logoUrl: string | null = null;
  let role: "OWNER" | "MEMBER" = "OWNER";
  let roleLabel = "Propriétaire";
  let accountEmail: string | null = user.email ?? null;

  try {
    const vendorSession = await getVendorSession(session);
    accountEmail = vendorSession.email ?? user.email ?? null;
    if (vendorSession.vendor) {
      shopName = vendorSession.vendor.name;
      slug = `/boutique/b/${vendorSession.vendor.slug}`;
      logoUrl = vendorSession.vendor.logoUrl ?? null;
      role = vendorSession.role === "MEMBER" ? "MEMBER" : "OWNER";
      roleLabel =
        role === "OWNER"
          ? "Propriétaire"
          : vendorSession.member
            ? `Équipe · ${
                vendorSession.member.role === "MANAGER"
                  ? "responsable"
                  : vendorSession.member.role === "PREPARER"
                    ? "préparation"
                    : "support"
              }`
            : "Équipe";
      // Un seul appel léger : le compteur « à traiter » du menu. Les pages
      // chargent, elles, les données dont elles ont besoin.
      const orders = await listVendorOrders(session).catch(() => []);
      pending = orders.filter((order) => order.status === "NEW").length;
      // Questions de clients en attente : une réponse qui dort est une vente
      // perdue, elle mérite son compteur dans le menu.
      const conversations = await listVendorConversations(session).catch(() => []);
      unreadMessages = conversations.reduce((sum, row) => sum + row.unread, 0);
    }
  } catch {
    // API muette : le menu s'affiche quand même, les pages expliqueront l'erreur.
  }

  // Le menu suit le rôle : un préparateur ne voit pas « Équipe » (réservé au
  // propriétaire) et l'API le refuse de toute façon. Mieux vaut ne pas lui
  // montrer une porte close.
  const groups: ShopNavGroup[] = [
    {
      title: "Vue d'ensemble",
      items: [
        { href: "/fournisseur", label: "Tableau de bord", icon: "◎", short: "Accueil" },
        {
          href: "/fournisseur/commandes",
          label: "Commandes",
          icon: "▤",
          short: "Cmd",
          badge: pending,
        },
      ],
    },
    {
      title: "Boutique",
      items: [
        { href: "/fournisseur/produits", label: "Articles", icon: "▦", short: "Articles" },
        { href: "/fournisseur/clients", label: "Clients", icon: "☺" },
        {
          href: "/fournisseur/messages",
          label: "Messages",
          icon: "✉",
          short: "Messages",
          badge: unreadMessages,
        },
        ...(role === "OWNER"
          ? [{ href: "/fournisseur/equipe", label: "Équipe", icon: "◍", short: "Équipe" }]
          : []),
      ],
    },
    {
      title: "Réglages",
      items: [
        { href: "/fournisseur/reglages", label: "Paramètres", icon: "⚙", short: "Réglages" },
        { href: "/fournisseur/factures", label: "Factures", icon: "▥" },
      ],
    },
  ];

  return (
    <div className="min-h-screen bg-[#f4f5f7] lg:flex">
      <ShopNav
        shopName={shopName}
        slug={slug}
        publicHref={slug || "/boutique"}
        groups={groups}
        logoUrl={logoUrl}
        account={{ email: accountEmail, role, roleLabel }}
      />
      {/* Le bas de page laisse la place à la barre d'onglets du téléphone. */}
      <main className="min-w-0 flex-1 px-3 py-4 pb-20 sm:px-5 sm:py-5 lg:px-7 lg:py-6 lg:pb-6">
        <div className="mx-auto w-full max-w-6xl">{children}</div>
      </main>
    </div>
  );
}
