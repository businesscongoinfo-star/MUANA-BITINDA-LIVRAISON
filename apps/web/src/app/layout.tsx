import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Muana Bitinda Livraison — Suivi de colis",
  description:
    "Plateforme de logistique et de livraison : suivi de colis, expéditions et agences en République Démocratique du Congo.",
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
