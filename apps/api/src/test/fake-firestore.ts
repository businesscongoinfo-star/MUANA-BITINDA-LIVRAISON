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

/** Objet simple : ni date, ni tableau, ni valeur nulle. */
function isMap(value: unknown): value is Record<string, unknown> {
  return (
    !!value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype
  );
}

/**
 * Fusion **profonde**, comme `set(…, { merge: true })` du vrai Firestore : une
 * clé absente d'un sous-objet y est conservée, elle n'est pas effacée.
 */
function deepMerge(previous: unknown, next: unknown): unknown {
  if (!isMap(previous) || !isMap(next)) return next;
  const merged: Record<string, unknown> = { ...previous };
  for (const [key, value] of Object.entries(next)) {
    if (value !== undefined) merged[key] = deepMerge(previous[key], value);
  }
  return merged;
}

/** `==` se fait à part ; ici, les bornes sur les dates et les nombres. */
function compare(value: unknown, wanted: unknown, operator: string): boolean {
  // Le vrai Firestore ne compare qu'entre valeurs de même type.
  if (typeof wanted === 'string' && typeof value !== 'string') return false;
  const [a, b] = typeof wanted === 'string' ? [value as string, wanted] : [Number(value), Number(wanted)];
  if (operator === '<') return a < b;
  if (operator === '<=') return a <= b;
  if (operator === '>') return a > b;
  if (operator === '>=') return a >= b;
  return false;
}

const keep = (rows: Doc[], field: string, operator: string, wanted: unknown) =>
  rows.filter((doc) =>
    operator === '=='
      ? doc[field] === wanted
      : operator === 'array-contains'
        ? Array.isArray(doc[field]) && doc[field].includes(wanted)
        : compare(doc[field], wanted, operator),
  );

type FakeQuery = {
  where: (field: string, operator: string, wanted: unknown) => FakeQuery;
  limit: (count: number) => FakeQuery;
  get: () => Promise<{ docs: { id: string; data: () => Doc; get: (name: string) => unknown; ref: { delete: () => Promise<void> } }[]; empty: boolean; size: number }>;
};

/** Requête sur un seul champ, avec bornes et `limit()` : ce que l'API utilise. */
function query(docs: Map<string, Doc>, apply: (rows: Doc[]) => Doc[], max = Infinity): FakeQuery {
  return {
    where: (field, operator, wanted) => query(docs, (rows) => keep(apply(rows), field, operator, wanted), max),
    limit: (count: number) => query(docs, apply, count),
    get: async () => {
      const found = apply([...docs.values()])
        .slice(0, max)
        .map((doc) => ({
          id: doc.id,
          data: () => doc,
          get: (name: string) => doc[name],
          ref: { delete: async () => void docs.delete(doc.id) },
        }));
      return { docs: found, empty: found.length === 0, size: found.length };
    },
  };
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
            if (item === undefined) continue;
            merged[key] = opts?.merge ? deepMerge(merged[key], item) : item;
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
      where: (field: string, operator: string, wanted: unknown) =>
        query(docs, (rows) => keep(rows, field, operator, wanted)),
      limit: (count: number) => query(docs, (rows) => rows, count),
      orderBy: (field: string, direction: 'asc' | 'desc' = 'asc') =>
        query(docs, (rows) =>
          [...rows].sort(
            (a, b) => (Number(a[field]) - Number(b[field])) * (direction === 'desc' ? -1 : 1),
          ),
        ),
      get: async () => ({
        docs: [...docs.values()].map((doc) => ({ id: doc.id, data: () => doc })),
      }),
    };
  };

  // Les transactions passent l'une après l'autre : c'est la garantie que donne
  // le vrai Firestore (il rejoue celle qui a perdu la course).
  let queue: Promise<unknown> = Promise.resolve();

  const fake = {
    collection,
    runTransaction: (

      handler: (tx: {
        get: (ref: unknown) => Promise<unknown>;
        set: (ref: unknown, value: Record<string, unknown>) => void;
      }) => Promise<unknown>,
    ) => {
      const run = async () => {
      const writes: { ref: { set: Function }; value: Record<string, unknown> }[] = [];
      const result = await handler({
        get: (ref) => (ref as { get: () => Promise<unknown> }).get(),
        set: (ref, value) => writes.push({ ref: ref as { set: Function }, value }),
      });
      for (const write of writes) await write.ref.set(write.value, { merge: true });
      return result;
      };
      const next = queue.then(run, run);
      queue = next.catch(() => undefined);
      return next;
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
