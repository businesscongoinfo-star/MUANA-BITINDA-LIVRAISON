/**
 * Coordonnées publiques de l'entreprise.
 *
 * Le réseau opère depuis le Congo (indicatif +242) : les anciens numéros
 * `+243 …` affichés sur le site public ne correspondaient à aucune agence.
 * Changer d'indicatif ou de numéro se fait ici, à un seul endroit.
 */
export const CONTACT = {
  phone: "+242 06 000 00 01",
  phoneHref: "tel:+242060000001",
  /** Numéro de l'agence de Pointe-Noire, pour les envois côtiers. */
  phoneSouth: "+242 06 000 00 02",
  phoneSouthHref: "tel:+242060000002",
  email: "contact@muanabitinda.site",
  supportEmail: "contact@muanabitinda.site",
  address: "Avenue de la Paix, Centre-ville, Brazzaville",
  city: "Brazzaville",
  country: "Congo",
} as const;
