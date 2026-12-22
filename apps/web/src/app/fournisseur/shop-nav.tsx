"use client";

import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { logOut } from "@/lib/firebase-auth";

/**
 * Menu de la boutique, à la manière du back-office Shopify.
 *
 * Trois formes pour un même menu :
 *  - **ordinateur / tablette paysage** : colonne sombre à gauche, toujours
 *    visible, avec l'identité de la boutique et le compte en bas ;
 *  - **tablette portrait / téléphone** : barre du haut avec un bouton qui
 *    déplie le menu en panneau, plutôt qu'un ruban horizontal où les entrées
 *    se cachent ;
 *  - **téléphone** : la même barre, plus une barre d'onglets en bas pour les
 *    quatre écrans du quotidien — commandes, articles, équipe, réglages.
 *    C'est le geste d'un téléphone tenu d'une main, pas d'un menu à deux taps.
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
  /** Nom court pour la barre d'onglets du bas. */
  short?: string;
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
  logoUrl,
  account,
}: {
  shopName: string;
  slug: string;
  publicHref: string;
  groups: ShopNavGroup[];
  logoUrl?: string | null;
  /** Compte connecté et rôle, pour le bloc du bas. */
  account: {
    email: string | null;
    role: "OWNER" | "MEMBER";
    roleLabel: string;
  };
}) {
  const text = useAdminText();
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);

  const isActive = (href: string) => {
    if (!pathname) return false;
    // `/fournisseur` ne doit pas être actif sur `/fournisseur/commandes`.
    if (href === "/fournisseur") return pathname === "/fournisseur";
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  /** Déconnexion : cookie effacé puis retour à la connexion boutique. */
  async function signOut() {
    setLeaving(true);
    try {
      await logOut();
    } catch {
      // Même si Firebase ne répond pas, le cookie local est effacé.
    }
    router.replace("/login?espace=client&next=/fournisseur");
    router.refresh();
  }

  const mark = logoUrl ? (
    // L'image vient d'un hébergement quelconque : `img` plutôt que le
    // composant d'optimisation, qui exigerait de déclarer chaque domaine.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={logoUrl}
      alt=""
      className="h-9 w-9 shrink-0 rounded-xl border border-white/20 bg-surface object-cover"
    />
  ) : (
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand text-sm font-bold">
      {shopName.slice(0, 1).toUpperCase()}
    </span>
  );

  const linkList = (
    <nav aria-label="Menu de la boutique" className="flex flex-col gap-4">
      {groups.map((group) => (
        <div key={group.title}>
          <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted">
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
                        ? "bg-surface/15 font-semibold text-foreground"
                        : "text-muted hover:bg-surface/10 hover:text-foreground"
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
        className="mt-1 flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-[12px] text-muted hover:bg-surface/10 hover:text-foreground"
      >
        <span aria-hidden>↗</span>
        Voir ma vitrine
      </a>
    </nav>
  );

  /** Bloc compte : qui est connecté, et le bouton de déconnexion. */
  const accountBlock = (
    <div className="mt-3 rounded-xl bg-surface/5 px-3 py-2.5">
      <p className="truncate text-[11px] font-medium text-white">{account.email ?? "Compte boutique"}</p>
      <p className="text-[10px] text-muted">{account.roleLabel}</p>
      <button
        type="button"
        onClick={() => void signOut()}
        disabled={leaving}
        className="mt-1.5 w-full rounded-lg border border-line px-2 py-1.5 text-[11px] font-medium text-muted hover:bg-surface/10 hover:text-foreground disabled:opacity-60"
      >
        {leaving ? "Déconnexion…" : "Se déconnecter"}
      </button>
    </div>
  );

  // Quatre onglets pour le pouce : les écrans qu'on ouvre tous les jours.
  const tabs = ["/fournisseur/commandes", "/fournisseur/produits", "/fournisseur/equipe", "/fournisseur/reglages"]
    .map((href) => groups.flatMap((group) => group.items).find((item) => item.href === href))
    .filter((item): item is ShopNavItem => Boolean(item));

  return (
    <>
      {/* Barre du haut, sous `lg`. */}
      <div className="sticky top-0 z-30 flex items-center gap-3 bg-surface px-3 py-2.5 text-foreground lg:hidden">
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-controls="shop-menu-mobile"
          aria-label={text("fournisseur/ouvrir-le-menu")}
          className="rounded-lg border border-white/20 px-2.5 py-1.5 text-sm"
        >
          ☰
        </button>
        <div className="flex min-w-0 items-center gap-2">
          {logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={logoUrl}
              alt=""
              className="h-7 w-7 shrink-0 rounded-lg border border-white/20 bg-surface object-cover"
            />
          ) : null}
          <div className="min-w-0">
            <p className="truncate text-[13px] font-semibold">{shopName}</p>
            <p className="truncate text-[10px] text-muted">{slug}</p>
          </div>
        </div>
        <a
          href={publicHref}
          target="_blank"
          rel="noreferrer"
          className="ml-auto rounded-lg bg-surface px-2.5 py-1.5 text-[11px] font-semibold text-foreground"
        >
          Vitrine
        </a>
      </div>

      {open && (
        <div
          id="shop-menu-mobile"
          className="border-b border-line bg-surface-2 px-2 py-3 text-foreground lg:hidden"
        >
          {linkList}
          {accountBlock}
        </div>
      )}

      {/* Colonne latérale, à partir de `lg` (ordinateur, tablette paysage). */}
      <aside className="sticky top-0 hidden h-screen w-[236px] shrink-0 flex-col overflow-y-auto border-r border-line bg-surface px-2 pb-4 pt-4 text-foreground lg:flex">
        <div className="mb-4 flex items-center gap-2.5 px-2">
          {mark}
          <div className="min-w-0">
            <p className="truncate text-[13px] font-semibold">{shopName}</p>
            <p className="truncate text-[10px] text-muted">{slug}</p>
          </div>
        </div>
        {linkList}
        <div className="mt-auto pt-6">
          {accountBlock}
          <p className="px-3 pt-3 text-[10px] text-muted">NATAPHIL · espace boutique</p>
        </div>
      </aside>

      {/* Barre d'onglets, sur téléphone seulement : quatre gestes du quotidien. */}
      {tabs.length > 0 && (
        <nav
          aria-label="Accès rapides"
          className="fixed inset-x-0 bottom-0 z-30 flex border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
        >
          {tabs.map((item) => {
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`relative flex flex-1 flex-col items-center gap-0.5 py-2 text-[10px] font-medium ${
                  active ? "text-brand" : "text-muted"
                }`}
              >
                <span aria-hidden className="text-base leading-none">
                  {item.icon}
                </span>
                {item.short ?? item.label}
                {typeof item.badge === "number" && item.badge > 0 && (
                  <span className="absolute right-1/4 top-1 rounded-full bg-amber-400 px-1 text-[9px] font-bold text-amber-950">
                    {item.badge}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      )}
    </>
  );
}
