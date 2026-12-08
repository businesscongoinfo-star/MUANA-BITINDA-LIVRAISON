import type { Metadata, Viewport } from "next";
import { siteUrl } from "@/lib/site-url";
import "./globals.css";

const SITE = "NATAPHIL GLOBAL LOGISTICS";
/** Sigle : sert aux titres courts (manifeste, applications mobiles). */
const SIGLE = "NTP";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: {
    default: `${SITE} — Livraison au Congo, import-export et fret international`,
    template: `%s · ${SITE}`,
  },
  description:
    "Livraison à Brazzaville et Pointe-Noire, importation depuis la Chine, la Turquie et Dubaï, exportation, fret aérien et maritime, conteneurs et groupage : devis en ligne et suivi de colis.",
  applicationName: SITE,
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
  openGraph: {
    type: "website",
    locale: "fr_FR",
    siteName: SITE,
    title: `${SITE} (${SIGLE}) — Livraison au Congo et fret international`,
    description:
      "Import-export, fret aérien et maritime, groupage de conteneurs et livraison locale à Brazzaville et Pointe-Noire, avec suivi en ligne.",
    images: [
      {
        url: "/photos/hero-fret.jpg",
        width: 1408,
        height: 768,
        alt: "Chargement de palettes de fret dans un avion-cargo",
      },
      {
        url: "/brand/logo-plaque.jpg",
        width: 1024,
        height: 1024,
        alt: `${SITE} — logo officiel`,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: `${SITE} (${SIGLE}) — Livraison au Congo et fret international`,
    images: ["/photos/hero-fret.jpg"],
  },
};

export const viewport: Viewport = {
  themeColor: "#016239",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="fr" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-background text-foreground">
        {children}
      </body>
    </html>
  );
}
