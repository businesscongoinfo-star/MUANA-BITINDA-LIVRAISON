import { redirect } from "next/navigation";
import { decodeSessionUser } from "@/lib/firebase-session";
import { getVendorSession, type VendorSession } from "@/lib/api";
import { readSession } from "@/lib/server-api";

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
};

export async function loadVendor(): Promise<VendorContext | null> {
  const session = await readSession();
  const user = decodeSessionUser(session.token);
  if (!user) redirect("/login?espace=client&next=/fournisseur");

  const vendorSession = await getVendorSession(session);
  if (!vendorSession.vendor) return null;
  return { vendorSession, vendor: vendorSession.vendor };
}
