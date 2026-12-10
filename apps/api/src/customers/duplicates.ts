import { phoneDigits, samePhone } from '../common/phone.js';

/**
 * Détection et fusion des fiches client en double.
 *
 * Le guichet crée une fiche à la volée quand le client n'existe pas encore
 * dans sa recherche. Deux agents qui enregistrent « christian mavinga
 * kufutuka » le même jour, ou le même agent qui n'ose pas ressaisir un numéro,
 * produisent deux fiches pour une seule personne. Sur la liste, elles sont
 * indiscernables ; dans la vraie vie, les colis du client sont éparpillés
 * entre deux dossiers et son historique est faux.
 *
 * La comparaison porte sur le **numéro**, pas sur le nom : deux frères portent
 * le même nom de famille, un même numéro désigne une seule ligne téléphonique.
 * `samePhone` normalise l'indicatif, les espaces et les zéros de tête.
 */

export type Contactable = {
  id: string;
  fullName: string;
  phone: string;
  email?: string | null;
  city?: string | null;
  country?: string | null;
  createdAt?: Date | string | null;
  isActive?: boolean;
};

export type DuplicateGroup<T extends Contactable> = {
  /** Numéro normalisé (9 derniers chiffres), clé du groupe. */
  key: string;
  /** Fiche conservée : la plus ancienne, c'est celle qui porte l'historique. */
  keep: T;
  /** Fiches absorbées. */
  merge: T[];
};

/** Clé de regroupement : les chiffres significatifs du numéro. */
export function contactKey(phone: string | null | undefined): string {
  const digits = phoneDigits(phone);
  return digits.length >= 6 ? digits : '';
}

/**
 * Regroupe les fiches qui partagent un numéro.
 *
 * On ne renvoie que les groupes d'au moins deux fiches actives : un doublon
 * dont une fiche est déjà suspendue n'est pas un problème, c'est un doublon
 * déjà résolu à moitié.
 */
export function findDuplicateGroups<T extends Contactable>(
  customers: T[],
): DuplicateGroup<T>[] {
  const active = customers.filter((customer) => customer.isActive !== false);
  const buckets = new Map<string, T[]>();

  for (const customer of active) {
    const key = contactKey(customer.phone);
    if (!key) continue;
    const list = buckets.get(key);
    if (list) list.push(customer);
    else buckets.set(key, [customer]);
  }

  const groups: DuplicateGroup<T>[] = [];
  for (const [key, list] of buckets) {
    if (list.length < 2) continue;
    const sorted = [...list].sort(
      (a, b) => time(a.createdAt) - time(b.createdAt),
    );
    groups.push({ key, keep: sorted[0], merge: sorted.slice(1) });
  }

  // Les plus gros doublons d'abord : c'est là qu'il y a le plus à réparer.
  return groups.sort((a, b) => b.merge.length - a.merge.length);
}

function time(value: Date | string | null | undefined): number {
  if (!value) return Number.MAX_SAFE_INTEGER;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isFinite(date.getTime()) ? date.getTime() : Number.MAX_SAFE_INTEGER;
}

/**
 * Fusionne les champs d'une fiche absorbée dans celle qui est conservée.
 *
 * Règle unique : **on ne remplit que les trous**. La fiche conservée porte
 * l'historique et les coordonnées saisies au guichet ; écraser son nom par
 * celui d'un doublon créé plus tard, avec une faute de frappe, serait une
 * régression silencieuse. Le téléphone n'est jamais remplacé — par définition
 * il désigne la même ligne.
 */
export function mergeFields<T extends Contactable>(
  keep: T,
  absorbed: T[],
): Partial<T> {
  const patch: Record<string, unknown> = {};
  const blank = (value: unknown) =>
    value === null || value === undefined || String(value).trim() === '';

  for (const other of absorbed) {
    for (const field of ['email', 'city', 'country'] as const) {
      if (blank((keep as Record<string, unknown>)[field]) && !blank(other[field])) {
        patch[field] = other[field];
      }
    }
  }
  return patch as Partial<T>;
}

/**
 * Vrai si la fiche candidate est un doublon d'une fiche existante.
 *
 * Sert au refus à la création : on préfère renvoyer vers la fiche existante
 * que de laisser créer une troisième « christian mavinga ».
 */
export function findSamePhone<T extends Contactable>(
  customers: T[],
  phone: string,
  exceptId?: string,
): T | null {
  const key = contactKey(phone);
  if (!key) return null;
  for (const customer of customers) {
    if (customer.id === exceptId) continue;
    if (customer.isActive === false) continue;
    // `samePhone` gère les suffixes en plus de la clé exacte : « 06 000 00 01 »
    // saisi sans indicatif doit retrouver « +242 06 000 00 01 ».
    if (contactKey(customer.phone) === key || samePhone(customer.phone, phone)) {
      return customer;
    }
  }
  return null;
}
