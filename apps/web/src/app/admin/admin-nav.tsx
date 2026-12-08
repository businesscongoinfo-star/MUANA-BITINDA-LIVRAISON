"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  IconChart,
  IconClock,
  IconGlobe,
  IconGrid,
  IconMail,
  IconPackage,
  IconReceipt,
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

const LINKS = [
  {
    href: "/admin",
    label: "Tableau de bord",
    icon: IconChart,
    exact: true,
    roles: STAFF_ROLES,
  },
  {
    href: "/admin/shipments",
    label: "Expéditions",
    icon: IconPackage,
    roles: OPS_ROLES,
  },
  {
    href: "/admin/incoming",
    label: "Entrantes",
    icon: IconTruck,
    roles: OPS_ROLES,
  },
  {
    href: "/admin/containers",
    label: "Conteneurs",
    icon: IconPackage,
    roles: [...GOVERNANCE_ROLES, "AGENT", "STOCK_KEEPER"],
  },
  {
    href: "/admin/incidents",
    label: "Incidents",
    icon: IconShield,
    roles: [...GOVERNANCE_ROLES, "AGENT", "CUSTOMER_SERVICE", "TRACKING_AGENT"],
  },
  {
    href: "/admin/messages",
    // Ouvert à **tout le personnel** : c'est une messagerie entre collègues,
    // pas un écran de gestion. L'API ne demande aucune permission au-delà
    // d'une session de personnel.
    label: "Messages",
    icon: IconMail,
    roles: STAFF_ROLES,
    badge: true,
  },
  {
    href: "/admin/notifications",
    label: "Envois",
    icon: IconMail,
    roles: GOVERNANCE_ROLES,
  },
  {
    href: "/admin/whatsapp",
    // Super administrateur et administrateur seulement : le canal se règle au
    // niveau du réseau, pas d'un bureau.
    label: "WhatsApp",
    icon: IconWhatsapp,
    roles: ["SUPER_ADMIN", "ADMIN"],
  },
  {
    href: "/admin/delivery-requests",
    label: "Demandes",
    icon: IconTruck,
    roles: [...GOVERNANCE_ROLES, "AGENT", "TRACKING_AGENT", "CUSTOMER_SERVICE"],
  },
  {
    href: "/admin/support",
    // Support et réclamations : mêmes profils que les demandes clients.
    label: "Support",
    icon: IconMail,
    roles: [...GOVERNANCE_ROLES, "AGENT", "TRACKING_AGENT", "CUSTOMER_SERVICE"],
  },
  {
    href: "/admin/quotes",
    // Le lien n'est qu'une commodité : l'API exige `support.manage`.
    label: "Devis",
    icon: IconReceipt,
    roles: [...GOVERNANCE_ROLES, "CUSTOMER_SERVICE"],
  },
  {
    href: "/admin/faq",
    label: "FAQ du site",
    icon: IconMail,
    roles: ["SUPER_ADMIN", "ADMIN", "COUNTRY_ADMIN"],
  },
  {
    href: "/admin/customers",
    label: "Clients",
    icon: IconUsers,
    roles: [...GOVERNANCE_ROLES, "AGENT", "TRACKING_AGENT", "CUSTOMER_SERVICE"],
  },
  {
    href: "/admin/newsletter",
    label: "Newsletter",
    icon: IconMail,
    roles: GOVERNANCE_ROLES,
  },
  {
    href: "/admin/history",
    label: "Historique",
    icon: IconClock,
    roles: GOVERNANCE_ROLES,
  },
  { href: "/admin/team", label: "Équipe", icon: IconGrid, roles: GOVERNANCE_ROLES },
  {
    href: "/admin/agencies",
    label: "Agences",
    icon: IconWarehouse,
    roles: GOVERNANCE_ROLES,
  },
  {
    href: "/admin/network",
    label: "Réseau",
    icon: IconGlobe,
    roles: [...GOVERNANCE_ROLES, "MANAGER"],
  },
  {
    href: "/admin/settings",
    label: "Réglages",
    icon: IconShield,
    roles: [...STAFF_ROLES],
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
const DENIED: Record<string, { pattern: RegExp; screen: string }[]> = {
  ADMIN: [],
  SUPER_ADMIN: [],
  MANAGER: [
    { pattern: /^\/admin\/whatsapp/, screen: "WhatsApp" },
    { pattern: /^\/admin\/settings/, screen: "Réglages" },
  ],
  AGENT: [
    { pattern: /^\/admin\/whatsapp/, screen: "WhatsApp" },
    { pattern: /^\/admin\/agencies/, screen: "Agences" },
    { pattern: /^\/admin\/team/, screen: "Équipe" },
    { pattern: /^\/admin\/newsletter/, screen: "Newsletter" },
    { pattern: /^\/admin\/history/, screen: "Historique" },
  ],
  COURIER: [
    { pattern: /^\/admin\/delivery-requests/, screen: "Demandes de livraison" },
    { pattern: /^\/admin\/agencies/, screen: "Agences" },
    { pattern: /^\/admin\/team/, screen: "Équipe" },
    { pattern: /^\/admin\/newsletter/, screen: "Newsletter" },
    { pattern: /^\/admin\/history/, screen: "Historique" },
    { pattern: /^\/admin\/customers/, screen: "Clients" },
  ],
};

/** Écran demandé mais interdit au rôle courant, s'il y en a un. */
export function deniedScreen(pathname: string, role?: string | null) {
  if (!role) return null;
  return DENIED[role]?.find((entry) => entry.pattern.test(pathname))?.screen ?? null;
}

/** Libellé du premier écran pour un livreur : ses livraisons. */
const ROLE_HOME: Record<string, string> = {
  COURIER: "Mes livraisons",
};

/** Libellés lisibles des rôles de la fiche équipe. */
const ROLE_LABELS: Record<string, string> = {
  SUPER_ADMIN: "Super Administrateur",
  ADMIN: "Administrateur",
  COUNTRY_ADMIN: "Administrateur pays",
  MANAGER: "Responsable",
  LOGISTICS_MANAGER: "Resp. logistique",
  IMPORT_EXPORT_MANAGER: "Resp. import-export",
  WAREHOUSE_MANAGER: "Resp. entrepôt",
  DELIVERY_MANAGER: "Resp. livraisons",
  FINANCE_MANAGER: "Resp. financier",
  SALES_MANAGER: "Resp. commercial",
  AGENT: "Agent",
  TRACKING_AGENT: "Agent de suivi",
  CUSTOMER_SERVICE: "Service client",
  STOCK_KEEPER: "Gestion de stock",
  DRIVER: "Chauffeur",
  COURIER: "Livreur",
  PARTNER: "Partenaire",
  CUSTOMER_COMPANY: "Client entreprise",
  CUSTOMER_INDIVIDUAL: "Client particulier",
};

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

  const isActive = (href: string, exact?: boolean) =>
    exact ? pathname === href : pathname.startsWith(href);

  // Sans rôle connu (profil momentanément indisponible), on n'affiche que le
  // strict minimum plutôt que d'exposer des écrans inaccessibles.
  const links = LINKS.filter((link) =>
    role ? link.roles.includes(role) : link.roles.includes("ADMIN"),
  );

  const labelOf = (link: (typeof LINKS)[number]) =>
    link.exact ? (ROLE_HOME[role ?? ""] ?? link.label) : link.label;

  return (
    <>
      {/* Ordinateur : barre latérale */}
      <aside className="hidden w-56 shrink-0 lg:block">
        <div className="sticky top-24">
          <p className="px-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">
            Administration
          </p>
          <nav className="mt-2 space-y-1">
            {links.map((link) => {
              const active = isActive(link.href, link.exact);
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className={`flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                    active
                      ? "bg-brand text-white shadow-sm"
                      : "text-muted hover:bg-black/[0.04] hover:text-foreground"
                  }`}
                >
                  <link.icon className="size-4 shrink-0" />
                  {labelOf(link)}
                  {"badge" in link && unreadMessages > 0 && (
                    <span className="ml-auto rounded-full bg-white/25 px-1.5 py-0.5 text-[10px] font-semibold">
                      {unreadMessages}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>

          {role !== "COURIER" && (
            <Link
              href="/admin/shipments/new"
              className="mt-4 flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-brand/40 bg-brand/5 px-3 py-2.5 text-sm font-semibold text-brand-dark transition-colors hover:bg-brand/10"
            >
              + Nouvelle expédition
            </Link>
          )}

          <div className="mt-4 rounded-lg border border-line bg-surface p-3">
            <div className="flex items-center gap-2 text-[11px] font-medium text-muted">
              <IconGrid className="size-3.5" />
              Raccourcis
            </div>
            <Link
              href="/client"
              className="mt-2 block text-xs font-medium text-brand hover:underline"
            >
              Espace client ↗
            </Link>
            <Link
              href="/suivi"
              className="mt-1 block text-xs font-medium text-brand hover:underline"
            >
              Suivi public ↗
            </Link>
          </div>

          {(name || email) && (
            <div className="mt-4 rounded-lg border border-line bg-surface p-3">
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">
                Connecté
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
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-brand-soft text-[10px] font-semibold uppercase text-brand-dark">
                    {(name ?? email ?? "?").slice(0, 2)}
                  </span>
                )}
                <p className="min-w-0 truncate text-xs font-semibold">
                  {name ?? email}
                </p>
              </div>
              {name && email && (
                <p className="truncate text-[11px] text-muted">{email}</p>
              )}
              {role && (
                <p className="mt-1 inline-flex rounded-full bg-brand-soft px-2 py-0.5 text-[10px] font-semibold text-brand-dark">
                  {ROLE_LABELS[role] ?? role}
                </p>
              )}
              <Link
                href="/admin/settings"
                className="mt-2 inline-block text-[11px] font-medium text-brand hover:underline"
              >
                Réglages du compte
              </Link>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile / tablette : onglets défilants */}
      <div className="-mx-4 overflow-x-auto px-4 lg:hidden">
        <nav className="flex w-max items-center gap-1.5 rounded-xl border border-line bg-surface p-1">
          {links.map((link) => {
            const active = isActive(link.href, link.exact);
            return (
              <Link
                key={link.href}
                href={link.href}
                className={`flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-[13px] font-medium transition-colors ${
                  active
                    ? "bg-brand text-white"
                    : "text-muted hover:text-foreground"
                }`}
              >
                <link.icon className="size-4" />
                {labelOf(link)}
                {"badge" in link && unreadMessages > 0 && (
                  <span
                    className={`rounded-full px-1.5 text-[10px] font-semibold ${
                      active ? "bg-white/25" : "bg-brand/15 text-brand-dark"
                    }`}
                  >
                    {unreadMessages}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      </div>
    </>
  );
}
