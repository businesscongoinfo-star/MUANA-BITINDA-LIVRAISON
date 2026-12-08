/**
 * Petites collections saisies depuis le tableau de bord.
 *
 * Firestore, quand il est configuré, reste la source de vérité. Sans base
 * (mode démonstration), ces écritures doivent tout de même aboutir : un
 * visiteur qui dépose une demande de devis ne doit pas recevoir une erreur, et
 * l'administrateur doit retrouver sa question FAQ juste après l'avoir saisie.
 *
 * D'où ce magasin minimal, conservé sur `globalThis` comme le magasin de
 * démonstration principal : il survit à un rechargement à chaud en
 * développement, et il est remis à zéro à froid d'une fonction serverless —
 * comportement déjà annoncé par le bandeau « démonstration » du site.
 *
 * L'API reproduit volontairement le sous-ensemble utilisé de Firestore
 * (`list`, `get`, `put`, `remove`) pour que les services n'aient qu'un seul
 * chemin de code à tester.
 */

type Documents = Record<string, unknown>[];

type Store = Record<string, Documents>;

const globalKey = Symbol.for('mb.demo.json');
const holder = globalThis as unknown as { [globalKey]?: Store };
const store: Store = (holder[globalKey] ??= {});

const bucket = (collection: string): Documents => (store[collection] ??= []);

export const jsonStore = {
  list<T>(collection: string): (T & { id: string })[] {
    return bucket(collection).map((doc) => ({ ...doc }) as T & { id: string });
  },

  get<T>(collection: string, id: string): (T & { id: string }) | null {
    const found = bucket(collection).find((doc) => doc.id === id);
    return found ? ({ ...found } as T & { id: string }) : null;
  },

  put(
    collection: string,
    id: string,
    value: Record<string, unknown>,
    options: { merge?: boolean } = {},
  ): void {
    const docs = bucket(collection);
    const index = docs.findIndex((doc) => doc.id === id);
    const next = options.merge && index >= 0 ? { ...docs[index], ...value } : { ...value };

    if (index >= 0) docs[index] = { ...next, id };
    else docs.push({ ...next, id });
  },

  remove(collection: string, id: string): void {
    const docs = bucket(collection);
    const index = docs.findIndex((doc) => doc.id === id);
    if (index >= 0) docs.splice(index, 1);
  },

  /** Vide une collection (tests, réinitialisation). */
  reset(collection?: string): void {
    if (collection) store[collection] = [];
    else for (const key of Object.keys(store)) store[key] = [];
  },
};
