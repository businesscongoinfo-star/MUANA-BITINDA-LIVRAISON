import type { Metadata } from "next";
import { SpaceShell } from "@/components/moto/space-shell";
import { currentLocale } from "@/lib/i18n/server";
import { enterSpace } from "@/lib/moto/server";
import { motoTools } from "@/lib/moto/text";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const { t } = motoTools(await currentLocale());
  return { title: t("rider-space"), robots: { index: false } };
}

export default async function RiderLayout({ children }: LayoutProps<"/motard">) {
  const { name } = await enterSpace("rider", "/motard");
  return (
    <SpaceShell
      name={name}
      links={[
        { href: "/motard", label: "my-rides", icon: "rides", exact: true },
        { href: "/motard/gains", label: "my-earnings", icon: "money" },
        { href: "/motard/portefeuille", label: "wallet", icon: "wallet" },
      ]}
    >
      {children}
    </SpaceShell>
  );
}
