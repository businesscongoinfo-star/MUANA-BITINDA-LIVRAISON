/**
 * États initiaux des formulaires d'administration.
 *
 * Ces constantes vivent **hors** des fichiers `"use server"` : Next.js refuse
 * qu'un module `"use server"` exporte autre chose qu'une fonction asynchrone.
 * Un objet exporté depuis un tel fichier faisait échouer la page et son
 * formulaire à l'exécution (« A "use server" file can only export async
 * functions, found object »), avec un écran d'erreur générique en production.
 */
export type ActionState = { error: string | null; ok: string | null };

export const EMPTY_ACTION_STATE: ActionState = { error: null, ok: null };
