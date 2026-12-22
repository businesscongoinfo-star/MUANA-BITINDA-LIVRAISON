import Link from "next/link";
import { AccountMenu } from "./account-menu";
import { MobileNav } from "./mobile-nav";
import { Logo, LogoLockup } from "./logo";
import { IconArrowRight, IconPhone, IconSearch } from "./icons";
import {
  getSiteSettings,
  getStats,
  type PublicOffice,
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
  | "devenir"
  | "tarifs"
  | "aide";

/**
 * Navigation principale (aussi utilisée par le menu mobile).
 *
 * Les entrées pointent vers des pages qui existent déjà, sauf les sections de
 * l'accueil : elles utilisent une ancre (`/#services`) plutôt qu'une page
 * vide. Aucun lien ne mène à une promesse sans contenu.
 */
function navItems(t: Dictionary): { href: string; label: string; key: Section; hint: string }[] {
  return [
    { href: "/", label: t.nav.home, key: "suivi", hint: t.hero.eyebrow },
    { href: "/#services", label: t.nav.services, key: "services", hint: "7" },
    {
      href: "/#import-export",
      label: t.nav.importExport,
      key: "import-export",
      hint: t.importExport.toCongo,
    },
    {
      href: "/#livraison",
      label: t.nav.delivery,
      key: "livraison",
      hint: t.delivery.eyebrow,
    },
    {
      href: "/destinations",
      label: t.nav.destinations,
      key: "destinations",
      hint: t.destinations.openCorridors,
    },
    { href: "/boutique", label: t.nav.shop, key: "boutique", hint: t.shop.intro },
    { href: "/devenir-fournisseur", label: t.shop.becomeVendor, key: "devenir", hint: "3" },
    { href: "/tarifs", label: t.nav.rates, key: "tarifs", hint: t.nav.ratesHint },
    { href: "/#apropos", label: t.nav.about, key: "apropos", hint: t.commitments.eyebrow },
    { href: "/aide", label: t.nav.help, key: "aide", hint: t.help.title },
    { href: "/#contact", label: t.nav.contact, key: "contact", hint: t.contact.title },
  ];
}

/**
 * Entrées de la barre horizontale.
 *
 * « Accueil » en est retiré : le bloc-marque à gauche ramène déjà à la page
 * d'accueil, et sa largeur (libellé + marges) suffisait à faire déborder la
 * barre entre 1024 et 1280 px une fois les actions ajoutées.
 */
const desktopNav = (t: Dictionary) =>
  navItems(t).filter((item) => item.key !== "suivi");

/**
 * Paliers de la barre de navigation.
 *
 * Ils sont exprimés en **clés de section**, jamais en références d'objets :
 * `navItems()` reconstruit ses entrées à chaque appel, donc comparer les
 * objets ne matchait jamais et tous les libellés finissaient au même palier
 * (c'est ce qui laissait la barre déborder de 1280 à 1600 px).
 *
 * Depuis que « Boutique » et « Tarifs » sont dans la barre — les deux pages
 * que le client cherche en premier — les mesures (client 393 px au-delà de
 * 1280 px) donnent :
 * - **1024–1279 px** : Destinations, Boutique, Tarifs (226 px) ;
 * - **≥ 1280 px** : on ajoute Services et Livraison (375 px), soit cinq
 *   entrées qui tiennent exactement ;
 * - « À propos » et « Aide » restent dans le menu et le pied de page, comme
 *   « Import-export » (doublon des services) et « Contact ».
 */
const NAV_UNTIL_LG = new Set(["destinations", "boutique", "tarifs"]);

const NAV_UNTIL_XL = new Set(["services", "livraison"]);

const NAV_NEVER = new Set(["import-export", "contact", "apropos", "aide"]);

const navVisibility = (key: string): string => {
  if (NAV_NEVER.has(key)) return "hidden";
  if (NAV_UNTIL_LG.has(key)) return "";
  if (NAV_UNTIL_XL.has(key)) return "hidden xl:block";
  return "hidden xl:block";
};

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
  const primary = desktopNav(t);

  return (
    <header className="sticky top-0 z-30 border-b border-line/80 bg-surface/95 backdrop-blur-md">
      {/* Bandeau express : jaune + rouge en diagonale sur vert. Le motif
          des véhicules de nuit, posé en permanence en haut de page. */}
      <div aria-hidden className="speed-stripes h-1.5 w-full" />
      {/* Sous 400 px (iPhone SE, petits Android) la barre est pleine : marges
          et écarts se resserrent pour que le bouton de menu ne soit jamais
          rogné par le bord droit. */}
      <div className="mx-auto flex h-14 w-full max-w-7xl items-center gap-2 px-3 sm:h-16 sm:gap-4 sm:px-6 xl:h-[72px] xl:gap-5">
        <Link
          href="/"
          className="flex shrink-0 items-center"
          aria-label={`${t.nav.home} — NATAPHIL GLOBAL LOGISTICS`}
        >
          <LogoLockup size="xs" priority />
        </Link>

        {/*
         * Navigation principale : une seule ligne, jamais de coupure au milieu
         * d'un libellé. Quatre entrées de 1024 à 1279 px, les sept à partir de
         * 1280 px. En dessous de 1024 px, c'est le menu déroulant qui prend le
         * relais (voir `MobileNav`).
         */}
        {/* Dans l'espace de travail, les entrées vitrine (Services,
            Destinations, À propos…) ne sont pas rendues : la navigation utile
            est la barre latérale, et « Site public » ramène à la vitrine. */}
        <nav
          className={`${active === "admin" ? "hidden" : "hidden lg:flex"} min-w-0 shrink items-center justify-center gap-0.5 overflow-hidden`}
          aria-label={t.nav.services}
        >
          {/* Une seule liste d'entrées : celles qui ne tiennent pas entre 1024
              et 1279 px sont masquées à ce palier, sans être retirées du
              document — pas de lien en double pour les moteurs de recherche. */}
          {primary.map((item) => (
            <Link
              key={item.label}
              href={item.href}
              title={item.hint}
              className={`whitespace-nowrap rounded-lg px-2 py-2 text-[13px] font-medium transition-colors ${navVisibility(
                item.key,
              )} ${
                active === item.key
                  ? "bg-brand/10 text-brand-dark"
                  : "text-muted hover:bg-brand-soft hover:text-brand-dark"
              }`}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        {/*
         * Actions : un seul groupe aligné à droite, à largeurs stables.
         *
         * Paliers calculés sur la largeur réellement disponible (conteneur
         * 1280 px moins les marges, moins le bloc-marque et la navigation) :
         * - ≥ 640 px : « Devis » et le téléphone sous forme d'icône + « Appeler » ;
         * - ≥ 1280 px : le numéro complet sur deux lignes courtes, et
         *   « Suivre un colis » (l'action la plus fréquente).
         * Tous les libellés sont en `whitespace-nowrap` : un mot ne se coupe
         * plus en deux, c'est la taille du bloc qui change.
         */}
        {/* `gap-1.5` sous 400 px : langue + compte + menu tenaient à peine. */}
        <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
          <a
            href={telHref(contact.phone)}
            title={PHONE_DISPLAY(contact.phone)}
            className="hidden items-center gap-2 rounded-lg border border-line px-2.5 py-1.5 text-left text-[11px] font-medium leading-tight text-muted transition-colors hover:border-brand hover:text-brand-dark xl:flex"
          >
            <IconPhone className="size-4 shrink-0" />
            {/* Le numéro tient sur une seule ligne à partir de 1280 px ; en
                dessous, c'est le mot « Appeler » qui s'affiche — un numéro
                replié sur deux lignes se lisait mal. */}
            <span className="hidden whitespace-nowrap xl:inline">
              {PHONE_DISPLAY(contact.phone)}
            </span>
            <span className="whitespace-nowrap xl:hidden">{t.nav.call}</span>
          </a>

          {/* Le suivi et le devis sont des actions **du site public**. Dans
              l'espace de travail, place au retour : c'est ce qui faisait
              ressembler l'administration à une page vitrine (onglets
              Services, Destinations, À propos…) alors qu'un agent travaille
              sur des colis. */}
          {active !== "admin" ? (
            <>
              {/* Le suivi est l'action la plus demandée : il reste visible dès
                  640 px, avec le libellé complet, et sous 640 px c'est le mot
                  court qui s'affiche (icône + « Suivre ») plutôt que rien. */}
              {/* Sous 400 px, l'icône seule (le libellé reste en `title` et en
                  `aria-label`) : la barre ne peut pas porter logo + suivi +
                  compte + menu sur 320 px. Le lien textuel reste dans le menu. */}
              <Link
                href="/suivi"
                title={t.nav.track}
                aria-label={t.nav.track}
                className="hidden items-center gap-1.5 whitespace-nowrap rounded-lg border border-brand/25 bg-brand-soft px-2.5 py-2 text-[12px] font-semibold text-brand-dark transition-colors hover:border-brand min-[360px]:flex sm:px-3 sm:text-[13px]"
              >
                <IconSearch className="size-4" />
                <span className="hidden lg:inline">{t.nav.track}</span>
              </Link>

              <Link
                href="/#devis"
                className="hidden items-center gap-1.5 whitespace-nowrap rounded-lg bg-brand px-3.5 py-2 text-[13px] font-semibold transition-colors hover:bg-brand-dark sm:flex"
              >
                {t.nav.quote}
                <IconArrowRight className="size-4" />
              </Link>
            </>
          ) : (
            <Link
              href="/"
              className="hidden items-center gap-1.5 whitespace-nowrap rounded-lg border border-line px-3 py-2 text-[13px] font-medium text-muted transition-colors hover:border-brand hover:text-brand-dark sm:flex"
            >
              {t.nav.publicSite}
            </Link>
          )}

          {/* Le sélecteur de langue n'a pas sa place dans l'espace de travail :
              l'administration est en français, et la préférence enregistrée
              s'applique dès le retour sur la vitrine.

              Sur téléphone il quitte la barre (elle débordait à 320 px) pour
              le tiroir du menu et le pied de page, qui restent accessibles. */}
          {active !== "admin" && (
            <span className="hidden md:block">
              <LanguageSwitcher
                locale={locale}
                siteDefault={contact.defaultLocale}
              />
            </span>
          )}
          {/* Luminosité : automatique (système), sombre, claire —
              même placement que la langue, dans la barre et le tiroir. */}
          <span className="hidden md:block">
            <ThemeToggle
              labels={{
                auto: t.nav.themeAuto,
                dark: t.nav.themeDark,
                light: t.nav.themeLight,
              }}
            />
          </span>
          <AccountMenu locale={locale} />
          <MobileNav
            items={navItems(t)}
            active={active}
            phone={contact.phone}
            labels={{
              open: t.nav.menuOpen,
              close: t.nav.menuClose,
              call: t.nav.callAgency,
              language: t.nav.language,
              theme: t.nav.theme,
            }}
            language={
              active !== "admin" ? (
                <LanguageSwitcher
                  locale={locale}
                  siteDefault={contact.defaultLocale}
                />
              ) : undefined
            }
            theme={
              <ThemeToggle
                labels={{
                  auto: t.nav.themeAuto,
                  dark: t.nav.themeDark,
                  light: t.nav.themeLight,
                }}
              />
            }
          />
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
export function DemoBanner({
  scope,
  text,
}: {
  scope?: string;
  text: (key: ScreenKey) => string;
}) {
  return (
    <div className="border-b border-amber-500/30 bg-amber-500/15">
      <div className="mx-auto w-full max-w-7xl px-4 py-2 text-[11px] leading-relaxed text-amber-200 sm:px-6 sm:text-xs">
        <span className="mr-1.5 inline-flex items-center rounded-full bg-amber-200/70 px-2 py-0.5 font-semibold uppercase tracking-wide">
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
      className="fixed bottom-5 right-4 z-40 flex items-center gap-2 rounded-full bg-[#128c4b] px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-black/20 transition-transform hover:scale-[1.03] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:right-6"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" className="size-5 fill-current">
        <path d="M17.5 14.4c-.3-.2-1.8-.9-2.1-1-.3-.1-.5-.2-.7.1-.2.3-.8 1-.9 1.2-.2.2-.3.3-.6.1-.3-.2-1.2-.5-2.3-1.4-.9-.8-1.4-1.7-1.6-2-.2-.3 0-.5.1-.6l.5-.6c.2-.2.2-.3.3-.5.1-.2 0-.4 0-.6 0-.2-.7-1.7-.9-2.3-.2-.6-.5-.5-.7-.5h-.6c-.2 0-.6.1-.9.4-.3.3-1.1 1.1-1.1 2.6s1.1 3 1.3 3.2c.2.2 1.9 3 4.7 4.1 2.3.9 2.8.7 3.3.7.5 0 1.6-.6 1.8-1.3.2-.6.2-1.2.2-1.3-.1-.2-.3-.2-.6-.4zM12 2a10 10 0 0 0-8.5 15.3L2 22l4.8-1.4A10 10 0 1 0 12 2zm0 18.2c-1.5 0-3-.4-4.3-1.2l-.3-.2-3.1.9.9-3-.2-.3A8.2 8.2 0 1 1 12 20.2z" />
      </svg>
      <span className="hidden sm:inline">WhatsApp</span>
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
    return (
      <footer className="mt-auto border-t border-line bg-surface">
        <div aria-hidden className="speed-stripes h-1.5 w-full" />
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-1.5 px-4 py-4 text-[11px] text-muted sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>
            © {new Date().getFullYear()} NATAPHIL GLOBAL LOGISTICS —{" "}
            {t.common.internalWorkspace}
          </p>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <a href={telHref(contact.phone)} className="hover:text-brand-dark">
              {PHONE_DISPLAY(contact.phone)}
            </a>
            <span aria-hidden>·</span>
            <a href={`mailto:${contact.supportEmail ?? contact.email}`} className="hover:text-brand-dark">
              {contact.supportEmail ?? contact.email}
            </a>
            <span aria-hidden>·</span>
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

  return (
    <footer className="mt-auto border-t border-line bg-surface">
      <div aria-hidden className="speed-stripes h-1.5 w-full" />
      <div className="mx-auto grid w-full max-w-7xl gap-10 px-4 py-12 sm:px-6 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div>
          <div className="flex items-center gap-2.5">
            <Logo size="sm" />
            <span className="flex flex-col leading-tight">
              <span className="text-sm font-semibold">NATAPHIL</span>
              <span className="text-[10px] uppercase tracking-[0.14em] text-muted">
                Global Logistics
              </span>
            </span>
          </div>
          <p className="mt-3 max-w-xs text-xs leading-relaxed text-muted">
            {t.common.footerText}
          </p>
          {/* La langue doit rester changeable partout : sur téléphone, la
              barre du haut ne propose plus le sélecteur, le pied de page si. */}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">
              {t.nav.language}
            </span>
            <LanguageSwitcher
              locale={locale}
              siteDefault={contact.defaultLocale}
            />
          </div>
          <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-xs text-muted">
            {contact.facebook && (
              <li>
                <a
                  href={contact.facebook}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-brand-dark"
                >
                  Facebook
                </a>
              </li>
            )}
            {contact.instagram && (
              <li>
                <a
                  href={contact.instagram}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-brand-dark"
                >
                  Instagram
                </a>
              </li>
            )}
            {contact.linkedin && (
              <li>
                <a
                  href={contact.linkedin}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-brand-dark"
                >
                  LinkedIn
                </a>
              </li>
            )}
            {contact.whatsapp && (
              <li>
                <a
                  href={whatsappHref(contact.whatsapp)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-brand-dark"
                >
                  WhatsApp
                </a>
              </li>
            )}
          </ul>
        </div>

        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
            {t.common.services}
          </p>
          <ul className="mt-3 space-y-2 text-sm">
            <li>
              <Link href="/#services" className="text-muted hover:text-brand-dark">
                {t.common.localDelivery}
              </Link>
            </li>
            <li>
              <Link href="/#import-export" className="text-muted hover:text-brand-dark">
                {t.common.import}
              </Link>
            </li>
            <li>
              <Link href="/#import-export" className="text-muted hover:text-brand-dark">
                {t.common.export}
              </Link>
            </li>
            <li>
              <Link href="/#services" className="text-muted hover:text-brand-dark">
                {t.common.freight}
              </Link>
            </li>
            <li>
              <Link href="/#services" className="text-muted hover:text-brand-dark">
                {t.common.storage}
              </Link>
            </li>
            <li>
              <Link href="/destinations" className="text-muted hover:text-brand-dark">
                {t.common.ourDestinations}
              </Link>
            </li>
          </ul>
        </div>

        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
            {t.common.information}
          </p>
          <ul className="mt-3 space-y-2 text-sm">
            <li>
              <Link href="/#apropos" className="text-muted hover:text-brand-dark">
                {t.common.about}
              </Link>
            </li>
            <li>
              <Link href="/#contact" className="text-muted hover:text-brand-dark">
                {t.common.agencies}
              </Link>
            </li>
            <li>
              <Link href="/#contact" className="text-muted hover:text-brand-dark">
                {t.nav.contact}
              </Link>
            </li>
            <li>
              <Link href="/aide" className="text-muted hover:text-brand-dark">
                FAQ
              </Link>
            </li>
            <li>
              <Link href="/#entreprises" className="text-muted hover:text-brand-dark">
                {t.common.partner}
              </Link>
            </li>
            <li>
              <Link href="/suivi" className="text-muted hover:text-brand-dark">
                {t.common.trackLink}
              </Link>
            </li>
            <li>
              <Link href="/boutique" className="text-muted hover:text-brand-dark">
                {t.nav.shop}
              </Link>
            </li>
            <li>
              <Link href="/tarifs" className="text-muted hover:text-brand-dark">
                {t.nav.rates}
              </Link>
            </li>
          </ul>
        </div>

        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
            {t.common.legal}
          </p>
          <ul className="mt-3 space-y-2 text-sm">
            <li>
              <Link href="/conditions" className="text-muted hover:text-brand-dark">
                {t.common.terms}
              </Link>
            </li>
            <li>
              <Link href="/confidentialite" className="text-muted hover:text-brand-dark">
                {t.common.privacy}
              </Link>
            </li>
            <li>
              <Link href="/conditions#livraison" className="text-muted hover:text-brand-dark">
                {t.common.deliveryPolicy}
              </Link>
            </li>
            <li>
              <Link href="/conditions#remboursement" className="text-muted hover:text-brand-dark">
                {t.common.refundPolicy}
              </Link>
            </li>
          </ul>

          <p className="mt-5 text-[11px] font-semibold uppercase tracking-wider text-muted">
            {t.common.contactColumn}
          </p>
          <ul className="mt-3 space-y-1.5 text-sm text-muted">
            {contact.contacts.map((entry, index) => (
              <li key={`${entry.label}-${index}`} className="flex flex-wrap items-baseline gap-x-1.5">
                <a
                  href={telHref(entry.phone)}
                  className="hover:text-brand-dark"
                >
                  {PHONE_DISPLAY(entry.phone)}
                </a>
                <span className="text-[11px] text-muted">
                  · {entry.label}
                  {entry.location && entry.location !== entry.label
                    ? `, ${entry.location}`
                    : ""}
                </span>
              </li>
            ))}
            <li>
              <a href={`mailto:${contact.email}`} className="break-all hover:text-brand-dark">
                {contact.email}
              </a>
            </li>
            <li>
              {contact.city} · {contact.address}
            </li>
            <li>{contact.hours}</li>
            {shown.map((office) => (
              <li key={office.id}>
                {office.city}, {office.countryName}
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="border-t border-line">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-1 px-4 py-4 text-[11px] text-muted sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <span>© NATAPHIL GLOBAL LOGISTICS — {t.common.rights}</span>
          <span className="flex flex-wrap gap-x-3 gap-y-1">
            <Link href="/aide" className="hover:text-brand-dark">
              {t.common.help}
            </Link>
            <Link href="/conditions" className="hover:text-brand-dark">
              {t.common.terms}
            </Link>
            <Link href="/confidentialite" className="hover:text-brand-dark">
              {t.common.privacy}
            </Link>
            <Link href="/login" className="hover:text-brand-dark">
              {t.common.admin}
            </Link>
          </span>
        </div>
      </div>
    </footer>
  );
}
