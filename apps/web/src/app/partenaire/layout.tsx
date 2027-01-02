import type { Metadata } from "next";
import { SpaceShell } from "@/components/moto/space-shell";
import { currentLocale } from "@/lib/i18n/server";
import { enterSpace } from "@/lib/moto/server";
import { motoTools } from "@/lib/moto/text";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const { t } = motoTools(await currentLocale());
  return { title: t("partner-space"), robots: { index: false } };
}

export default async function PartnerLayout({ children }: LayoutProps<"/partenaire">) {
  const { name } = await enterSpace("merchant", "/partenaire");
  return (
    <SpaceShell
      name={name}
      links={[
        { href: "/partenaire", label: "board", icon: "chart", exact: true },
        { href: "/partenaire/livraisons", label: "deliveries", icon: "rides" },
        { href: "/partenaire/stock", label: "stock", icon: "stock" },
        { href: "/partenaire/recettes", label: "income", icon: "money" },
        { href: "/partenaire/portefeuille", label: "wallet", icon: "wallet" },
      ]}
    >
      {children}
    </SpaceShell>
  );
}
