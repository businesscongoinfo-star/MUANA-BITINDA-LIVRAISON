import type { MetadataRoute } from "next";
import { getSiteSettings } from "@/lib/api";
import { logoUrl, makeBrand } from "@/lib/brand";

/** Application installable : elle porte le nom et le logo des Réglages. */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const identity = makeBrand(await getSiteSettings());
  const logo = logoUrl(identity);
  return {
    name: identity.name,
    short_name: identity.short,
    description:
      "Livraison à moto en ville, expédition internationale et suivi de colis, dans plusieurs pays.",
    lang: "fr",
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f2f0e8",
    theme_color: "#016239",
    icons: logo
      ? [{ src: logo, sizes: "512x512", type: "image/png", purpose: "any" }]
      : [
      {
        src: "/brand/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/brand/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        // Zone de sécurité Android : le cercle est réduit à 72 % du carré.
        src: "/brand/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
