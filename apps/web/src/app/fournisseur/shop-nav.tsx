"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

/**
 * Menu de la boutique, à la manière du back-office Shopify.
 *
 * Deux formes pour un même menu :
 *  - **ordinateur / tablette** : colonne sombre à gauche, toujours visible ;
 *  - **téléphone** : barre du haut avec un bouton qui déplie le menu en
 *    panneau, plutôt qu'un ruban horizontal où les entrées se cachent.
 *
 * La page courante est marquée à partir de l'URL : le menu reste une simple
 * liste de liens, donc il fonctionne aussi sans JavaScript côté navigation.
 */

export type ShopNavItem = {
  href: string;
  label: string;
  icon: string;
  /** Compteur affiché à droite (commandes à valider, membres…). */
  badge?: number;
};

export type ShopNavGroup = {
  title: string;
  items: ShopNavItem[];
};

export function ShopNav({
  shopName,
  slug,
  publicHref,
  groups,
}: {
  shopName: string;
  slug: string;
  publicHref: string;
  groups: ShopNavGroup[];
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  const isActive = (href: string) => {
    if (!pathname) return false;
    // `/fournisseur` ne doit pas être actif sur `/fournisseur/commandes`.
    if (href === "/fournisseur") return pathname === "/fournisseur";
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  const linkList = (
    <nav aria-label="Menu de la boutique" className="flex flex-col gap-4">
      {groups.map((group) => (
        <div key={group.title}>
          <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            {group.title}
          </p>
          <ul className="space-y-0.5">
            {group.items.map((item) => {
              const active = isActive(item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    // Le panneau mobile se referme au clic (pas d'effet : la
                    // navigation elle-même est l'événement).
                    onClick={() => setOpen(false)}
                    aria-current={active ? "page" : undefined}
                    className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] transition-colors ${
                      active
                        ? "bg-white/15 font-semibold text-white"
                        : "text-slate-300 hover:bg-white/10 hover:text-white"
                    }`}
                  >
                    <span aria-hidden className="w-4 text-center text-sm">
                      {item.icon}
                    </span>
                    <span className="truncate">{item.label}</span>
                    {typeof item.badge === "number" && item.badge > 0 && (
                      <span className="ml-auto rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold text-amber-950">
                        {item.badge}
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      <a
        href={publicHref}
        target="_blank"
        rel="noreferrer"
        onClick={() => setOpen(false)}
        className="mt-1 flex items-center gap-2 rounded-lg border border-white/20 px-3 py-2 text-[12px] text-slate-200 hover:bg-white/10 hover:text-white"
      >
        <span aria-hidden>↗</span>
        Voir ma vitrine
      </a>
    </nav>
  );

  return (
    <>
      {/* Barre du haut, sur téléphone. */}
      <div className="sticky top-0 z-30 flex items-center gap-3 bg-[#1a1a1a] px-3 py-2.5 text-white lg:hidden">
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-controls="shop-menu-mobile"
          className="rounded-lg border border-white/20 px-2.5 py-1.5 text-sm"
        >
          ☰
        </button>
        <div className="min-w-0">
          <p className="truncate text-[13px] font-semibold">{shopName}</p>
          <p className="truncate text-[10px] text-slate-400">{slug}</p>
        </div>
        <a
          href={publicHref}
          target="_blank"
          rel="noreferrer"
          className="ml-auto rounded-lg bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-900"
        >
          Vitrine
        </a>
      </div>

      {open && (
        <div
          id="shop-menu-mobile"
          className="border-b border-black/40 bg-[#1f1f1f] px-2 py-3 text-white lg:hidden"
        >
          {linkList}
        </div>
      )}

      {/* Colonne latérale, sur ordinateur et tablette. */}
      <aside className="sticky top-0 hidden h-screen w-[236px] shrink-0 flex-col overflow-y-auto border-r border-black/40 bg-[#1a1a1a] px-2 pb-4 pt-4 text-white lg:flex">
        <div className="mb-4 flex items-center gap-2.5 px-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand text-sm font-bold text-white">
            {shopName.slice(0, 1).toUpperCase()}
          </span>
          <div className="min-w-0">
            <p className="truncate text-[13px] font-semibold">{shopName}</p>
            <p className="truncate text-[10px] text-slate-400">{slug}</p>
          </div>
        </div>
        {linkList}
        <p className="mt-auto px-3 pt-6 pb-1 text-[10px] text-slate-500">
          NATAPHIL · espace boutique
        </p>
      </aside>
    </>
  );
}
