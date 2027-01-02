import { redirect } from "next/navigation";
import { decodeSessionUser } from "@/lib/firebase-session";
import {
  getVendorSession,
  isTwoFactorRequired,
  listVendorConversations,
  listVendorOrders,
} from "@/lib/api";
import { adminText } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";
import { effectiveStatus } from "@/lib/vendor-sales";
import { readSession } from "@/lib/server-api";
import { SHOP_OPEN, SHOP_SIGN_IN } from "@/lib/shop-account";
import { TwoFactorGate } from "@/components/two-factor-gate";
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
 * Sans boutique, on renvoie vers la page d'ouverture, pas vers un menu vide.
 */
export default async function VendorLayout({ children }: { children: React.ReactNode }) {
  const text = adminText(await currentLocale());
  const session = await readSession();
  const user = decodeSessionUser(session.token);
  if (!user) redirect(SHOP_SIGN_IN);

  let shopName = text("fournisseur/ma-boutique");
  let slug = "";
  let pending = 0;
  let unreadMessages = 0;
  let logoUrl: string | null = null;
  let role: "OWNER" | "MEMBER" = "OWNER";
  let roleLabel = text("fournisseur/proprietaire");
  let accountEmail: string | null = user.email ?? null;
  let noShop = false;
  let codeRequired = false;

  try {
    const vendorSession = await getVendorSession(session);
    accountEmail = vendorSession.email ?? user.email ?? null;
    noShop = !vendorSession.vendor;
    if (vendorSession.vendor) {
      shopName = vendorSession.vendor.name;
      slug = `/boutique/b/${vendorSession.vendor.slug}`;
      logoUrl = vendorSession.vendor.logoUrl ?? null;
      role = vendorSession.role === "MEMBER" ? "MEMBER" : "OWNER";
      roleLabel =
        role === "OWNER"
          ? text("fournisseur/proprietaire")
          : vendorSession.member
            ? `${text("fournisseur/nav-equipe")}, ${
                vendorSession.member.role === "MANAGER"
                  ? text("fournisseur/role-responsable")
                  : vendorSession.member.role === "PREPARER"
                    ? text("fournisseur/role-preparation")
                    : text("fournisseur/role-support")
              }`
            : text("fournisseur/nav-equipe");
      // Un seul appel léger : le compteur « à traiter » du menu. Les pages
      // chargent, elles, les données dont elles ont besoin.
      const [orders, conversations] = await Promise.all([
        listVendorOrders(session).catch(() => []),
        listVendorConversations(session).catch(() => []),
      ]);
      pending = orders.filter((order) => effectiveStatus(order) === "NEW").length;
      // Questions de clients en attente : une réponse qui dort est une vente
      // perdue, elle mérite son compteur dans le menu.
      unreadMessages = conversations.reduce((sum, row) => sum + row.unread, 0);
    }
  } catch (cause) {
    codeRequired = isTwoFactorRequired(cause);
    // API muette : le menu s'affiche quand même, les pages expliqueront l'erreur.
  }

  // Un membre du personnel qui tient aussi une boutique donne son code ici.
  if (codeRequired) return <TwoFactorGate />;

  // Pas encore de boutique : la page d'ouverture, sans menu vide autour.
  // Hors du `try` : `redirect` lève une exception.
  if (noShop) redirect(SHOP_OPEN);

  // Le menu suit le rôle : un préparateur ne voit pas « Équipe » (réservé au
  // propriétaire) et l'API le refuse de toute façon. Mieux vaut ne pas lui
  // montrer une porte close.
  const groups: ShopNavGroup[] = [
    {
      title: text("fournisseur/nav-vue-ensemble"),
      items: [
        { href: "/fournisseur", label: text("fournisseur/nav-dashboard"), icon: "home", short: text("fournisseur/nav-accueil") },
        {
          href: "/fournisseur/commandes",
          label: text("fournisseur/nav-commandes"),
          icon: "orders",
          badge: pending,
        },
      ],
    },
    {
      title: text("fournisseur/nav-boutique"),
      items: [
        { href: "/fournisseur/produits", label: text("fournisseur/nav-articles"), icon: "products", short: text("fournisseur/nav-articles") },
        { href: "/fournisseur/clients", label: text("fournisseur/nav-clients"), icon: "clients" },
        {
          href: "/fournisseur/messages",
          label: text("fournisseur/nav-messages"),
          icon: "messages",
          short: text("fournisseur/nav-messages"),
          badge: unreadMessages,
        },
        // L'argent de la boutique ne regarde que son propriétaire.
        ...(role === "OWNER"
          ? [{ href: "/fournisseur/portefeuille", label: text("portefeuille/titre"), icon: "wallet" as const }]
          : []),
        ...(role === "OWNER"
          ? [{ href: "/fournisseur/equipe", label: text("fournisseur/nav-equipe"), icon: "team" as const, short: text("fournisseur/nav-equipe") }]
          : []),
      ],
    },
    {
      title: text("fournisseur/nav-reglages"),
      items: [
        { href: "/fournisseur/reglages", label: text("fournisseur/nav-parametres"), icon: "settings", short: text("fournisseur/nav-reglages") },
        { href: "/fournisseur/factures", label: text("fournisseur/factures-titre"), icon: "invoices" },
      ],
    },
  ];

  return (
    <div className="min-h-screen bg-background lg:flex print:block">
      {/* Le menu ne s'imprime pas. */}
      <div className="contents print:hidden">
      <ShopNav
        shopName={shopName}
        slug={slug}
        publicHref={slug || "/boutique"}
        groups={groups}
        logoUrl={logoUrl}
        account={{ email: accountEmail, role, roleLabel }}
      />
      </div>
      {/* Le bas de page laisse la place à la barre d'onglets du téléphone. */}
      <main className="min-w-0 flex-1 px-4 py-5 pb-24 sm:px-6 lg:px-8 lg:py-8 lg:pb-10 print:p-0">
        <div className="mx-auto w-full max-w-6xl print:max-w-none">{children}</div>
      </main>
    </div>
  );
}
