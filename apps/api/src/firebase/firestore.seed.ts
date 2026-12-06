import type { Firestore } from 'firebase-admin/firestore';
import { DEMO_AGENCIES, DEMO_EVENTS, DEMO_SHIPMENTS } from '../common/demo-data.js';
import { demoUsers } from '../common/demo-users.js';
import { COLLECTIONS, SEED_DOC } from './firestore.helpers.js';

/**
 * Amorçage de Firestore avec le jeu de démonstration.
 *
 * Le seed est **idempotent** : il ne s'exécute qu'une seule fois, marqué par le
 * document `meta/seed`. Il ne remplace jamais des données existantes.
 *
 * Pour repartir de zéro (données réelles), supprimer `meta/seed` et les
 * collections depuis la console Firebase.
 */

const CUSTOMERS = [
  {
    id: '33333333-3333-4333-8333-333333333331',
    fullName: 'Etablissement Mbuyi SARL',
    phone: '+243 810 000 020',
    city: 'Kinshasa',
    type: 'COMPANY',
  },
  {
    id: '33333333-3333-4333-8333-333333333332',
    fullName: 'Sarah Ilunga',
    phone: '+243 810 000 021',
    city: 'Lubumbashi',
    type: 'INDIVIDUAL',
  },
  {
    id: '33333333-3333-4333-8333-333333333333',
    fullName: 'Joseph Kabeya',
    phone: '+243 810 000 022',
    city: 'Kinshasa',
    type: 'INDIVIDUAL',
  },
  {
    id: '33333333-3333-4333-8333-333333333334',
    fullName: 'Coopérative Katanga Café',
    phone: '+243 810 000 023',
    city: 'Lubumbashi',
    type: 'COMPANY',
  },
];

const COUNTRIES_BY_CITY: Record<string, string> = {
  Kinshasa: 'CD',
  Lubumbashi: 'CD',
};

export type SeedResult = { seeded: boolean; alreadySeeded: boolean };

export async function seedFirestore(db: Firestore): Promise<SeedResult> {
  const marker = db
    .collection(COLLECTIONS.meta)
    .doc(SEED_DOC);
  const existing = await marker.get();
  if (existing.exists) {
    return { seeded: false, alreadySeeded: true };
  }

  const batch = db.batch();

  for (const agency of DEMO_AGENCIES) {
    batch.set(db.collection(COLLECTIONS.agencies).doc(agency.id), {
      ...agency,
      country: COUNTRIES_BY_CITY[agency.city] ?? 'CD',
      searchKey: agency.name.toLowerCase(),
    });
  }

  for (const customer of CUSTOMERS) {
    batch.set(db.collection(COLLECTIONS.customers).doc(customer.id), {
      id: customer.id,
      type: customer.type,
      fullName: customer.fullName,
      phone: customer.phone,
      email: null,
      address: null,
      city: customer.city,
      country: COUNTRIES_BY_CITY[customer.city] ?? 'CD',
      taxId: null,
      notes: null,
      isActive: true,
      searchKey: `${customer.fullName} ${customer.phone}`.toLowerCase(),
      createdAt: new Date(Date.now() - 720 * 3600_000),
      updatedAt: new Date(),
    });
  }

  for (const user of demoUsers()) {
    const { id, ...rest } = user;
    batch.set(db.collection(COLLECTIONS.users).doc(id), {
      ...rest,
      searchKey: `${rest.fullName} ${rest.email}`.toLowerCase(),
    });
  }

  for (const shipment of DEMO_SHIPMENTS) {
    const { sender, recipient, originAgency, destinationAgency, courier, ...rest } =
      shipment;

    batch.set(db.collection(COLLECTIONS.shipments).doc(shipment.id), {
      ...rest,
      senderId: sender.id,
      recipientId: recipient.id,
      originAgencyId: originAgency?.id ?? null,
      destinationAgencyId: destinationAgency?.id ?? null,
      courierId: courier?.id ?? null,
      originCountry: COUNTRIES_BY_CITY[originAgency?.city ?? ''] ?? 'CD',
      destinationCountry: COUNTRIES_BY_CITY[destinationAgency?.city ?? ''] ?? 'CD',
      originCity: originAgency?.city ?? null,
      destinationCity: destinationAgency?.city ?? null,
      lengthCm: null,
      widthCm: null,
      heightCm: null,
      declaredValue: null,
      paymentMethod: null,
      notes: null,
      pickedUpAt: null,
      cancelledAt: null,
      searchKey: `${rest.trackingNumber} ${shipment.description ?? ''} ${sender.fullName} ${recipient.fullName}`.toLowerCase(),
      events: (DEMO_EVENTS[shipment.id] ?? []).map((event) => ({ ...event })),
    });
  }

  const year = new Date().getFullYear();
  batch.set(
    db.collection(COLLECTIONS.trackingCounters).doc(String(year)),
    { year, value: DEMO_SHIPMENTS.length, updatedAt: new Date() },
    { merge: true },
  );

  batch.set(marker, {
    seededAt: new Date(),
    source: 'demo-data',
    shipments: DEMO_SHIPMENTS.length,
    customers: CUSTOMERS.length,
    agencies: DEMO_AGENCIES.length,
    users: demoUsers().length,
  });

  await batch.commit();
  return { seeded: true, alreadySeeded: false };
}
