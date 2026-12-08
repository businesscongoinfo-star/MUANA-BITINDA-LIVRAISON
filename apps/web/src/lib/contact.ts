/**
 * Coordonnées : normalisation des liens téléphone et WhatsApp.
 *
 * Les numéros viennent des Réglages, saisis librement (« +242 06 417 79 09 »).
 * Ces deux fonctions évitent de répéter la même expression régulière dans les
 * composants, et garantissent un lien `tel:` et `wa.me` valides.
 */

/** `tel:` sans espaces ni parenthèses. */
export function telHref(value: string): string {
  return `tel:${value.replace(/[^\d+]/g, "")}`;
}

/**
 * Affichage d'un numéro : on garde la saisie de l'administrateur, en
 * compactant les espaces multiples.
 */
export function PHONE_DISPLAY(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

/**
 * Lien `wa.me`.
 *
 * `wa.me` n'accepte que des chiffres, sans `+`, sans `00` initial. Le texte est
 * encodé : un message pré-rempli évite au client d'écrire « bonjour » seul.
 */
export function whatsappHref(number: string, message?: string): string {
  const digits = number.replace(/\D/g, "").replace(/^00/, "");
  const base = `https://wa.me/${digits}`;
  return message ? `${base}?text=${encodeURIComponent(message)}` : base;
}
