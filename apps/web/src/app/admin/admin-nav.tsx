"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useDictionary } from "@/lib/i18n/client";
import type { AdminDictionary } from "@/lib/i18n/dictionaries/admin/fr";
import {
  IconChart,
  IconClock,
  IconGlobe,
  IconGrid,
  IconMail,
  IconMenu,
  IconClose,
  IconPackage,
  IconPhone,
  IconPin,
  IconReceipt,
  IconScan,
  IconTruck,
  IconShield,
  IconUsers,
  IconWarehouse,
  IconWhatsapp,
} from "@/components/icons";

/**
 * Entrées de navigation, avec le rôle minimal qui y donne accès.
 *
 * Masquer un lien n'est pas une protection — l'API applique déjà les
 * permissions — mais un livreur n'a rien à faire dans « Équipe » ou
 * « Agences » : ces écrans ne lui renverraient que des refus.
 */
/**
 * Familles de rôles.
 *
 * Le modèle compte désormais 19 rôles métier (voir `packages/shared`). Ces
 * listes évitent d'oublier un rôle dans une entrée de menu : les ajouter ici
 * suffit.
 */
const GOVERNANCE_ROLES = [
  "SUPER_ADMIN",
  "ADMIN",
  "COUNTRY_ADMIN",
  "MANAGER",
  "LOGISTICS_MANAGER",
  "IMPORT_EXPORT_MANAGER",
  "WAREHOUSE_MANAGER",
  "DELIVERY_MANAGER",
  "FINANCE_MANAGER",
  "SALES_MANAGER",
];

const OPS_ROLES = [
  ...GOVERNANCE_ROLES,
  "AGENT",
  "TRACKING_AGENT",
  "CUSTOMER_SERVICE",
  "STOCK_KEEPER",
  "DRIVER",
  "COURIER",
];

/** Tout le personnel (hors partenaires et clients). */
const STAFF_ROLES = [...OPS_ROLES];

/**
 * Ordre de lecture du menu : on va du quotidien (colis) vers le réglage
 * (administration). Le regroupement évite la liste plate de dix-huit entrées
 * que l'on ne savait plus parcourir.
 */
type Section = keyof AdminDictionary["nav"]["sections"];

const SECTION_ORDER: Section[] = [
  "dashboard",
  "operations",
  "moto",
  "clients",
  "communication",
  "network",
  "site",
  "administration",
];

/** Livraison locale à moto : mêmes rôles que l'API (`moto.manage`). */
const MOTO_ROLES = ["SUPER_ADMIN", "ADMIN", "COUNTRY_ADMIN", "MANAGER", "LOGISTICS_MANAGER", "DELIVERY_MANAGER", "MOTO_MANAGER"];

const LINKS = [
  {
    href: "/admin",
    section: "dashboard",
    label: "dashboard" as const,
    icon: IconChart,
    exact: true,
    roles: STAFF_ROLES,
  },
  {
    href: "/admin/shipments",
    section: "operations",
    label: "shipments" as const,
    icon: IconPackage,
    roles: OPS_ROLES,
  },
  {
    href: "/admin/scan",
    section: "operations",
    label: "scan" as const,
    icon: IconScan,
    roles: OPS_ROLES,
  },
  {
    href: "/admin/incoming",
    section: "operations",
    label: "incoming" as const,
    icon: IconTruck,
    roles: OPS_ROLES,
  },
  {
    href: "/admin/containers",
    section: "operations",
    label: "containers" as const,
    icon: IconPackage,
    roles: [...GOVERNANCE_ROLES, "AGENT", "STOCK_KEEPER"],
  },
  {
    href: "/admin/incidents",
    section: "operations",
    label: "incidents" as const,
    icon: IconShield,
    roles: [...GOVERNANCE_ROLES, "AGENT", "CUSTOMER_SERVICE", "TRACKING_AGENT"],
  },
  {
    href: "/admin/moto",
    section: "moto",
    label: "motoBoard" as const,
    icon: IconTruck,
    exact: true,
    roles: MOTO_ROLES,
  },
  {
    href: "/admin/moto/carte",
    section: "moto",
    label: "motoLive" as const,
    icon: IconPin,
    roles: MOTO_ROLES,
  },
  {
    href: "/admin/moto/courses",
    section: "moto",
    label: "motoRides" as const,
    icon: IconPackage,
    roles: MOTO_ROLES,
  },
  {
    href: "/admin/moto/closing",
    section: "moto",
    label: "motoClosing" as const,
    icon: IconPhone,
    roles: MOTO_ROLES,
  },
  {
    href: "/admin/moto/motards",
    section: "moto",
    label: "motoRiders" as const,
    icon: IconUsers,
    roles: MOTO_ROLES,
  },
  {
    href: "/admin/moto/marchands",
    section: "moto",
    label: "motoMerchants" as const,
    icon: IconWarehouse,
    roles: MOTO_ROLES,
  },
  {
    href: "/admin/moto/pays",
    section: "moto",
    label: "motoAreas" as const,
    icon: IconGlobe,
    roles: MOTO_ROLES,
  },
  {
    href: "/admin/moto/caisse",
    section: "moto",
    label: "motoCash" as const,
    icon: IconReceipt,
    roles: MOTO_ROLES,
  },
  {
    href: "/admin/moto/tarifs",
    section: "moto",
    label: "motoRates" as const,
    icon: IconGrid,
    roles: MOTO_ROLES,
  },
  {
    href: "/admin/messages",
    section: "communication",
    // Ouvert à **tout le personnel** : c'est une messagerie entre collègues,
    // pas un écran de gestion. L'API ne demande aucune permission au-delà
    // d'une session de personnel.
    label: "messages" as const,
    icon: IconMail,
    roles: [...STAFF_ROLES, "MOTO_MANAGER"],
    badge: true,
  },
  {
    href: "/admin/notifications",
    section: "communication",
    label: "notifications" as const,
    icon: IconMail,
    roles: GOVERNANCE_ROLES,
  },
  {
    href: "/admin/emails",
    section: "communication",
    label: "emails" as const,
    icon: IconMail,
    roles: ["SUPER_ADMIN", "ADMIN"],
  },
  {
    href: "/admin/whatsapp",
    section: "communication",
    // Super administrateur et administrateur seulement : le canal se règle au
    // niveau du réseau, pas d'un bureau.
    label: "whatsapp" as const,
    icon: IconWhatsapp,
    roles: ["SUPER_ADMIN", "ADMIN"],
  },
  {
    href: "/admin/delivery-requests",
    section: "operations",
    label: "deliveryRequests" as const,
    icon: IconTruck,
    roles: [...GOVERNANCE_ROLES, "AGENT", "TRACKING_AGENT", "CUSTOMER_SERVICE"],
  },
  {
    href: "/admin/support",
    section: "clients",
    // Support et réclamations : mêmes profils que les demandes clients.
    label: "support" as const,
    icon: IconMail,
    roles: [...GOVERNANCE_ROLES, "AGENT", "TRACKING_AGENT", "CUSTOMER_SERVICE"],
  },
  {
    href: "/admin/quotes",
    section: "clients",
    // Le lien n'est qu'une commodité : l'API exige `support.manage`.
    label: "quotes" as const,
    icon: IconReceipt,
    roles: [...GOVERNANCE_ROLES, "CUSTOMER_SERVICE"],
  },
  {
    href: "/admin/boutique",
    section: "site",
    label: "shop" as const,
    icon: IconReceipt,
    roles: ["SUPER_ADMIN", "ADMIN", "COUNTRY_ADMIN"],
  },
  {
    // Boutiques des fournisseurs : c'est ici que se valident les vendeurs et
    // que se fixe la commission. Même périmètre que la boutique elle-même.
    href: "/admin/boutiques",
    section: "site",
    label: "vendors" as const,
    icon: IconUsers,
    roles: ["SUPER_ADMIN", "ADMIN", "COUNTRY_ADMIN"],
  },
  {
    href: "/admin/faq",
    section: "site",
    label: "faq" as const,
    icon: IconMail,
    roles: ["SUPER_ADMIN", "ADMIN", "COUNTRY_ADMIN"],
  },
  {
    href: "/admin/customers",
    section: "clients",
    label: "customers" as const,
    icon: IconUsers,
    roles: [...GOVERNANCE_ROLES, "AGENT", "TRACKING_AGENT", "CUSTOMER_SERVICE"],
  },
  {
    href: "/admin/newsletter",
    section: "communication",
    label: "newsletter" as const,
    icon: IconMail,
    roles: GOVERNANCE_ROLES,
  },
  {
    href: "/admin/abonnement",
    section: "site",
    label: "subscription" as const,
    icon: IconReceipt,
    roles: GOVERNANCE_ROLES,
  },
  {
    href: "/admin/partenaires",
    section: "site",
    label: "partners" as const,
    icon: IconGlobe,
    roles: GOVERNANCE_ROLES,
  },
  {
    href: "/admin/history",
    section: "dashboard",
    label: "history" as const,
    icon: IconClock,
    roles: GOVERNANCE_ROLES,
  },
  {
    href: "/admin/team",
    label: "team" as const,
    icon: IconGrid,
    roles: GOVERNANCE_ROLES,
    section: "network" as Section,
  },
  {
    href: "/admin/agencies",
    section: "network" as Section,
    label: "agencies" as const,
    icon: IconWarehouse,
    roles: GOVERNANCE_ROLES,
  },
  {
    href: "/admin/network",
    section: "network" as Section,
    label: "network" as const,
    icon: IconGlobe,
    roles: [...GOVERNANCE_ROLES, "MANAGER"],
  },
  {
    href: "/admin/tarifs",
    section: "network" as Section,
    label: "rates" as const,
    icon: IconReceipt,
    roles: GOVERNANCE_ROLES,
  },
  {
    href: "/admin/finance",
    section: "administration",
    label: "finance" as const,
    icon: IconReceipt,
    roles: ["SUPER_ADMIN", "ADMIN", "COUNTRY_ADMIN", "FINANCE_MANAGER"],
  },
  {
    // Pas l'administrateur pays : le solde MonéRails est celui de tout le réseau.
    href: "/admin/decaissements",
    section: "administration",
    label: "payouts" as const,
    icon: IconReceipt,
    roles: ["SUPER_ADMIN", "ADMIN", "FINANCE_MANAGER"],
  },
  {
    href: "/admin/paiements",
    section: "administration",
    label: "countryPayments" as const,
    icon: IconGlobe,
    roles: ["SUPER_ADMIN", "ADMIN", "FINANCE_MANAGER"],
  },
  {
    href: "/admin/contenus",
    section: "site",
    label: "contents" as const,
    icon: IconGrid,
    roles: ["SUPER_ADMIN", "ADMIN"],
  },
  {
    href: "/admin/plateforme",
    section: "administration",
    label: "platform" as const,
    icon: IconGrid,
    roles: ["SUPER_ADMIN", "ADMIN"],
  },
  {
    href: "/admin/integrations",
    section: "administration",
    label: "gateways" as const,
    icon: IconReceipt,
    roles: ["SUPER_ADMIN", "ADMIN"],
  },
  {
    href: "/admin/settings",
    section: "administration",
    label: "settings" as const,
    icon: IconShield,
    roles: [...STAFF_ROLES, "MOTO_MANAGER"],
  },
];

/**
 * Écrans auxquels le rôle n'a pas droit.
 *
 * La navigation masque déjà les liens, mais l'URL reste devinable et le
 * « retour arrière » du navigateur peut la rouvrir. Ces listes servent à
 * expliquer le refus (`AccessNotice`) au lieu d'afficher un écran vide criblé
 * d'erreurs 403.
 */
const DENIED: Record<
  string,
  { pattern: RegExp; screen: keyof AdminDictionary["nav"]["deniedScreens"] }[]
> = {
  ADMIN: [],
  SUPER_ADMIN: [],
  MANAGER: [
    { pattern: /^\/admin\/whatsapp/, screen: "whatsapp" as const },
    { pattern: /^\/admin\/contenus/, screen: "contents" as const },
    { pattern: /^\/admin\/finance/, screen: "finance" as const },
  ],
  AGENT: [
    { pattern: /^\/admin\/moto/, screen: "moto" as const },
    { pattern: /^\/admin\/whatsapp/, screen: "whatsapp" as const },
    { pattern: /^\/admin\/contenus/, screen: "contents" as const },
    { pattern: /^\/admin\/finance/, screen: "finance" as const },
    { pattern: /^\/admin\/agencies/, screen: "agencies" as const },
    { pattern: /^\/admin\/team/, screen: "team" as const },
    { pattern: /^\/admin\/partners/, screen: "partners" as const },
    { pattern: /^\/admin\/abonnement/, screen: "subscription" as const },
    { pattern: /^\/admin\/newsletter/, screen: "newsletter" as const },
    { pattern: /^\/admin\/history/, screen: "history" as const },
  ],
  // Rien que la livraison à moto, la messagerie et son propre compte.
  MOTO_MANAGER: [
    { pattern: /^\/admin\/(?!moto|messages|settings|rapport)[^/]/, screen: "other" as const },
  ],
  COURIER: [
    { pattern: /^\/admin\/moto/, screen: "moto" as const },
    { pattern: /^\/admin\/contenus/, screen: "contents" as const },
    { pattern: /^\/admin\/finance/, screen: "finance" as const },
    { pattern: /^\/admin\/delivery-requests/, screen: "deliveryRequests" as const },
    { pattern: /^\/admin\/agencies/, screen: "agencies" as const },
    { pattern: /^\/admin\/team/, screen: "team" as const },
    { pattern: /^\/admin\/newsletter/, screen: "newsletter" as const },
    { pattern: /^\/admin\/history/, screen: "history" as const },
    { pattern: /^\/admin\/customers/, screen: "customers" as const },
  ],
};

/** Écran demandé mais interdit au rôle courant, s'il y en a un. */
export function deniedScreen(
  pathname: string,
  role?: string | null,
): keyof AdminDictionary["nav"]["deniedScreens"] | null {
  if (!role) return null;
  return DENIED[role]?.find((entry) => entry.pattern.test(pathname))?.screen ?? null;
}

/** Libellé du premier écran pour un livreur : ses livraisons (clé de menu). */
const ROLE_HOME: Record<string, keyof AdminDictionary["nav"]["links"]> = {
  COURIER: "dashboard",
};

/**
 * Libellés lisibles des rôles (clés du dictionnaire d'administration).
 *
 * La fiche équipe, le filtre de rôles et la barre de navigation s'appuient sur
 * ces clés pour afficher le rôle dans la langue du visiteur.
 */
/**
 * Rôles connus, dans l'ordre d'affichage des fiches d'équipe.
 *
 * Les libellés vivent dans le dictionnaire (`t.admin.roles`) : cet ordre ne
 * sert qu'à parcourir les rôles sans en oublier un.
 */
export const ROLE_KEYS = [
  "SUPER_ADMIN",
  "ADMIN",
  "COUNTRY_ADMIN",
  "MANAGER",
  "LOGISTICS_MANAGER",
  "IMPORT_EXPORT_MANAGER",
  "WAREHOUSE_MANAGER",
  "DELIVERY_MANAGER",
  "MOTO_MANAGER",
  "FINANCE_MANAGER",
  "SALES_MANAGER",
  "AGENT",
  "TRACKING_AGENT",
  "CUSTOMER_SERVICE",
  "STOCK_KEEPER",
  "DRIVER",
  "COURIER",
  "PARTNER",
  "CUSTOMER_COMPANY",
  "CUSTOMER_INDIVIDUAL",
] as const;
export function AdminNav({
  email,
  name,
  role,
  avatarUrl,
  unreadMessages = 0,
}: {
  email?: string | null;
  name?: string | null;
  role?: string | null;
  avatarUrl?: string | null;
  /** Conversations internes avec du neuf (pastille du menu). */
  unreadMessages?: number;
} = {}) {
  const pathname = usePathname() ?? "/admin";
  const { t } = useDictionary();

  const isActive = (href: string, exact?: boolean) =>
    pathname === href || (!exact && pathname.startsWith(`${href}/`));

  // Sans rôle connu (profil momentanément indisponible), on n'affiche que le
  // strict minimum plutôt que d'exposer des écrans inaccessibles.
  const links = LINKS.filter((link) =>
    role ? link.roles.includes(role) : link.roles.includes("ADMIN"),
  );

  // Regroupement par section, dans l'ordre déclaré. Une section dont aucun lien
  // n'est visible pour ce rôle n'apparaît pas du tout.
  const groups = SECTION_ORDER.map((section) => ({
    section,
    label: t.admin.nav.sections[section],
    items: links.filter((link) => link.section === section),
  })).filter((group) => group.items.length > 0);

  // Un livreur atterrit sur « Mes livraisons » : son écran d'accueil porte ce
  // nom, pas celui du tableau de bord.
  const labelOf = (link: (typeof LINKS)[number]) => {
    const key = link.exact ? (ROLE_HOME[role ?? ""] ?? link.label) : link.label;
    return role === "COURIER" && link.exact && ROLE_HOME.COURIER === key
      ? t.admin.nav.courierHome
      : t.admin.nav.links[key];
  };

  const current = links.find((link) => isActive(link.href, link.exact));
  // Ouvert pour une page donnée : en changer referme le menu du téléphone.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === pathname;

  // La liste dépasse l'écran : l'écran ouvert doit y être visible.
  const aside = useRef<HTMLElement>(null);
  useEffect(() => {
    const box = aside.current;
    const link = box?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!box || !link) return;
    const top = link.getBoundingClientRect().top - box.getBoundingClientRect().top;
    if (top < 0 || top > box.clientHeight - 48) {
      box.scrollTop += top - box.clientHeight / 2;
    }
  }, [pathname]);

  return (
    /* `min-w-0` : sans lui, la rangée d'onglets mobile (`w-max`, volontairement
       large pour défiler) imposait sa largeur à toute la colonne, et la page
       entière débordait horizontalement de ~1800 px. Le défilement des onglets
       doit rester *dans* leur bande, pas sur le document. */
    <div className="w-full min-w-0 lg:w-auto lg:shrink-0">
      {/* Ordinateur : barre latérale.
          Elle reste en place pendant que le contenu défile, et défile seule
          quand la fenêtre est trop courte pour la montrer en entier : la lire
          ne fait plus perdre le fil du tableau de droite. */}
      <aside ref={aside} className="sticky top-20 hidden max-h-[calc(100dvh-6rem)] w-56 shrink-0 self-start overflow-y-auto overscroll-contain pb-4 lg:block">
        <div>
          <nav className="mt-2 space-y-4">
            {groups.map((group) => (
              <div key={group.section}>
                <p className="px-3 pb-1 text-xs font-semibold text-muted">
                  {group.label}
                </p>
                <div className="space-y-0.5">
                  {group.items.map((link) => {
                    const active = isActive(link.href, link.exact);
                    return (
                      <Link
                        key={link.href}
                        href={link.href}
                        aria-current={active ? "page" : undefined}
                        className={`relative flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                          active
                            ? "bg-brand-soft font-semibold text-brand-dark"
                            : "text-muted hover:bg-black/[0.04] hover:text-foreground"
                        }`}
                      >
                        {active && (
                          <span
                            aria-hidden
                            className="absolute inset-y-1.5 left-0 w-1 rounded-full bg-brand"
                          />
                        )}
                        <link.icon
                          className={`size-4 shrink-0 ${active ? "text-brand" : ""}`}
                        />
                        {labelOf(link)}
                        {"badge" in link && unreadMessages > 0 && (
                          <span className="ml-auto rounded-full bg-brand px-1.5 py-0.5 text-xs font-semibold">
                            {unreadMessages}
                          </span>
                        )}
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>

          {role !== "COURIER" && role !== "MOTO_MANAGER" && (
            <Link
              href="/admin/shipments/new"
              className="mt-4 flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-brand/40 bg-brand/5 px-3 py-2.5 text-sm font-semibold text-brand-dark transition-colors hover:bg-brand/10"
            >
              {t.admin.nav.newShipment}
            </Link>
          )}

          <div className="mt-4 rounded-lg border border-line bg-surface p-3">
            <div className="flex items-center gap-2 text-[13px] font-medium text-muted">
              <IconGrid className="size-3.5" />
              {t.admin.nav.shortcuts}
            </div>
            <Link
              href="/client"
              className="mt-1 block py-1.5 text-xs font-medium text-brand hover:underline"
            >
              {t.admin.nav.clientSpace}
            </Link>
            <Link
              href="/suivi"
              className="block py-1.5 text-xs font-medium text-brand hover:underline"
            >
              {t.admin.nav.publicTracking}
            </Link>
          </div>

          {(name || email) && (
            <div className="mt-4 rounded-lg border border-line bg-surface p-3">
              <p className="text-xs font-semibold text-muted">
                {t.admin.nav.signedIn}
              </p>
              <div className="mt-1 flex items-center gap-2">
                {avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={avatarUrl}
                    alt=""
                    className="size-7 shrink-0 rounded-full border border-line object-cover"
                  />
                ) : (
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-brand-soft text-xs font-semibold uppercase text-brand-dark">
                    {(name ?? email ?? "?").slice(0, 2)}
                  </span>
                )}
                <p className="min-w-0 truncate text-xs font-semibold">
                  {name ?? email}
                </p>
              </div>
              {name && email && (
                <p className="truncate text-[13px] text-muted">{email}</p>
              )}
              {role && (
                <p className="mt-1 inline-flex rounded-full bg-brand-soft px-2 py-0.5 text-xs font-semibold text-brand-dark">
                  {t.admin.roles[role as keyof typeof t.admin.roles] ?? role}
                </p>
              )}
              <Link
                href="/admin/settings"
                className="mt-2 inline-block text-[13px] font-medium text-brand hover:underline"
              >
                {t.admin.nav.accountSettings}
              </Link>
            </div>
          )}
        </div>
      </aside>

      {/* Téléphone et tablette : un bouton, puis les mêmes familles. */}
      <div className="lg:hidden">
        <button
          type="button"
          aria-expanded={open}
          aria-controls="menu-equipe"
          onClick={() => setOpenOn(open ? null : pathname)}
          className="flex min-h-12 w-full items-center gap-3 rounded-xl border border-line bg-surface px-4 text-left text-[15px] font-semibold"
        >
          {current && <current.icon className="size-5 shrink-0 text-brand-dark" />}
          <span className="min-w-0 flex-1 truncate">
            {current ? labelOf(current) : t.nav.menuOpen}
          </span>
          {unreadMessages > 0 && !open && (
            <span className="rounded-full bg-brand px-2 py-0.5 text-xs font-semibold">
              {unreadMessages}
            </span>
          )}
          {open ? <IconClose className="size-5 shrink-0" /> : <IconMenu className="size-5 shrink-0" />}
        </button>
        <nav
          id="menu-equipe"
          hidden={!open}
          className="mt-2 rounded-xl border border-line bg-surface p-3"
        >
          <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
            {groups.map((group) => (
              <div key={group.section}>
                <p className="px-2 pb-1 text-[13px] font-semibold text-muted">{group.label}</p>
                {group.items.map((link) => {
                  const active = isActive(link.href, link.exact);
                  return (
                    <Link
                      key={link.href}
                      href={link.href}
                      aria-current={active ? "page" : undefined}
                      onClick={() => setOpenOn(null)}
                      className={`flex min-h-11 items-center gap-3 rounded-lg px-2 text-[15px] ${
                        active ? "bg-brand-soft font-semibold text-brand-dark" : ""
                      }`}
                    >
                      <link.icon className="size-5 shrink-0" />
                      {labelOf(link)}
                      {"badge" in link && unreadMessages > 0 && (
                        <span className="ml-auto rounded-full bg-brand px-2 py-0.5 text-xs font-semibold">
                          {unreadMessages}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            ))}
          </div>
        </nav>
      </div>
    </div>
  );
}
