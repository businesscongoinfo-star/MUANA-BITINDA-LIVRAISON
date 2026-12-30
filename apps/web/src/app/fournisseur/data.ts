import { redirect } from "next/navigation";
import { decodeSessionUser } from "@/lib/firebase-session";
import { getVendorSession, type VendorSession } from "@/lib/api";
import { readSession } from "@/lib/server-api";
import { SHOP_SIGN_IN } from "@/lib/shop-account";

/**
 * Chargement de la boutique du compte connecté.
 *
 * Même porte que dans le layout : une session vérifiée. Le contrôle fin (ce
 * compte possède-t-il une boutique ?) est fait ici, à partir de l'API, pour que
 * chaque page puisse décider entre « ouvrir ma boutique » et le back-office.
 *
 * Aucune identité de boutique ne vient de l'URL : l'API la retrouve par le
 * compte. Un vendeur ne peut donc rien ouvrir d'autre que la sienne.
 */
export type VendorContext = {
  vendorSession: VendorSession;
  vendor: NonNullable<VendorSession["vendor"]>;
  /** « OWNER » pour le propriétaire, « MEMBER » pour l'équipe. */
  role: "OWNER" | "MEMBER";
  /** Vrai pour le propriétaire : seule personne qui gère équipe et fiche. */
  isOwner: boolean;
  member: NonNullable<VendorSession["member"]> | null;
  /** Droits effectifs, propriétaire compris. Une seule source pour les pages. */
  can: {
    products: boolean;
    orders: boolean;
    settings: boolean;
    team: boolean;
    shop: boolean;
  };
};

export async function loadVendor(): Promise<VendorContext | null> {
  const session = await readSession();
  const user = decodeSessionUser(session.token);
  if (!user) redirect(SHOP_SIGN_IN);

  const vendorSession = await getVendorSession(session);
  if (!vendorSession.vendor) return null;

  const isOwner = vendorSession.role !== "MEMBER";
  const member = vendorSession.member ?? null;

  return {
    vendorSession,
    vendor: vendorSession.vendor,
    role: isOwner ? "OWNER" : "MEMBER",
    isOwner,
    member,
    can: {
      products: isOwner || (member?.canManageProducts ?? false),
      orders: isOwner || (member?.canManageOrders ?? false),
      settings: isOwner || (member?.canManageSettings ?? false),
      // Gérer l'équipe et les codes reste au propriétaire, par construction.
      team: isOwner,
      // La fiche publique (nom, logo, ouverture) engage la marque.
      shop: isOwner,
    },
  };
}
