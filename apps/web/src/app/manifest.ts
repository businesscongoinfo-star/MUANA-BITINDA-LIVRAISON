import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Muana Bitinda Logistique",
    short_name: "Muana Bitinda",
    description:
      "Logistique et livraison de colis : stockage, préparation, livraison et distribution — Brazzaville & Pointe-Noire.",
    lang: "fr",
    start_url: "/",
    display: "standalone",
    background_color: "#f7f8fa",
    theme_color: "#024809",
    icons: [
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
        src: "/brand/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
