import { BadRequestException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it } from 'vitest';
import { FinanceService } from './finance.service.js';
import type { FirestoreService } from '../firebase/firestore.service.js';
import type { RequestUser } from '../firebase/auth.guard.js';

/**
 * Écritures de caisse et encaissement manuel (page Finance).
 *
 * Firestore est simulé : `collection(...).doc(...).get()/set()/delete()` et
 * `collection(...).get()` opèrent sur une carte en mémoire.
 */
type Doc = Record<string, unknown> & { id: string };

function createFakeFirestore(initial: Record<string, Doc[]> = {}) {
  const store = new Map<string, Map<string, Doc>>();
  for (const [name, docs] of Object.entries(initial)) {
    store.set(name, new Map(docs.map((doc) => [doc.id, { ...doc }])));
  }
  const collection = (name: string) => {
    if (!store.has(name)) store.set(name, new Map());
    const docs = store.get(name)!;
    return {
      add: async (value: Record<string, unknown>) => {
        const id = `gen-${docs.size + 1}`;
        docs.set(id, { ...value, id });
        return { id };
      },
      doc: (id: string) => ({
        get: async () => ({
          exists: docs.has(id),
          id,
          data: () => docs.get(id),
        }),
        set: async (value: Record<string, unknown>, opts?: { merge?: boolean }) => {
          const previous = opts?.merge ? (docs.get(id) ?? {}) : {};
          docs.set(id, { ...previous, ...value, id });
        },
        delete: async () => {
          docs.delete(id);
        },
      }),
      get: async () => ({
        docs: [...docs.values()].map((doc) => ({ id: doc.id, data: () => doc })),
      }),
    };
  };
  return {
    store,
    firestore: { client: { collection } } as unknown as FirestoreService,
  };
}

const user: RequestUser = {
  uid: 'u1',
  email: 'finance@nataphil.com',
  role: 'FINANCE_MANAGER',
  permissions: ['finance.manage'],
};

describe('FinanceService — écritures de caisse', () => {
  let fake: ReturnType<typeof createFakeFirestore>;
  let service: FinanceService;

  beforeEach(() => {
    fake = createFakeFirestore();
    service = new FinanceService(fake.firestore);
  });

  it('normalise la devise, la date et la note à la création', async () => {
    const created = await service.createEntry(
      {
        type: 'RECETTE',
        amount: 150.555,
        currency: 'usd',
        date: '2026-12-17T00:00:00.000Z',
        note: '  Versement guichet  ',
      },
      user,
    );

    expect(created.currency).toBe('USD');
    expect(created.date).toBe('2026-12-17');
    expect(created.amount).toBe(150.56);
    const stored = fake.store.get('finance_entries')!.get(created.id)!;
    expect(stored.type).toBe('RECETTE');
    expect(stored.createdBy).toBe('finance@nataphil.com');
    expect(stored.note).toBe('Versement guichet');
  });

  it('refuse la suppression d’une écriture inexistante', async () => {
    await expect(service.deleteEntry('missing')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('supprime une écriture existante', async () => {
    fake = createFakeFirestore({
      finance_entries: [
        {
          id: 'e1',
          type: 'DEPENSE',
          amount: 20,
          currency: 'USD',
          date: '2026-12-01',
        },
      ],
    });
    service = new FinanceService(fake.firestore);
    await expect(service.deleteEntry('e1')).resolves.toEqual({ id: 'e1' });
    expect(fake.store.get('finance_entries')!.has('e1')).toBe(false);
  });
});

describe('FinanceService — encaissement manuel', () => {
  let fake: ReturnType<typeof createFakeFirestore>;
  let service: FinanceService;

  const mount = (shipment: Doc) => {
    fake = createFakeFirestore({ shipments: [shipment] });
    service = new FinanceService(fake.firestore);
  };

  it('solde le colis quand le montant couvre le prix (montant omis = dû)', async () => {
    mount({
      id: 's1',
      trackingNumber: 'MB-001',
      price: 100,
      currency: 'USD',
      paymentStatus: 'UNPAID',
    });
    const result = await service.recordPayment(
      { trackingNumber: 'mb-001 ' },
      user,
    );
    expect(result.paymentStatus).toBe('PAID');
    expect(result.paidAmount).toBe(100);
    expect(fake.store.get('shipments')!.get('s1')!.paymentStatus).toBe('PAID');
  });

  it('accumule les versements et bascule en PARTIALLY_PAID puis PAID', async () => {
    mount({
      id: 's2',
      trackingNumber: 'MB-002',
      price: 100,
      currency: 'USD',
      paymentStatus: 'UNPAID',
      paidAmount: 40,
    });
    const partial = await service.recordPayment(
      { trackingNumber: 'MB-002', amount: 30 },
      user,
    );
    expect(partial.paymentStatus).toBe('PARTIALLY_PAID');
    expect(partial.paidAmount).toBe(70);

    const settled = await service.recordPayment(
      { trackingNumber: 'MB-002', amount: 30 },
      user,
    );
    expect(settled.paymentStatus).toBe('PAID');
    expect(settled.paidAmount).toBe(100);
  });

  it('refuse un montant nul sur un colis déjà soldé', async () => {
    mount({
      id: 's3',
      trackingNumber: 'MB-003',
      price: 50,
      currency: 'USD',
      paymentStatus: 'PAID',
      paidAmount: 50,
    });
    await expect(
      service.recordPayment({ trackingNumber: 'MB-003' }, user),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('renvoie404 pour un numéro de suivi inconnu', async () => {
    mount({
      id: 's4',
      trackingNumber: 'MB-004',
      price: 10,
      currency: 'USD',
      paymentStatus: 'UNPAID',
    });
    await expect(
      service.recordPayment({ trackingNumber: 'NOPE-1' }, user),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
