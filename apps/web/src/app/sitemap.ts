import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { getShopMarketplace, getShopProducts } from "@/lib/api";
import { siteUrl } from "@/lib/site-url";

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
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Lu à la demande : un article publié entre au plan sans redéploiement.
  await connection();
  const base = siteUrl();
  const lastModified = new Date();

  const pages: { path: string; priority: number; changeFrequency: "daily" | "weekly" | "monthly" }[] = [
    { path: "/", priority: 1, changeFrequency: "weekly" },
    { path: "/destinations", priority: 0.9, changeFrequency: "weekly" },
    { path: "/boutique", priority: 0.9, changeFrequency: "daily" },
    { path: "/course-moto", priority: 0.9, changeFrequency: "weekly" },
    { path: "/suivi", priority: 0.8, changeFrequency: "daily" },
    { path: "/tarifs", priority: 0.7, changeFrequency: "monthly" },
    { path: "/devenir-fournisseur", priority: 0.6, changeFrequency: "monthly" },
    { path: "/aide", priority: 0.6, changeFrequency: "monthly" },
    { path: "/conditions", priority: 0.3, changeFrequency: "monthly" },
    { path: "/confidentialite", priority: 0.3, changeFrequency: "monthly" },
  ];

  // API muette : le plan garde ses pages fixes plutôt que d'échouer.
  const [catalogue, marketplace] = await Promise.all([
    getShopProducts().catch(() => null),
    getShopMarketplace().catch(() => null),
  ]);
  for (const vendor of marketplace?.vendors ?? []) {
    pages.push({ path: `/boutique/b/${vendor.slug}`, priority: 0.7, changeFrequency: "weekly" });
  }
  for (const product of catalogue?.products ?? []) {
    pages.push({
      path: `/boutique/article/${encodeURIComponent(product.id)}`,
      priority: 0.7,
      changeFrequency: "weekly",
    });
  }

  return pages.map((page) => ({
    url: `${base}${page.path}`,
    lastModified,
    changeFrequency: page.changeFrequency,
    priority: page.priority,
  }));
}
