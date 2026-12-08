import type { MetadataRoute } from "next";

/**
 * Règles d'exploration.
 *
 * Trois familles de pages sont fermées aux robots : l'administration, l'espace
 * client et les pages de suivi/reçu. Ces dernières contiennent des données
 * nominatives (un numéro de suivi, un téléphone) : les faire indexer
 * reviendrait à publier des informations sur des clients.
 */
export default function robots(): MetadataRoute.Robots {
  const base = (
    process.env.NEXT_PUBLIC_SITE_URL ?? "https://muana-bitinda-livraison-web.vercel.app"
  ).replace(/\/$/, "");

  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: [
          "/admin",
          "/admin/",
          "/client",
          "/client/",
          "/compte",
          "/suivi",
          "/api/",
          "/api-proxy/",
        ],
      },
    ],
    sitemap: `${base}/sitemap.xml`,
    host: base,
  };
}
