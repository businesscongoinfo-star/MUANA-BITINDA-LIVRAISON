import type { NewsletterState } from "./actions";

/**
 * État initial du formulaire de campagne.
 *
 * Il vit ici, dans un module client, et non dans `actions.ts` : un fichier
 * `"use server"` ne peut exporter que des fonctions asynchrones, sinon Next.js
 * refuse le module à l'exécution (« A "use server" file can only export async
 * functions, found object ») et le formulaire casse.
 */
export const emptyNewsletterState: NewsletterState = {
  error: null,
  result: null,
  needsConfirmation: false,
};
