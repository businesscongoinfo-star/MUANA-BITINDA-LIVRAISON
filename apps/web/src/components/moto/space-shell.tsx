"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { LogoLockup } from "@/components/logo";
import { SignOutTo } from "@/components/shop-account-forms";
import { ThemeToggle } from "@/components/theme-toggle";
import { IconChart, IconPackage, IconReceipt, IconTruck, IconWarehouse } from "@/components/icons";
import { brand } from "@/lib/brand";
import { useMoto } from "@/lib/moto/client";
import type { MotoKey } from "@/lib/moto/text";

const ICONS = { chart: IconChart, rides: IconTruck, stock: IconWarehouse, money: IconReceipt, wallet: IconPackage } as const;
export type SpaceLink = { href: string; label: MotoKey; icon: keyof typeof ICONS; exact?: boolean };

/**
 * Coquille d'un espace de livraison : les mêmes entrées en haut sur
 * ordinateur, sous le pouce sur téléphone.
 */
export function SpaceShell({ name, links, children }: { name: string; links: SpaceLink[]; children: ReactNode }) {
  const { t } = useMoto();
  const pathname = usePathname() ?? "";
  const active = (link: SpaceLink) => pathname === link.href || (!link.exact && pathname.startsWith(`${link.href}/`));
  return (
    <>
      <header className="sticky top-0 z-30 border-b border-line bg-surface print:hidden">
        <div className="mx-auto flex h-16 w-full max-w-7xl items-center gap-3 px-4 sm:px-6">
          <Link href={links[0].href} className="flex shrink-0 items-center" aria-label={`${brand().name}, ${t(links[0].label)}`}>
            <LogoLockup size="sm" priority />
          </Link>
          <nav aria-label={t("menu")} className="ml-6 hidden h-full items-stretch gap-1 md:flex">
            {links.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                aria-current={active(link) ? "page" : undefined}
                className={`relative flex items-center px-3 text-[15px] font-medium ${
                  active(link)
                    ? "text-foreground after:absolute after:inset-x-3 after:bottom-0 after:h-[3px] after:bg-brand"
                    : "text-muted hover:text-foreground"
                }`}
              >
                {t(link.label)}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex min-w-0 items-center gap-2">
            <p className="hidden min-w-0 max-w-44 truncate text-sm font-medium xl:block">{name}</p>
            <ThemeToggle labels={{ auto: t("theme-auto"), dark: t("theme-dark"), light: t("theme-light") }} />
            <SignOutTo href="/espace-livraison" className="inline-flex min-h-10 items-center whitespace-nowrap rounded-lg border border-line px-3 text-sm font-medium text-muted hover:text-foreground">
              {t("sign-out")}
            </SignOutTo>
          </div>
        </div>
      </header>

      <main id="main" className="mx-auto w-full max-w-7xl flex-1 px-4 pb-28 pt-5 sm:px-6 md:pb-12 md:pt-8 print:max-w-none print:p-0">
        {children}
      </main>

      <nav
        aria-label={t("menu")}
        className="fixed inset-x-0 bottom-0 z-30 flex border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden print:hidden"
      >
        {links.map((link) => {
          const Icon = ICONS[link.icon];
          return (
            <Link
              key={link.href}
              href={link.href}
              aria-current={active(link) ? "page" : undefined}
              className={`flex min-h-15 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-1 text-[13px] font-medium ${
                active(link) ? "text-brand-dark" : "text-muted"
              }`}
            >
              <Icon className="size-6" />
              <span className="max-w-full truncate">{t(link.label)}</span>
            </Link>
          );
        })}
      </nav>
    </>
  );
}
