import { partnerReport } from "@/lib/reports/moto";
import { reportScreen } from "@/lib/reports/screen";

export const instant = false;
export const metadata = { title: "Impression" };

export default reportScreen("/partenaire/rapport", partnerReport, (kind) =>
  kind === "versement" ? "/partenaire/recettes" : `/partenaire/${kind}`,
);
