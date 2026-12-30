import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Le paquet partagé `@mb/shared` vit à la racine du monorepo (sources TS).
  transpilePackages: ["@mb/shared"],
  outputFileTracingRoot: path.join(process.cwd(), "../../"),
  /* config options here */
  // Les écrans d'administration ne doivent jamais être indexés ni mis en
  // cache par un intermédiaire (proxy d'entreprise, CDN) : ils contiennent
  // noms de clients, téléphones et adresses.
  async headers() {
    return [
      {
        source: "/admin/:path*",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Cache-Control", value: "private, no-store, max-age=0" },
        ],
      },
      {
        source: "/brand/carte-reseau.svg",
        headers: [{ key: "Cache-Control", value: "public, max-age=604800" }],
      },
    ];
  },
  /**
   * Prévisualisation Arena : le site est servi sous un hôte proxifié
   * (`<port>-<sandbox>.e2b.app`) et parfois ouvert en `127.0.0.1`. Next bloque
   * par défaut ses ressources de développement depuis ces origines, ce qui
   * coupait l'hydratation en local — la page paraissait figée. Ces entrées ne
   * concernent que `next dev`.
   */
  allowedDevOrigins: [
    "127.0.0.1",
    "*.e2b.app",
  ],
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
