import { reportScreen } from "@/lib/reports/screen";
import { vendorReport } from "@/lib/reports/vendor";

export const instant = false;
export const metadata = { title: "Impression" };

export default reportScreen("/fournisseur/rapport", vendorReport, (kind, query) =>
  kind === "commande"
    ? `/fournisseur/commandes/${encodeURIComponent(query.get("id") ?? "")}`
    : kind === "activite"
      ? "/fournisseur"
      : `/fournisseur/${kind}`,
);
