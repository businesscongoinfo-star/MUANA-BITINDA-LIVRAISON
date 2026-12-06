import type { Metadata, Viewport } from "next";
import "./globals.css";

const SITE = "Muana Bitinda Logistique";

export const metadata: Metadata = {
  metadataBase: new URL("https://muana-bitinda-livraison-web.vercel.app"),
  title: {
    default: `${SITE} — Suivi de colis`,
    template: `%s · ${SITE}`,
  },
  description:
    "Logistique et livraison de colis : stockage, préparation, livraison et distribution. Brazzaville & Pointe-Noire.",
  applicationName: SITE,
  manifest: "/manifest.webmanifest",
  openGraph: {
    type: "website",
    locale: "fr_FR",
    siteName: SITE,
    title: `${SITE} — Votre partenaire logistique`,
    description:
      "Stockage • Préparation • Livraison • Distribution — Brazzaville & Pointe-Noire.",
    images: [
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
    title: `${SITE} — Votre partenaire logistique`,
    images: ["/brand/logo-plaque.jpg"],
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
