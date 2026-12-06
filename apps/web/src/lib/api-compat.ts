/**
 * Détection de la version de l'API jointe.
 *
 * Le site et l'API se déploient séparément. Pendant un moment, le formulaire
 * « Nouvelle expédition » du site connaissait des champs (`ownerEmail`,
 * `sender`/`recipient` libres) qu'une API plus ancienne refusait : le serveur
 * répondait « property ownerEmail should not exist » et l'agent ne pouvait plus
 * enregistrer de colis, sans comprendre pourquoi.
 *
 * Ce module laisse le serveur dire lui-même ce qu'il ne connaît pas, et
 * n'envoie ces champs facultatifs qu'aux API qui les valident déjà.
 */

/** Champ signalé comme inconnu par `forbidNonWhitelisted`. */
const UNKNOWN_PROPERTY = /property (\w+) should not exist/;

/** Extrait le nom des champs refusés d'un message de l'API (vide sinon). */
export function unknownProperties(message: string): string[] {
  const found = new Set<string>();
  for (const match of message.matchAll(new RegExp(UNKNOWN_PROPERTY, "g"))) {
    found.add(match[1]);
  }
  return [...found];
}

/**
 * Décrit un refus lié à la version de l'API, ou `null` si le message n'a rien
 * à voir (validation métier, réseau…).
 */
export function explainOutdatedApi(message: string): string | null {
  const unknown = unknownProperties(message);
  if (unknown.length === 0) return null;

  return (
    `L'API déployée est plus ancienne que le site : elle ne connaît pas encore ` +
    `${unknown.map((name) => `« ${name} »`).join(", ")}. ` +
    `L'enregistrement est possible, mais le message automatique au client ne ` +
    `partira pas. Signalez-le pour mettre l'API à jour.`
  );
}
