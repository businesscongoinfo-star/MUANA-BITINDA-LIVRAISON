import { adminReport } from "@/lib/reports/admin";
import { reportScreen } from "@/lib/reports/screen";

export const instant = false;
export const metadata = { title: "Impression" };

const BACK: Record<string, string> = {
  colis: "/admin/shipments",
  arrivages: "/admin/incoming",
  conteneur: "/admin/containers",
  conteneurs: "/admin/containers",
  finance: "/admin/finance",
  decaissements: "/admin/decaissements",
  clients: "/admin/customers",
  devis: "/admin/quotes",
  historique: "/admin/history",
  commandes: "/admin/boutique",
  commande: "/admin/boutique",
  "moto-courses": "/admin/moto/courses",
  "moto-closing": "/admin/moto/closing",
  "moto-motards": "/admin/moto/motards",
  "moto-cloture": "/admin/moto/caisse",
};

/** Écrans d'une fiche précise : le retour y ramène. */
const BACK_TO: Record<string, string> = {
  recu: "/admin/shipments",
  "moto-bon": "/admin/moto/courses",
  "moto-marchand": "/admin/moto/marchands",
  "moto-stock": "/admin/moto/marchands",
};

export default reportScreen("/admin/rapport", adminReport, (kind, query) =>
  BACK_TO[kind] ? `${BACK_TO[kind]}/${encodeURIComponent(query.get("id") ?? "")}` : (BACK[kind] ?? "/admin"),
);
