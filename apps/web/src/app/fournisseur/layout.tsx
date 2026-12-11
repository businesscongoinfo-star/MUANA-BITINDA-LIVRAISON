import { redirect } from "next/navigation";
import { decodeSessionUser } from "@/lib/firebase-session";
import { getVendorSession, listVendorOrders } from "@/lib/api";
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

  try {
    const vendorSession = await getVendorSession(session);
    if (vendorSession.vendor) {
      shopName = vendorSession.vendor.name;
      slug = `/boutique/b/${vendorSession.vendor.slug}`;
      // Un seul appel léger : le compteur « à traiter » du menu. Les pages
      // chargent, elles, les données dont elles ont besoin.
      const orders = await listVendorOrders(session).catch(() => []);
      pending = orders.filter((order) => order.status === "NEW").length;
    }
  } catch {
    // API muette : le menu s'affiche quand même, les pages expliqueront l'erreur.
  }

  const groups: ShopNavGroup[] = [
    {
      title: "Vue d'ensemble",
      items: [
        { href: "/fournisseur", label: "Tableau de bord", icon: "◎" },
        { href: "/fournisseur/commandes", label: "Commandes", icon: "▤", badge: pending },
      ],
    },
    {
      title: "Boutique",
      items: [
        { href: "/fournisseur/produits", label: "Produits", icon: "▦" },
        { href: "/fournisseur/clients", label: "Clients", icon: "☺" },
        { href: "/fournisseur/equipe", label: "Équipe", icon: "◍" },
      ],
    },
    {
      title: "Réglages",
      items: [
        { href: "/fournisseur/reglages", label: "Paramètres", icon: "⚙" },
        { href: "/fournisseur/factures", label: "Factures", icon: "▥" },
      ],
    },
  ];

  return (
    <div className="min-h-screen bg-[#f4f5f7] lg:flex">
      <ShopNav shopName={shopName} slug={slug} publicHref={slug || "/boutique"} groups={groups} />
      <main className="min-w-0 flex-1 px-3 py-4 sm:px-5 sm:py-5 lg:px-7 lg:py-6">
        <div className="mx-auto w-full max-w-6xl">{children}</div>
      </main>
    </div>
  );
}
