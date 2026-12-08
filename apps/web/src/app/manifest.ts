import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "NATAPHIL GLOBAL LOGISTICS (NTP)",
    short_name: "NATAPHIL",
    description:
      "Expédition internationale et suivi de colis : Chine, Turquie, Nigeria, Cameroun, RDC — livraison à Brazzaville et Pointe-Noire.",
    lang: "fr",
    start_url: "/",
    display: "standalone",
    background_color: "#f2f0e8",
    theme_color: "#016239",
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
        // Zone de sécurité Android : le cercle est réduit à 72 % du carré.
        src: "/brand/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
