/**
 * Origine publique du site.
 *
 * **Un seul endroit** décide de l'adresse affichée au visiteur : métadonnées
 * SEO, canonique, plan du site, robots et données structurées. Avant ce
 * fichier, la valeur par défaut était répétée dans quatre fichiers, avec le
 * risque de laisser fuiter une adresse de déploiement éphémère
 * (`…-k3j9x2.vercel.app`), qui change à chaque publication et meurt avec elle.
 *
 * Règle tenue ici : par défaut, on pointe vers **l'alias de production**
 * (`muana-bitinda-livraison-2.onrender.com`), qui appartient au projet et reste
 * stable d'un déploiement à l'autre. Une URL de déploiement n'est donc jamais
 * produite par le code. Pour basculer sur un domaine propre, il suffit de
 * définir `NEXT_PUBLIC_SITE_URL` (sans redéploiement du code, seulement des
 * variables du projet).
 */

/** Adresse par défaut : alias de production du projet, pas une URL de déploiement. */
export const DEFAULT_SITE_URL = "https://muana-bitinda-livraison-2.onrender.com";

/**
 * Vrai si l'adresse est une URL de déploiement éphémère Vercel.
 *
 * Formes visées : `mon-projet-abc123-pharma-flow1.vercel.app` (URL générée à
 * chaque build) et `mon-projet-git-branche-….vercel.app` (aperçu de branche).
 * Les alias de projet, eux, ne contiennent pas ce suffixe.
 */
export function isEphemeralDeploymentUrl(value: string): boolean {
  try {
    const host = new URL(value).hostname;
    if (!host.endsWith(".vercel.app")) return false;
    // URL de déploiement : `<projet>-<suffixe aléatoire>-<équipe>.vercel.app`
    // ou `<projet>-git-<branche>-<équipe>.vercel.app`.
    return /-[a-z0-9]{6,}-[a-z0-9-]+\.vercel\.app$/.test(host);
  } catch {
    return false;
  }
}

/** Origine publique, sans barre oblique finale. */
export function siteUrl(): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  const value = configured && configured.length > 0 ? configured : DEFAULT_SITE_URL;
  return value.replace(/\/+$/, "");
}

/** Construit une URL absolue à partir d'un chemin (`/destinations`). */
export function absoluteUrl(path = "/"): string {
  const clean = path.startsWith("/") ? path : `/${path}`;
  return `${siteUrl()}${clean === "/" ? "" : clean}`;
}
