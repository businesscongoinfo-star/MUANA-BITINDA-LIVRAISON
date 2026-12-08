import Link from "next/link";
import { AccountMenu } from "./account-menu";
import { MobileNav } from "./mobile-nav";
import { Logo, LogoLockup } from "./logo";
import { IconArrowRight, IconPhone } from "./icons";
import { getSiteSettings, getStats, type SiteSettings } from "@/lib/api";
import { readSession } from "@/lib/server-api";

export type Section = "suivi" | "client" | "admin" | "destinations";

const NAV: { href: string; label: string; key: Section; hint: string }[] = [
  {
    href: "/destinations",
    label: "Destinations",
    key: "destinations",
    hint: "Chine, Turquie, Nigeria…",
  },
  {
    href: "/suivi",
    label: "Suivre un colis",
    key: "suivi",
    hint: "Numéro MB-…",
  },
  {
    href: "/client",
    label: "Espace client",
    key: "client",
    hint: "Mes colis et reçus",
  },
  {
    href: "/admin",
    label: "Espace admin",
    key: "admin",
    hint: "Gestion des expéditions",
  },
];

/** Lien téléphonique normalisé (`tel:` sans espaces ni parenthèses). */
function telHref(value: string): string {
  return `tel:${value.replace(/[^\d+]/g, "")}`;
}

/**
 * Coordonnées publiées depuis Réglages.
 *
 * L'en-tête et le pied de page lisent les valeurs enregistrées (`GET /api/site`)
 * plutôt que la constante figée : changer un numéro dans Réglages met le site à
 * jour sans redéploiement.
 */
export async function SiteHeader({
  active,
  site,
}: {
  active?: Section;
  site?: SiteSettings;
}) {
  const contact = site ?? (await getSiteSettings());
  return (
    <header className="sticky top-0 z-30 border-b border-line/80 bg-surface/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 w-full max-w-7xl items-center gap-3 px-4 sm:px-6">
        <Link
          href="/"
          className="flex shrink-0 items-center"
          aria-label="Accueil — Muana Bitinda Logistique"
        >
          <LogoLockup size="xs" priority subtitle="Logistique" />
        </Link>

        <nav className="ml-3 hidden flex-1 items-center gap-1 md:flex">
          {NAV.map((item) => (
            <Link
              key={item.key}
              href={item.href}
              className={`rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                active === item.key
                  ? "bg-brand/10 text-brand-dark"
                  : "text-muted hover:bg-black/[0.04] hover:text-foreground"
              }`}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-2">
          <a
            href={telHref(contact.phone)}
            className="hidden items-center gap-2 rounded-lg border border-line px-3 py-2 text-xs font-medium text-muted transition-colors hover:border-brand hover:text-brand-dark lg:flex"
          >
            <IconPhone className="size-4" />
            {contact.phone}
          </a>
          <Link
            href="/suivi"
            className="hidden items-center gap-1.5 rounded-lg bg-brand px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-dark sm:flex"
          >
            Suivre un colis
            <IconArrowRight className="size-4" />
          </Link>
          <AccountMenu />
          <MobileNav items={NAV} active={active} phone={contact.phone} />
        </div>
      </div>
    </header>
  );
}

/**
 * Bandeau d'information, affiché uniquement quand la base Firebase n'est pas
 * encore branchée côté API (réponse `demo: true`). Il disparaît dès que
 * `FIREBASE_SERVICE_ACCOUNT` est renseignée sur Vercel.
 */
export function DemoBanner({ scope }: { scope?: string }) {
  return (
    <div className="border-b border-amber-200 bg-amber-50">
      <div className="mx-auto w-full max-w-7xl px-4 py-2 text-[11px] leading-relaxed text-amber-900 sm:px-6 sm:text-xs">
        <span className="mr-1.5 inline-flex items-center rounded-full bg-amber-200/70 px-2 py-0.5 font-semibold uppercase tracking-wide">
          Démo
        </span>
        Données d&apos;exemple — la base Firebase n&apos;est pas encore
        connectée (<code className="font-mono">FIREBASE_SERVICE_ACCOUNT</code>).
        {scope ? ` ${scope}` : ""}
      </div>
    </div>
  );
}

/**
 * Variante pour les pages protégées : interroge l'API pour savoir si elle sert
 * encore le jeu de démonstration, et n'affiche le bandeau que dans ce cas.
 */
export async function DemoBannerGate({ scope }: { scope?: string }) {
  let demo = false;
  try {
    const session = await readSession();
    const stats = await getStats(session);
    demo = Boolean(stats.demo);
  } catch {
    demo = false;
  }

  return demo ? <DemoBanner scope={scope} /> : null;
}

export async function SiteFooter({ site }: { site?: SiteSettings }) {
  const contact = site ?? (await getSiteSettings());
  return (
    <footer className="mt-auto border-t border-line bg-surface">
      <div className="mx-auto grid w-full max-w-7xl gap-8 px-4 py-10 sm:px-6 md:grid-cols-[1.3fr_1fr_1fr]">
        <div>
          <div className="flex items-center gap-2.5">
            <Logo size="sm" />
            <span className="flex flex-col leading-tight">
              <span className="text-sm font-semibold">Muana Bitinda</span>
              <span className="text-[10px] uppercase tracking-[0.14em] text-muted">
                Logistique
              </span>
            </span>
          </div>
          <p className="mt-3 max-w-xs text-xs leading-relaxed text-muted">
            Fret aérien et routier depuis la Chine, la Turquie, les Émirats, le
            Nigeria et le Cameroun vers le Congo et toute l&apos;Afrique
            centrale.
          </p>
        </div>

        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
            Services
          </p>
          <ul className="mt-3 space-y-2 text-sm">
            <li>
              <Link href="/suivi" className="text-muted hover:text-foreground">
                Suivre un colis
              </Link>
            </li>
            <li>
              <Link href="/compte" className="text-muted hover:text-foreground">
                Mon compte client
              </Link>
            </li>
            <li>
              <Link href="/client" className="text-muted hover:text-foreground">
                Suivre avec un reçu
              </Link>
            </li>
            <li>
              <Link
                href="/destinations"
                className="text-muted hover:text-foreground"
              >
                Destinations &amp; délais
              </Link>
            </li>
            <li>
              <Link href="/aide" className="text-muted hover:text-foreground">
                Aide &amp; questions fréquentes
              </Link>
            </li>
            <li>
              <Link href="/admin" className="text-muted hover:text-foreground">
                Espace administration
              </Link>
            </li>
          </ul>
        </div>

        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
            Contact
          </p>
          <ul className="mt-3 space-y-2 text-sm text-muted">
            <li>
              {contact.city} · {contact.address}
            </li>
            <li>
              <a href={telHref(contact.phone)} className="hover:text-foreground">
                {contact.phone}
              </a>
            </li>
            {contact.phoneSouth && (
              <>
                <li>Pointe-Noire · Agence portuaire</li>
                <li>
                  <a
                    href={telHref(contact.phoneSouth)}
                    className="hover:text-foreground"
                  >
                    {contact.phoneSouth}
                  </a>
                </li>
              </>
            )}
            <li>
              <a
                href={`mailto:${contact.email}`}
                className="break-all hover:text-foreground"
              >
                {contact.email}
              </a>
            </li>
          </ul>
        </div>
      </div>
      <div className="border-t border-line">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-1 px-4 py-4 text-[11px] text-muted sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <span>© Muana Bitinda Livraison</span>
          <span className="flex flex-wrap gap-x-3 gap-y-1">
            <Link href="/aide" className="hover:text-foreground">
              Aide
            </Link>
            <Link href="/confidentialite" className="hover:text-foreground">
              Confidentialité
            </Link>
            <Link href="/conditions" className="hover:text-foreground">
              Conditions d’utilisation
            </Link>
            <a
              href={`mailto:${contact.supportEmail || contact.email}`}
              className="hover:text-foreground"
            >
              {contact.supportEmail || contact.email}
            </a>
          </span>
        </div>
      </div>
    </footer>
  );
}
