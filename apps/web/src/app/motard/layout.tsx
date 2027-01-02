import type { Metadata } from "next";
import { SpaceShell } from "@/components/moto/space-shell";
import { currentLocale } from "@/lib/i18n/server";
import { enterSpace, readMoto } from "@/lib/moto/server";
import { motoTools } from "@/lib/moto/text";
import type { RiderHome } from "@/lib/moto/types";
import { PositionSharing } from "./position";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const { t } = motoTools(await currentLocale());
  return { title: t("rider-space"), robots: { index: false } };
}

export default async function RiderLayout({ children }: LayoutProps<"/motard">) {
  const { name } = await enterSpace("rider", "/motard");
  const home = await readMoto<RiderHome>("rider").catch(() => null);
  return (
    <SpaceShell
      name={name}
      links={[
        { href: "/motard", label: "my-rides", icon: "rides", exact: true },
        { href: "/motard/gains", label: "my-earnings", icon: "money" },
        { href: "/motard/portefeuille", label: "wallet", icon: "wallet" },
      ]}
    >
      <PositionSharing active={Boolean(home && (home.rider.available || home.inHand.length > 0))} />
      {children}
    </SpaceShell>
  );
}
