import { randomUUID } from 'node:crypto';
import type { Firestore } from 'firebase-admin/firestore';
import { toPlain } from './firestore.helpers.js';

/**
 * Petites primitives partagées par les services Firestore.
 *
 * Firestore n'a pas de `count()` ni de requête `ILIKE` : on lit la collection
 * (elle reste de taille raisonnable pour un réseau d'agences) et on filtre en
 * mémoire. C'est cohérent avec le mode démonstration existant, et cela évite
 * d'imposer des index composites à l'exploitant.
 */

/** Identifiant unique (UUID v4) pour un nouveau document. */
export const newId = (): string => randomUUID();

/** Lit toute une collection et la renvoie typée, timestamps convertis. */
export async function readAll<T>(
  db: Firestore,
  collection: string,
): Promise<(T & { id: string })[]> {
  const snapshot = await db.collection(collection).get();
  return snapshot.docs.map((doc) =>
    toPlain<T & { id: string }>({ id: doc.id, ...doc.data() }),
  );
}

/** Lit un document unique, ou `null`. */
export async function readOne<T>(
  db: Firestore,
  collection: string,
  id: string,
): Promise<(T & { id: string }) | null> {
  const doc = await db.collection(collection).doc(id).get();
  if (!doc.exists) return null;
  return toPlain<T & { id: string }>({ id: doc.id, ...doc.data() });
}

/** Écrit (crée ou remplace) un document. */
export async function writeOne<T extends Record<string, unknown>>(
  db: Firestore,
  collection: string,
  id: string,
  data: T,
): Promise<void> {
  await db.collection(collection).doc(id).set(data, { merge: true });
}

/** Met à jour partiellement un document ; ignore les valeurs `undefined`. */
export async function patchOne(
  db: Firestore,
  collection: string,
  id: string,
  data: Record<string, unknown>,
): Promise<void> {
  const clean = Object.fromEntries(
    Object.entries(data).filter(([, value]) => value !== undefined),
  );
  await db.collection(collection).doc(id).set(clean, { merge: true });
}

/** Recherche insensible à la casse dans un document via `searchKey`. */
export function matchesSearch(
  doc: { searchKey?: string | null },
  needle: string,
): boolean {
  if (!needle) return true;
  return (doc.searchKey ?? '').includes(needle.trim().toLowerCase());
}
