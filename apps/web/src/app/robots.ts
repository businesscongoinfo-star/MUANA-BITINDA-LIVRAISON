import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site-url";

/**
 * Règles d'exploration.
 *
 * Trois familles de pages sont fermées aux robots : l'administration, l'espace
 * client et les pages de suivi/reçu. Ces dernières contiennent des données
 * nominatives (un numéro de suivi, un téléphone) : les faire indexer
 * reviendrait à publier des informations sur des clients.
 */
export default function robots(): MetadataRoute.Robots {
  const base = siteUrl();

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
          "/course-moto/suivi",
          "/espace-livraison",
          "/motard",
          "/partenaire",
          "/api/",
          "/api-proxy/",
        ],
      },
    ],
    sitemap: `${base}/sitemap.xml`,
    host: base,
  };
}
