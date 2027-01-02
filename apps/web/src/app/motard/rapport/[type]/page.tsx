import { riderReport } from "@/lib/reports/moto";
import { reportScreen } from "@/lib/reports/screen";

export const instant = false;
export const metadata = { title: "Impression" };

export default reportScreen("/motard/rapport", riderReport, (kind, query) =>
  kind === "bon"
    ? `/motard/course/${encodeURIComponent(query.get("id") ?? "")}`
    : kind === "portefeuille"
      ? "/motard/portefeuille"
      : "/motard/gains",
);
