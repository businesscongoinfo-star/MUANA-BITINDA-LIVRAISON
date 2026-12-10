import { Logger } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CustomersService } from './customers.service.js';
import {
  findDuplicateGroups,
  findSamePhone,
  mergeFields,
  type Contactable,
} from './duplicates.js';
import { asFirestoreService, createFakeFirestore } from '../test/fake-firestore.js';

describe('duplicates — détection', () => {
  const base: Contactable = {
    id: 'x',
    fullName: 'Christian Mavinga',
    phone: '+242 06 000 00 01',
    isActive: true,
  };

  it('regroupe un même numéro écrit de trois façons', () => {
    const groups = findDuplicateGroups([
      { ...base, id: 'a', phone: '+242 06 000 00 01', createdAt: new Date('2026-01-01') },
      { ...base, id: 'b', phone: '06 000 00 01', createdAt: new Date('2026-02-01') },
      { ...base, id: 'c', phone: '242060000001', createdAt: new Date('2026-03-01') },
      { ...base, id: 'd', phone: '+243 81 000 00 02' },
    ]);

    expect(groups).toHaveLength(1);
    // La fiche conservée est la plus ancienne : c'est elle qui porte l'historique.
    expect(groups[0].keep.id).toBe('a');
    expect(groups[0].merge.map((item) => item.id)).toEqual(['b', 'c']);
  });

  it('ignore les fiches suspendues et les numéros illisibles', () => {
    expect(
      findDuplicateGroups([
        { ...base, id: 'a' },
        { ...base, id: 'b', isActive: false },
        { ...base, id: 'c', phone: '12' },
      ]),
    ).toHaveLength(0);
  });

  it('retrouve une fiche existante à partir d’un numéro local', () => {
    const twin = findSamePhone(
      [{ ...base, id: 'a' }],
      '060000001',
    );
    expect(twin?.id).toBe('a');
  });

  it('ne remplit que les trous lors de la fusion', () => {
    const keep: Contactable = { ...base, id: 'a', email: null, city: null };
    const patch = mergeFields(keep, [
      { ...base, id: 'b', email: 'c@example.com', city: 'Pointe-Noire' },
    ]);
    expect(patch).toEqual({ email: 'c@example.com', city: 'Pointe-Noire' });

    const full: Contactable = { ...keep, email: 'garde@example.com' };
    expect(mergeFields(full, [{ ...base, id: 'c', email: 'autre@example.com' }])).toEqual({});
  });
});

describe('CustomersService — fiches en double', () => {
  let db: ReturnType<typeof createFakeFirestore>;
  let customers: CustomersService;

  beforeEach(() => {
    process.env.MB_DATA_BACKEND = 'firestore';
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    db = createFakeFirestore({ customers: [], shipments: [] });
    customers = new CustomersService(asFirestoreService(db));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('refuse de créer une seconde fiche sur un numéro déjà pris', async () => {
    const first = await customers.create({
      fullName: 'Christian Mavinga',
      phone: '+242 06 000 00 01',
    });

    await expect(
      customers.create({ fullName: 'Christian Mavinga', phone: '06 000 00 01' }),
    ).rejects.toThrow(/a déjà une fiche/);

    // La fiche d'origine est intacte : le refus ne modifie rien.
    expect(await customers.findOne(first.id)).toMatchObject({
      fullName: 'Christian Mavinga',
    });
  });

  it('signale les doublons existants et les fusionne', async () => {
    const db2 = createFakeFirestore({ customers: [], shipments: [] });
    const svc = new CustomersService(asFirestoreService(db2));
    const created = await svc.create({
      fullName: 'Christian Mavinga',
      phone: '+242 06 000 00 01',
    });

    // Deuxième fiche insérée hors service (comme le ferait un ancien import).
    await db2.collection('customers').doc('legacy').set({
      id: 'legacy',
      fullName: 'christian mavinga kufutuka',
      phone: '06 000 00 01',
      email: 'cm@example.com',
      address: null,
      city: null,
      country: null,
      taxId: null,
      notes: null,
      isActive: true,
      createdAt: new Date(Date.now() + 60_000),
      updatedAt: new Date(),
      searchKey: 'christian',
    });

    const groups = await svc.duplicates();
    expect(groups).toHaveLength(1);
    expect(groups[0].keep.id).toBe(created.id);
    expect(groups[0].merge[0].id).toBe('legacy');

    const result = await svc.mergeDuplicates(created.id, ['legacy']);
    expect(result.merged).toBe(1);

    // L'e-mail du doublon comble le trou de la fiche gardée.
    expect(await svc.findOne(created.id)).toMatchObject({
      email: 'cm@example.com',
    });
    expect(await svc.duplicates()).toHaveLength(0);
  });
});
