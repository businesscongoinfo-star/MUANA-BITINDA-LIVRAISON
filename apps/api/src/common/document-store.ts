import type { Firestore } from 'firebase-admin/firestore';
import { toPlain } from '../firebase/firestore.helpers.js';
import { jsonStore } from './json-store.js';

/**
 * Accès uniforme aux collections saisies depuis le tableau de bord.
 *
 * Deux moteurs, un seul contrat :
 *  - **Firestore** quand il est configuré (source de vérité en production) ;
 *  - **magasin mémoire** sinon, pour que la démonstration reste utilisable :
 *    une demande de devis déposée ou une question FAQ ajoutée doit survivre
 *    au moins le temps de la session, sans base de données.
 *
 * Les services ne connaissent donc qu'un seul chemin de code, et les tests
 * peuvent exercer exactement celui de la production en branchant un faux
 * Firestore.
 */

export type DocumentStore<E extends { id: string }> = {
  ready: boolean;
  list: () => Promise<E[]>;
  get: (id: string) => Promise<E | null>;
  put: (id: string, value: Record<string, unknown>, options?: { merge?: boolean }) => Promise<void>;
  remove: (id: string) => Promise<void>;
};

/**
 * Firestore lit en mémoire puis convertit les timestamps ; c'est le même
 * compromis que le reste de l'API (pas d'index composite à faire maintenir).
 */
export function firestoreStore<E extends { id: string }>(
  collection: string,
  db: () => Firestore,
): DocumentStore<E> {
  return {
    ready: true,
    list: async () => {
      const snapshot = await db().collection(collection).get();
      return snapshot.docs.map((doc) =>
        toPlain<E>({ id: doc.id, ...doc.data() }),
      );
    },
    get: async (id) => {
      const doc = await db().collection(collection).doc(id).get();
      return doc.exists ? toPlain<E>({ id: doc.id, ...doc.data() }) : null;
    },
    put: async (id, value, options) => {
      await db().collection(collection).doc(id).set(value, options ?? { merge: true });
    },
    remove: async (id) => {
      await db().collection(collection).doc(id).delete();
    },
  };
}

/** Même contrat, adossé au magasin mémoire (mode démonstration). */
export function memoryStore<E extends { id: string }>(collection: string): DocumentStore<E> {
  return {
    ready: true,
    list: async () => jsonStore.list<E>(collection),
    get: async (id) => jsonStore.get<E>(collection, id),
    put: async (id, value, options) => jsonStore.put(collection, id, value, options),
    remove: async (id) => jsonStore.remove(collection, id),
  };
}

/** Choisit le moteur selon la disponibilité de Firestore. */
export function documentStore<E extends { id: string }>(
  collection: string,
  firestoreReady: boolean,
  db: () => Firestore,
): DocumentStore<E> {
  return firestoreReady
    ? firestoreStore<E>(collection, db)
    : memoryStore<E>(collection);
}
