import { connection } from "next/server";
import Link from "next/link";
import { AccountMenu } from "./account-menu";
import { MobileNav } from "./mobile-nav";
import { LogoLockup } from "./logo";
import { IconMail, IconPhone, IconSearch } from "./icons";
import { NewsletterSignup } from "./newsletter-signup";
import {
  getSiteSettings,
  getStats,
  type PublicOffice,
  type SiteFeatures,
  type SiteSettings,
} from "@/lib/api";
import { readSession } from "@/lib/server-api";
import { adminText, type ScreenKey } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";
import { dictionary, fill, type Dictionary } from "@/lib/i18n";
import type { Locale } from "@mb/shared";
import { LanguageSwitcher } from "./language-switcher";
import { ThemeToggle } from "./theme-toggle";
import { PHONE_DISPLAY, telHref, whatsappHref } from "@/lib/contact";
import { brand } from "@/lib/brand";

export type Section =
  | "suivi"
  | "client"
  | "admin"
  | "destinations"
  | "services"
  | "import-export"
  | "livraison"
  | "apropos"
  | "contact"
  | "devis"
  | "boutique"
  | "moto"
  | "devenir"
  | "tarifs"
  | "aide";

/**
 * Toutes les entrées, pour le tiroir du téléphone. Un service fermé par
 * l'administration n'y figure pas : aucun lien ne mène à une porte close.
 */
function navItems(
  t: Dictionary,
  features: SiteFeatures,
): { href: string; label: string; key: Section; hint: string }[] {
  const items: { href: string; label: string; key: Section; hint: string; open?: boolean }[] = [
    { href: "/suivi", label: t.nav.track, key: "suivi", hint: t.track.text },
    { href: "/#services", label: t.nav.services, key: "services", hint: t.services.intro },
    { href: "/destinations", label: t.nav.destinations, key: "destinations", hint: t.destinations.openCorridors },
    { href: "/tarifs", label: t.nav.rates, key: "tarifs", hint: t.nav.ratesHint },
    { href: "/course-moto", label: t.moto.nav, key: "moto", hint: t.moto.text, open: features.moto },
    { href: "/boutique", label: t.nav.shop, key: "boutique", hint: t.shop.intro, open: features.shop },
    { href: "/devenir-fournisseur", label: t.shop.becomeVendor, key: "devenir", hint: t.shop.bvIntro, open: features.shop && features.vendorSignup },
    { href: "/#devis", label: t.nav.askQuote, key: "devis", hint: t.quote.intro, open: features.quotes },
    { href: "/aide", label: t.nav.help, key: "aide", hint: t.help.title },
    { href: "/#contact", label: t.nav.contact, key: "contact", hint: t.contact.title },
  ];
  return items.filter((item) => item.open !== false);
}

/** La barre d'ordinateur garde l'essentiel ; l'aide attend les écrans larges. */
const BAR: Section[] = ["services", "destinations", "tarifs", "moto", "boutique", "aide"];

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
  // Langue de la vitrine : choix du visiteur, sinon réglage de l'administration.
  const locale = await currentLocale(contact.defaultLocale);
  const t = dictionary(locale);
  const items = navItems(t, contact.features);
  const themeLabels = {
    auto: t.nav.themeAuto,
    dark: t.nav.themeDark,
    light: t.nav.themeLight,
  };

  // Espace de travail : pas d'entrées de vitrine, la navigation utile est la
  // barre latérale et « Site public » ramène à l'accueil.
  if (active === "admin") {
    return (
      <header className="print:hidden sticky top-0 z-30 border-b border-line bg-surface">
        <div className="mx-auto flex h-16 w-full max-w-7xl items-center gap-3 px-4 sm:px-6">
          <Link href="/" className="flex shrink-0 items-center" aria-label={`${brand().name}, ${t.nav.home}`}>
            <LogoLockup size="sm" priority />
          </Link>
          <div className="ml-auto flex items-center gap-2">
            <Link
              href="/"
              className="hidden min-h-10 items-center rounded-lg border border-line px-3 text-sm font-medium text-muted hover:border-brand hover:text-foreground sm:flex"
            >
              {t.nav.publicSite}
            </Link>
            <ThemeToggle labels={themeLabels} />
            <AccountMenu locale={locale} />
          </div>
        </div>
      </header>
    );
  }

  return (
    <>
      {/* Bandeau de service : joindre l'agence, changer de langue. Il défile
          avec la page, la barre principale reste. */}
      <div className="hidden bg-[#0a2a1f] text-white md:block">
        <div className="mx-auto flex h-11 w-full max-w-7xl items-center gap-6 px-6 text-sm">
          <a
            href={telHref(contact.phone)}
            className="flex items-center gap-2 font-medium tabular-nums hover:underline hover:underline-offset-4"
          >
            <IconPhone className="size-4 text-brand" />
            {PHONE_DISPLAY(contact.phone)}
          </a>
          <a
            href={`mailto:${contact.email}`}
            className="hidden items-center gap-2 text-white/85 hover:underline hover:underline-offset-4 lg:flex"
          >
            <IconMail className="size-4 text-brand" />
            {contact.email}
          </a>
          <p className="hidden min-w-0 truncate text-white/75 xl:block">{contact.hours}</p>
          <div className="ml-auto flex items-center gap-2 text-foreground">
            <LanguageSwitcher locale={locale} siteDefault={contact.defaultLocale} />
            <ThemeToggle labels={themeLabels} tone="dark" />
          </div>
        </div>
      </div>

      <header className="print:hidden sticky top-0 z-30 border-b border-line bg-surface">
        {/* Sous 400 px (iPhone SE, petits Android) la barre est pleine : marges
            et écarts se resserrent pour que le bouton de menu ne soit jamais
            rogné par le bord droit. */}
        <div className="mx-auto flex h-16 w-full max-w-7xl items-center gap-2 px-3 sm:gap-4 sm:px-6 lg:h-[76px] xl:gap-8">
          <Link href="/" className="flex shrink-0 items-center" aria-label={`${brand().name}, ${t.nav.home}`}>
            <LogoLockup size="sm" priority />
          </Link>

          <nav className="hidden h-full min-w-0 items-stretch gap-1 lg:flex" aria-label={t.nav.services}>
            {items
              .filter((item) => BAR.includes(item.key))
              .map((item) => (
                <Link
                  key={item.key}
                  href={item.href}
                  aria-current={active === item.key ? "page" : undefined}
                  className={`relative flex items-center whitespace-nowrap px-2.5 text-[15px] font-medium xl:px-3.5 ${
                    item.key === "aide" ? "max-xl:hidden" : ""
                  } ${
                    active === item.key
                      ? "text-foreground after:absolute after:inset-x-2.5 after:bottom-0 after:h-[3px] after:bg-brand"
                      : "text-muted hover:text-foreground"
                  }`}
                >
                  {item.label}
                </Link>
              ))}
          </nav>

          <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
            {/* Le suivi est l'action la plus demandée : il reste visible même
                sur téléphone, réduit à son icône. */}
            <Link
              href="/suivi"
              title={t.nav.track}
              aria-label={t.nav.track}
              className="hidden min-h-10 items-center gap-2 whitespace-nowrap rounded-lg border border-line px-3 text-sm font-semibold hover:border-brand min-[360px]:flex"
            >
              <IconSearch className="size-4" />
              <span className="hidden xl:inline">{t.nav.track}</span>
            </Link>
            {contact.features.quotes && (
              <Link
                href="/#devis"
                className="hidden min-h-10 items-center whitespace-nowrap rounded-lg bg-brand px-4 text-sm font-semibold hover:bg-brand-light sm:flex"
              >
                {t.nav.askQuote}
              </Link>
            )}
            <AccountMenu locale={locale} />
            <MobileNav
              items={items}
              active={active}
              phone={contact.phone}
              labels={{
                open: t.nav.menuOpen,
                close: t.nav.menuClose,
                call: t.nav.callAgency,
                language: t.nav.language,
                theme: t.nav.theme,
              }}
              language={<LanguageSwitcher locale={locale} siteDefault={contact.defaultLocale} />}
              theme={<ThemeToggle labels={themeLabels} />}
            />
          </div>
        </div>
      </header>
    </>
  );
}

/**
 * Bandeau d'information, affiché uniquement quand la base Firebase n'est pas
 * encore branchée côté API (réponse `demo: true`). Il disparaît dès que
 * `FIREBASE_SERVICE_ACCOUNT` est renseignée sur Vercel.
 */
export function DemoBanner({
  scope,
  text,
}: {
  scope?: string;
  text: (key: ScreenKey) => string;
}) {
  return (
    <div className="border-b border-amber-500/30 bg-amber-500/15">
      <div className="mx-auto w-full max-w-7xl px-4 py-2 text-[13px] leading-relaxed text-amber-200 sm:px-6 sm:text-xs">
        <span className="mr-1.5 inline-flex items-center rounded-full bg-amber-200 text-amber-950 px-2 py-0.5 font-semibold ">
          {text("demo/bandeau-titre")}
        </span>
        {fill(text("demo/bandeau-texte"), {
          var: "FIREBASE_SERVICE_ACCOUNT",
        })}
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

  const locale = await currentLocale();
  return demo ? <DemoBanner scope={scope} text={adminText(locale)} /> : null;
}

/**
 * Bouton WhatsApp flottant.
 *
 * Le numéro vient des Réglages (`whatsapp`), jamais du code : le changer dans
 * l'administration suffit. Quand aucun numéro n'est renseigné, le bouton
 * disparaît au lieu d'ouvrir une conversation vide — une intégration factice
 * serait pire que pas de bouton du tout.
 */
export function FloatingWhatsapp({
  site,
  locale = "fr",
}: {
  site?: SiteSettings;
  locale?: Locale;
}) {
  const number = (site?.whatsapp ?? "").trim();
  if (!number) return null;
  const t = dictionary(locale);

  return (
    <a
      href={whatsappHref(number, t.whatsappIntro)}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={t.whatsappLabel}
      className="site-fab fixed site-fab--whatsapp bottom-5 right-4 z-40 flex items-center gap-2 rounded-full bg-[#128c4b] size-12 justify-center text-white shadow-lg shadow-black/20 transition-transform hover:scale-[1.03] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:right-6"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" className="size-5 fill-current">
        <path d="M17.5 14.4c-.3-.2-1.8-.9-2.1-1-.3-.1-.5-.2-.7.1-.2.3-.8 1-.9 1.2-.2.2-.3.3-.6.1-.3-.2-1.2-.5-2.3-1.4-.9-.8-1.4-1.7-1.6-2-.2-.3 0-.5.1-.6l.5-.6c.2-.2.2-.3.3-.5.1-.2 0-.4 0-.6 0-.2-.7-1.7-.9-2.3-.2-.6-.5-.5-.7-.5h-.6c-.2 0-.6.1-.9.4-.3.3-1.1 1.1-1.1 2.6s1.1 3 1.3 3.2c.2.2 1.9 3 4.7 4.1 2.3.9 2.8.7 3.3.7.5 0 1.6-.6 1.8-1.3.2-.6.2-1.2.2-1.3-.1-.2-.3-.2-.6-.4zM12 2a10 10 0 0 0-8.5 15.3L2 22l4.8-1.4A10 10 0 1 0 12 2zm0 18.2c-1.5 0-3-.4-4.3-1.2l-.3-.2-3.1.9.9-3-.2-.3A8.2 8.2 0 1 1 12 20.2z" />
      </svg>
    </a>
  );
}

/**
 * Pied de page.
 *
 * Quatre colonnes : présentation, services, informations et mentions légales.
 * Les agences sont lues dans le réseau (sites actifs) ; si l'API ne répond
 * pas, la colonne se réduit à zéro entrée plutôt que d'inventer une adresse.
 */
export async function SiteFooter({
  site,
  offices,
  compact = false,
}: {
  site?: SiteSettings;
  /**
   * Pied de page réduit : une ligne de service.
   *
   * Dans l'espace de travail, le pied marketing (services, destinations,
   * mentions, agences) occupait un écran entier sous chaque formulaire. Un
   * agent n'a pas besoin du plan du site pour déclarer un incident : il garde
   * le contact et les mentions, sur une seule bande.
   */
  compact?: boolean;
  /**
   * Agences à mentionner.
   *
   * Le pied de page ne les charge pas lui-même : `getPublicOffices` interroge
   * l'API sans mise en cache, et l'appeler ici rendait la page 404 (rendue de
   * façon statique) impossible à pré-générer. Les pages qui possèdent déjà la
   * liste (accueil, destinations) la transmettent.
   */
  offices?: PublicOffice[];
}) {
  const contact = site ?? (await getSiteSettings());
  const shown = (offices ?? []).slice(0, 3);
  const locale = await currentLocale(contact.defaultLocale);
  const t = dictionary(locale);

  if (compact) {
    // L'année se lit à la demande : la pré-génération refuse l'horloge.
    await connection();
    return (
      <footer className="print:hidden mt-auto border-t border-line bg-surface">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-1.5 px-4 py-4 text-[13px] text-muted sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>
            © {new Date().getFullYear()} {brand().name}, {t.common.internalWorkspace}
          </p>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <a href={telHref(contact.phone)} className="hover:text-brand-dark">
              {PHONE_DISPLAY(contact.phone)}
            </a>
            <a href={`mailto:${contact.supportEmail ?? contact.email}`} className="hover:text-brand-dark">
              {contact.supportEmail ?? contact.email}
            </a>
            <Link href="/conditions" className="hover:text-brand-dark">
              {t.common.terms}
            </Link>
            <Link href="/confidentialite" className="hover:text-brand-dark">
              {t.common.privacy}
            </Link>
          </p>
        </div>
      </footer>
    );
  }

  const socials = (
    [
      ["Facebook", contact.facebook],
      ["Instagram", contact.instagram],
      ["LinkedIn", contact.linkedin],
      ["WhatsApp", contact.whatsapp && whatsappHref(contact.whatsapp)],
    ] as const
  ).filter(([, href]) => href);
  const columns: { title: string; links: [string, string][] }[] = [
    {
      title: t.common.services,
      links: [
        ...(contact.features.moto ? [["/course-moto", t.moto.nav] as [string, string]] : []),
        ["/#livraison", t.common.localDelivery],
        ["/#import-export", t.nav.importExport],
        ["/#services", t.common.freight],
        ["/destinations", t.common.ourDestinations],
        ["/tarifs", t.nav.rates],
        ["/suivi", t.common.trackLink],
      ],
    },
    {
      title: t.common.information,
      links: [
        ["/#apropos", t.common.about],
        ["/aide", t.common.help],
        ["/#entreprises", t.common.partner],
        ...(contact.features.shop ? [["/boutique", t.nav.shop] as [string, string]] : []),
        ...(contact.features.shop && contact.features.vendorSignup
          ? [["/devenir-fournisseur", t.shop.becomeVendor] as [string, string]]
          : []),
        ["/conditions#livraison", t.common.deliveryPolicy],
        ["/conditions#remboursement", t.common.refundPolicy],
      ],
    },
  ];
  const link = "inline-block py-1 text-white/80 hover:text-white hover:underline hover:underline-offset-4";

  return (
    <footer className="print:hidden mt-auto bg-[#0a2a1f] text-white">
      <div className="border-b border-white/10">
        <div className="mx-auto grid w-full max-w-7xl gap-5 px-4 py-9 sm:px-6 lg:grid-cols-2 lg:items-center lg:gap-14">
          <div>
            <h2 className="text-xl normal-case">{t.newsletter.title}</h2>
            <p className="mt-1 text-[15px] text-white/80">{t.newsletter.text}</p>
          </div>
          <NewsletterSignup />
        </div>
      </div>

      <div className="mx-auto grid w-full max-w-7xl gap-10 px-4 py-12 sm:grid-cols-2 sm:px-6 lg:grid-cols-[1.3fr_1fr_1fr_1.2fr]">
        <div>
          <LogoLockup size="md" tone="dark" />
          <p className="mt-4 max-w-xs text-sm leading-relaxed text-white/80">{t.common.footerText}</p>
          {socials.length > 0 && (
            <ul className="mt-4 flex flex-wrap gap-x-5 text-sm">
              {socials.map(([label, href]) => (
                <li key={label}>
                  <a href={href} target="_blank" rel="noopener noreferrer" className={link}>
                    {label}
                  </a>
                </li>
              ))}
            </ul>
          )}
          {/* Sur téléphone, le bandeau du haut n'est pas affiché : la langue
              reste changeable ici. */}
          <div className="mt-4 flex items-center gap-3 text-sm md:hidden">
            {t.nav.language}
            <span className="text-foreground">
              <LanguageSwitcher locale={locale} siteDefault={contact.defaultLocale} />
            </span>
          </div>
        </div>

        {columns.map((column) => (
          <nav key={column.title} aria-label={column.title}>
            <p className="font-semibold">{column.title}</p>
            <ul className="mt-3 space-y-1 text-sm">
              {column.links.map(([href, label]) => (
                <li key={href}>
                  <Link href={href} className={link}>
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}

        <div>
          <p className="font-semibold">{t.common.contactColumn}</p>
          <ul className="mt-3 space-y-1 text-sm text-white/80">
            {contact.contacts.map((entry, index) => (
              <li key={`${entry.label}-${index}`} className="flex flex-wrap items-baseline gap-x-2">
                <a href={telHref(entry.phone)} className={`${link} tabular-nums`}>
                  {PHONE_DISPLAY(entry.phone)}
                </a>
                <span className="text-[13px] text-white/70">
                  {entry.label}
                  {entry.location && entry.location !== entry.label ? `, ${entry.location}` : ""}
                </span>
              </li>
            ))}
            <li>
              <a href={`mailto:${contact.email}`} className={`${link} break-all`}>
                {contact.email}
              </a>
            </li>
            <li className="py-1">
              {contact.address.includes(contact.city)
                ? contact.address
                : `${contact.address}, ${contact.city}`}
            </li>
            <li className="py-1">{contact.hours}</li>
            {shown.map((office) => (
              <li key={office.id} className="py-1">
                {office.city}, {office.countryName}
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="border-t border-white/10">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-2 px-4 py-5 text-[13px] text-white/75 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <span>
            © {brand().name}. {t.common.rights}
          </span>
          <span className="flex flex-wrap gap-x-5">
            <Link href="/conditions" className={link}>
              {t.common.terms}
            </Link>
            <Link href="/confidentialite" className={link}>
              {t.common.privacy}
            </Link>
            <Link href="/login" className={link}>
              {t.common.admin}
            </Link>
          </span>
        </div>
      </div>
    </footer>
  );
}
