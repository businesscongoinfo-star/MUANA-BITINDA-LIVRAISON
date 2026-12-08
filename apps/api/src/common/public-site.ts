/**
 * Adresse publique du site, utilisée dans les liens envoyés aux clients.
 *
 * E-mails de suivi, accusés de réception et messages WhatsApp contiennent tous
 * un lien vers `/suivi?numero=…`. Ce lien doit rester valable des mois après
 * l'envoi : il pointe donc vers **l'alias de production** du projet
 * (`muanabitindalogistique.vercel.app`), jamais vers l'URL d'un déploiement
 * particulier (`…-k3j9x2.vercel.app`), qui disparaît à la publication
 * suivante et casserait les e-mails déjà partis.
 *
 * Avant ce fichier, quatre modules répétaient leur propre valeur par défaut,
 * avec deux adresses différentes selon le fichier : un message pouvait donc
 * renvoyer vers un domaine qui n'était pas celui du site. Une seule constante
 * désormais.
 *
 * `PUBLIC_SITE_URL` reste prioritaire pour basculer sur un domaine propre,
 * sans toucher au code.
 */

/** Alias de production du site (stable d'un déploiement à l'autre). */
export const DEFAULT_PUBLIC_SITE_URL = 'https://muanabitindalogistique.vercel.app';

/** Origine publique, sans barre oblique finale. */
export function publicSiteUrl(): string {
  const configured = process.env.PUBLIC_SITE_URL?.trim();
  const value =
    configured && configured.length > 0 ? configured : DEFAULT_PUBLIC_SITE_URL;
  return value.replace(/\/+$/, '');
}

/** Lien de suivi public d'un colis, absolu et durable. */
export function publicTrackingUrl(trackingNumber: string): string {
  return `${publicSiteUrl()}/suivi?numero=${encodeURIComponent(trackingNumber)}`;
}
