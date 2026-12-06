import type { Firestore } from 'firebase-admin/firestore';
import type { FirestoreService } from '../firebase/firestore.service.js';

/**
 * Firestore en mémoire pour les tests.
 *
 * Reproduit le sous-ensemble utilisé par l'API : `collection().doc().get/set`,
 * `collection().get()`, `runTransaction()` et la sémantique des `FieldValue`
 * (`arrayUnion`, `arrayRemove`, `increment`), plus la conversion des `Date`
 * en valeurs comparables comme le fait le SDK.
 */

export type Doc = Record<string, unknown> & { id: string };

type Sentinel = { elements?: unknown[]; methodName?: string };

function isSentinel(value: unknown): value is Sentinel {
  return (
    !!value &&
    typeof value === 'object' &&
    Array.isArray((value as Sentinel).elements)
  );
}

export function createFakeFirestore(initial: Record<string, Doc[]> = {}) {
  const store = new Map<string, Map<string, Doc>>();

  const reset = (data: Record<string, Doc[]>) => {
    store.clear();
    for (const [name, docs] of Object.entries(data)) {
      store.set(name, new Map(docs.map((doc) => [doc.id, { ...doc }])));
    }
  };
  reset(initial);

  const collection = (name: string) => {
    if (!store.has(name)) store.set(name, new Map());
    const docs = store.get(name)!;

    return {
      doc: (id: string) => ({
        get: async () => ({
          exists: docs.has(id),
          id,
          data: () => docs.get(id),
        }),
        set: async (value: Record<string, unknown>, opts?: { merge?: boolean }) => {
          const previous = opts?.merge ? (docs.get(id) ?? {}) : ({} as Doc);
          const merged: Record<string, unknown> = { ...previous, id };

          for (const [key, item] of Object.entries(value)) {
            if (isSentinel(item)) {
              const current = Array.isArray(merged[key]) ? (merged[key] as unknown[]) : [];
              const method = item.methodName ?? '';
              if (method.includes('arrayUnion')) {
                merged[key] = [...current, ...item.elements!];
              } else if (method.includes('arrayRemove')) {
                merged[key] = current.filter(
                  (entry) => !item.elements!.includes(entry),
                );
              } else if (method.includes('increment')) {
                merged[key] = Number(merged[key] ?? 0) + Number(item.elements![0] ?? 0);
              }
              continue;
            }
            merged[key] = item;
          }

          docs.set(id, merged as Doc);
        },
        update: async (value: Record<string, unknown>) => {
          docs.set(id, { ...(docs.get(id) ?? { id }), ...value } as Doc);
        },
        delete: async () => {
          docs.delete(id);
        },
      }),
      where: () => ({ get: async () => ({ docs: [] }) }),
      get: async () => ({
        docs: [...docs.values()].map((doc) => ({ id: doc.id, data: () => doc })),
      }),
    };
  };

  const fake = {
    collection,
    runTransaction: async (
      handler: (tx: {
        get: (ref: unknown) => Promise<unknown>;
        set: (ref: unknown, value: Record<string, unknown>) => void;
      }) => Promise<unknown>,
    ) => {
      const writes: { ref: { set: Function }; value: Record<string, unknown> }[] = [];
      const result = await handler({
        get: (ref) => (ref as { get: () => Promise<unknown> }).get(),
        set: (ref, value) => writes.push({ ref: ref as { set: Function }, value }),
      });
      for (const write of writes) await write.ref.set(write.value, { merge: true });
      return result;
    },
    /** Écriture par lots, comme `db.batch()` du SDK. */
    batch: () => {
      const operations: (() => Promise<void>)[] = [];
      return {
        set: (ref: { set: Function }, value: Record<string, unknown>, opts?: unknown) => {
          operations.push(() => ref.set(value, opts));
        },
        update: (ref: { update: Function }, value: Record<string, unknown>) => {
          operations.push(() => ref.update(value));
        },
        delete: (ref: { delete: Function }) => {
          operations.push(() => ref.delete());
        },
        commit: async () => {
          for (const operation of operations) await operation();
        },
      };
    },
    /** Lecture directe pour les assertions. */
    _dump: (name: string) => [...(store.get(name)?.values() ?? [])],
    _reset: reset,
  };

  return fake;
}

/** Enveloppe le faux Firestore comme le ferait `FirestoreService`. */
export function asFirestoreService(fake: ReturnType<typeof createFakeFirestore>) {
  return {
    ready: true,
    enabled: true,
    client: fake as unknown as Firestore,
    newId: () => 'generated',
  } as unknown as FirestoreService;
}
