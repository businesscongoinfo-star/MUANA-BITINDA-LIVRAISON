import { Injectable } from '@nestjs/common';
import type { Query } from 'firebase-admin/firestore';
import { documentStore, type DocumentStore } from '../common/document-store.js';
import { jsonStore } from '../common/json-store.js';
import { COLLECTIONS, toPlain } from '../firebase/firestore.helpers.js';
import { FirestoreService } from '../firebase/firestore.service.js';
import type { Merchant, Movement, Product, Ride, Rider, Settlement } from './moto.types.js';

type Comparison = [operator: '==' | '>=' | '<=' | '>', wanted: string | boolean];

const holds = (value: unknown, [operator, wanted]: Comparison): boolean => {
  if (operator === '==') return value === wanted;
  if (typeof value !== typeof wanted) return false;
  const given = value as string;
  const limit = wanted as string;
  return operator === '>' ? given > limit : operator === '>=' ? given >= limit : given <= limit;
};

/**
 * Collections de la livraison locale.
 *
 * Une course par commande : lire toute la collection à chaque écran ne tient
 * pas. Chaque lecture passe donc par **un seul champ** (jour, motard + jour,
 * course ouverte…), ce que Firestore indexe tout seul.
 */
@Injectable()
export class MotoStore {
  constructor(private readonly firestore: FirestoreService) {}

  get rides() { return this.of<Ride>(COLLECTIONS.motoRides); }
  get riders() { return this.of<Rider>(COLLECTIONS.motoRiders); }
  get merchants() { return this.of<Merchant>(COLLECTIONS.motoMerchants); }
  get products() { return this.of<Product>(COLLECTIONS.motoProducts); }
  get movements() { return this.of<Movement>(COLLECTIONS.motoMovements); }
  get settlements() { return this.of<Settlement>(COLLECTIONS.motoSettlements); }

  /** `between('riderDay', 'id_2027-01-01', 'id_2027-01-31')` */
  between = (from: string, to: string): Comparison[] => [['>=', from], ['<=', to]];

  private of<E extends { id: string }>(name: string): DocumentStore<E> & {
    where: (field: keyof E & string, ...conditions: Comparison[]) => Promise<E[]>;
  } {
    const ready = Boolean(this.firestore.ready);
    return {
      ...documentStore<E>(name, ready, () => this.firestore.client),
      where: async (field, ...conditions) => {
        if (!ready) {
          return jsonStore
            .list<E>(name)
            .filter((row) => conditions.every((condition) => holds(row[field], condition)));
        }
        const all = this.firestore.client.collection(name) as unknown as Query;
        const found = await conditions
          .reduce((query, [operator, wanted]) => query.where(field, operator, wanted), all)
          .get();
        return found.docs.map((doc) => toPlain<E>({ id: doc.id, ...doc.data() }));
      },
    };
  }
}
