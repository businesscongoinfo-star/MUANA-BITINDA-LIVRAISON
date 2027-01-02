import path from "node:path";
import type { NextConfig } from "next";

/**
 * Ce que le navigateur a le droit de charger et d'appeler.
 *
 *  - scripts : les nôtres seulement. `unsafe-inline` reste nécessaire, Next
 *    écrit ses données dans des balises `<script>` de pages pré-rendues ;
 *  - appels : le site (qui relaie l'API) et Google, pour la connexion Firebase
 *    et l'envoi direct de photos ;
 *  - images : toute adresse `https`, une boutique peut coller celle d'une photo ;
 *  - aucun autre site ne peut afficher le nôtre dans un cadre.
 */
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  `connect-src 'self' https://*.googleapis.com${process.env.NODE_ENV === "development" ? " ws:" : ""}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join("; ");

const nextConfig: NextConfig = {
  poweredByHeader: false,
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
        source: "/:path*",
        headers: [
          { key: "Strict-Transport-Security", value: "max-age=31536000" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(self)" },
        ],
      },
      {
        // Sauf les PDF (relais de l'API, reçus, factures, talons, rapports) :
        // `object-src` empêcherait certains navigateurs de les afficher.
        source: "/((?!api-proxy|fournisseur/facture/|.*/pdf$).*)",
        headers: [{ key: "Content-Security-Policy", value: CONTENT_SECURITY_POLICY }],
      },
      {
        source: "/admin/:path*",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Cache-Control", value: "private, no-store, max-age=0" },
        ],
      },
      {
        source: "/photos/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=2592000" }],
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
