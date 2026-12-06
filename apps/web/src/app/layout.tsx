import type { Metadata, Viewport } from "next";
import "./globals.css";

const SITE = "Muana Bitinda Logistique";

export const metadata: Metadata = {
  metadataBase: new URL("https://muana-bitinda-livraison-web.vercel.app"),
  title: {
    default: `${SITE} — Expédition mondiale et suivi de colis`,
    template: `%s · ${SITE}`,
  },
  description:
    "Fret aérien et routier depuis la Chine, la Turquie, les Émirats, le Nigeria et le Cameroun vers le Congo : dédouanement, livraison à Brazzaville et Pointe-Noire, suivi en ligne.",
  applicationName: SITE,
  manifest: "/manifest.webmanifest",
  openGraph: {
    type: "website",
    locale: "fr_FR",
    siteName: SITE,
    title: `${SITE} — Expédition mondiale`,
    description:
      "Chine, Turquie, Émirats, Nigeria, Cameroun, RDC… : fret, dédouanement et livraison au Congo, avec suivi en ligne.",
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
    title: `${SITE} — Expédition mondiale`,
    images: ["/photos/hero-fret.jpg"],
  },
};

export const viewport: Viewport = {
  themeColor: "#024809",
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
