import { redirect } from "next/navigation";

/**
 * Ancienne adresse publique de la liste des expéditions.
 * La gestion se fait désormais dans l'espace admin.
 */
export const instant = false;

export default async function ExpeditionsRedirect(): Promise<never> {
  redirect("/admin/shipments");
}
