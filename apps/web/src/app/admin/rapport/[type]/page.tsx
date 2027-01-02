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
};

export default reportScreen("/admin/rapport", adminReport, (kind, query) =>
  kind === "recu" ? `/admin/shipments/${encodeURIComponent(query.get("id") ?? "")}` : (BACK[kind] ?? "/admin"),
);
