import type { MetadataRoute } from "next";

/**
 * Plan du site.
 *
 * Seules les pages publiques sont listées : l'administration, l'espace client
 * et les pages de suivi nominatives n'ont pas vocation à être indexées (elles
 * sont d'ailleurs exclues par `robots.ts`).
 *
 * La date de dernière modification est celle du déploiement : les contenus
 * administrables (destinations, questions fréquentes) évoluent avec le site,
 * une date figée serait mensongère.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const base = (
    process.env.NEXT_PUBLIC_SITE_URL ?? "https://muana-bitinda-livraison-web.vercel.app"
  ).replace(/\/$/, "");
  const lastModified = new Date();

  const pages: { path: string; priority: number; changeFrequency: "daily" | "weekly" | "monthly" }[] = [
    { path: "/", priority: 1, changeFrequency: "weekly" },
    { path: "/destinations", priority: 0.9, changeFrequency: "weekly" },
    { path: "/suivi", priority: 0.8, changeFrequency: "daily" },
    { path: "/aide", priority: 0.6, changeFrequency: "monthly" },
    { path: "/conditions", priority: 0.3, changeFrequency: "monthly" },
    { path: "/confidentialite", priority: 0.3, changeFrequency: "monthly" },
  ];

  return pages.map((page) => ({
    url: `${base}${page.path}`,
    lastModified,
    changeFrequency: page.changeFrequency,
    priority: page.priority,
  }));
}
