import type { Metadata, Viewport } from "next";
import { LOCALE_TAGS } from "@mb/shared";
import { LocaleProvider } from "@/lib/i18n/client";
import { ClickSignal } from "@/components/click-signal";
import { ServiceWorkerRegistrar } from "@/components/service-worker";
import { AnnouncementBanner } from "@/components/announcement-banner";
import { LaunchScreen } from "@/components/launch-screen";
import { getSiteSettings } from "@/lib/api";
import { currentDictionary } from "@/lib/i18n/server";
import { siteUrl } from "@/lib/site-url";
// Typographie de la charte (variable, 200–800) : importée avant les styles
// pour que `--font-sans` trouve sa famille dès la première feuille.
import "@fontsource-variable/plus-jakarta-sans";
import "./globals.css";
import { brand, logoUrl } from "@/lib/brand";

/**
 * Titre et description du site, dans la langue du visiteur.
 *
 * Un visiteur anglophone voit un onglet et un extrait de recherche en anglais :
 * laisser un titre français au-dessus d'une page anglaise était le dernier
 * décalage visible. Les images et les mots-clés restent communs.
 */
export async function generateMetadata(): Promise<Metadata> {
  const { t } = await currentDictionary();
  const { name, short } = brand();
  const logo = logoUrl();

  return {
    metadataBase: new URL(siteUrl()),
    title: {
      default: `${name} — ${t.layout.title}`,
      template: `%s · ${name}`,
    },
    description: t.layout.description,
    applicationName: name,
    alternates: { canonical: "/" },
    keywords: [
      "livraison au Congo",
      "livraison Brazzaville",
      "livraison Pointe-Noire",
      "importation Chine Congo",
      "importation Turquie Congo",
      "transport Dubaï Afrique",
      "fret maritime Afrique",
      "fret aérien Afrique",
      "transport de conteneurs",
      "logistique internationale",
      "expédition de colis en Afrique",
    ],
    manifest: "/manifest.webmanifest",
    icons: {
      icon: logo ?? [
        { url: "/brand/icon-192.png", sizes: "192x192", type: "image/png" },
        { url: "/brand/icon-512.png", sizes: "512x512", type: "image/png" },
      ],
      // iOS : icône de l'écran d'accueil (« Ajouter à la page d'accueil »).
      apple: logo ?? [{ url: "/brand/icon-512.png", sizes: "512x512", type: "image/png" }],
    },
    appleWebApp: {
      capable: true,
      title: short,
      statusBarStyle: "default",
    },
    openGraph: {
      type: "website",
      locale: t.layout.ogLocale,
      siteName: name,
      title: `${name} — ${t.layout.ogTitle}`,
      description: t.layout.ogDescription,
      images: [
        {
          url: "/photos/terminal-conteneurs.jpg",
          width: 2000,
          height: 1124,
          alt: "Terminal à conteneurs vu du ciel",
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: `${name} — ${t.layout.ogTitle}`,
      images: ["/photos/terminal-conteneurs.jpg"],
    },
  };
}

export const viewport: Viewport = {
  themeColor: "#016239",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Langue du visiteur, lue une fois pour toute l'arborescence : les composants
  // clients (formulaires d'administration, entre autres) la reçoivent par
  // contexte au lieu de la redemander chacun.
  const { locale } = await currentDictionary();
  const { features } = await getSiteSettings();
  return (
    // L'attribut `lang` est ici, statique : les pages ne peuvent pas le changer
    // elles-mêmes, donc la langue effective est posée par le sélecteur au
    // chargement (voir `LanguageSwitcher`). Le français reste la valeur par
    // défaut du document, comme du réglage d'usine.
    // `suppressHydrationWarning` : la classe `light` est posée par le script
    // ci-dessous avant l'hydratation, l'écart est voulu.
    <html lang={LOCALE_TAGS.fr} className="h-full antialiased" suppressHydrationWarning>
      <body className="min-h-full flex flex-col bg-background text-foreground">
        {/* Thème : applique le choix enregistré (ou le système) avant le
            premier rendu — sinon la page claire passerait par un éclair
            sombre. */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "(function(){try{var m=localStorage.getItem('nataphil-theme');var l=m?m==='light':matchMedia('(prefers-color-scheme: light)').matches;document.documentElement.classList.toggle('light',l);}catch(e){}})();",
          }}
        />
        <LocaleProvider locale={locale} brand={brand()} features={features}>
          {/* Ouverture « comme un programme » — voir `components/launch-screen.tsx`. */}
          <LaunchScreen />
          {/* Retour visuel à chaque clic — voir `components/click-signal.tsx`. */}
          <ClickSignal />
          {/* Mode hors connexion : pages déjà visitées + boutique en cache. */}
          <ServiceWorkerRegistrar />
          {/* Dernière annonce publiée, pour les utilisateurs connectés. */}
          <AnnouncementBanner />
          {children}
        </LocaleProvider>
      </body>
    </html>
  );
}
