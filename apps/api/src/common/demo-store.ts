import { randomUUID } from 'node:crypto';
import { CustomerType, ShipmentStatus } from './enums.js';
import { DEMO_AGENCIES, DEMO_EVENTS, DEMO_SHIPMENTS } from './demo-data.js';

/**
 * Magasin de démonstration **modifiable**.
 *
 * Le mode démo sert un jeu d'exemple en lecture seule ; ce module ajoute les
 * écritures (création d'expédition, changement de statut, clients, agences)
 * afin que l'espace d'administration soit réellement utilisable dans le
 * navigateur, même sans base de données.
 *
 * Les données vivent en mémoire : elles sont remises à zéro à froid de la
 * fonction serverless. C'est acceptable pour une démonstration, et dès qu'une
 * `DATABASE_URL` est fournie, ces chemins ne sont plus empruntés.
 */

export type DemoPaymentStatus = 'UNPAID' | 'PARTIALLY_PAID' | 'PAID' | 'REFUNDED';
export type DemoPriority = 'STANDARD' | 'EXPRESS' | 'SAME_DAY';
/** Les devises réelles du guichet (voir `common/enums.ts`). */
export type DemoCurrency =
  | 'USD' | 'EUR' | 'GBP' | 'CNY' | 'AED' | 'TRY' | 'NGN' | 'ZAR'
  | 'XAF' | 'XOF' | 'CDF' | 'AOA' | 'RWF' | 'KES' | 'MAD';

export type DemoCustomer = {
  id: string;
  type: CustomerType;
  fullName: string;
  phone: string;
  email: string | null;
  address: string | null;
  city: string | null;
  taxId: string | null;
  notes: string | null;
  isActive: boolean;
  /** `true` quand le client s'est désinscrit de la newsletter. */
  newsletterOptOut?: boolean;
  createdAt: Date;
  updatedAt: Date;
};

export type DemoEvent = {
  status: ShipmentStatus;
  location: string | null;
  note: string | null;
  createdAt: Date;
};

export type DemoAgency = {
  id: string;
  code: string;
  name: string;
  country: string;
  city: string;
  address: string | null;
  phone: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
};

export type DemoUser = {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  role: 'ADMIN' | 'MANAGER' | 'AGENT' | 'COURIER';
  agencyId: string | null;
  isActive: boolean;
};

export type DemoRecord = {
  id: string;
  trackingNumber: string;
  status: ShipmentStatus;
  originCountry: string;
  destinationCountry: string;
  originCity: string | null;
  destinationCity: string | null;
  priority: DemoPriority;
  description: string | null;
  quantity: number;
  weightKg: number | null;
  lengthCm: number | null;
  widthCm: number | null;
  heightCm: number | null;
  declaredValue: number | null;
  price: number | null;
  currency: DemoCurrency;
  paymentStatus: DemoPaymentStatus;
  paymentMethod: string | null;
  notes: string | null;
  senderId: string;
  recipientId: string;
  originAgencyId: string | null;
  destinationAgencyId: string | null;
  courierId: string | null;
  /** Membre qui a enregistré le colis (périmètre des agents). */
  createdById?: string | null;
  expectedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  deliveredAt: Date | null;
  pickedUpAt: Date | null;
  cancelledAt: Date | null;
  /** Propriétaire du colis à notifier (e-mail du reçu). */
  ownerEmail?: string | null;
  events: DemoEvent[];
};

type Store = {
  agencies: DemoAgency[];
  customers: DemoCustomer[];
  users: DemoUser[];
  shipments: DemoRecord[];
  counter: number;
};

export type DemoTransitionMap = Record<ShipmentStatus, ShipmentStatus[]>;

const COURIERS: DemoUser[] = [
  {
    id: '55555555-5555-4555-8555-555555555555',
    email: 'livreur@muanabitinda.cd',
    fullName: 'Patrick Nsimba',
    phone: '+243 810 000 011',
    role: 'COURIER',
    agencyId: '11111111-1111-4111-8111-111111111111',
    isActive: true,
  },
  {
    id: '55555555-5555-4555-8555-555555555556',
    email: 'livreur2@muanabitinda.cd',
    fullName: 'Grace Mwamba',
    phone: '+243 810 000 012',
    role: 'COURIER',
    agencyId: '22222222-2222-4222-8222-222222222222',
    isActive: true,
  },
];

function seedStore(): Store {
  const customers: DemoCustomer[] = [];
  const seen = new Map<string, DemoCustomer>();

  for (const shipment of DEMO_SHIPMENTS) {
    for (const [key, person] of [
      ['sender', shipment.sender],
      ['recipient', shipment.recipient],
    ] as const) {
      if (seen.has(person.id)) continue;
      const type =
        person.fullName.includes('SARL') || person.fullName.includes('Coopérative')
          ? CustomerType.COMPANY
          : CustomerType.INDIVIDUAL;
      const customer: DemoCustomer = {
        id: person.id,
        type,
        fullName: person.fullName,
        phone: person.phone,
        // Adresse de démonstration : sans elle, ni reçu par e-mail ni
        // newsletter ne peuvent être essayés avant la mise en production.
        email:
          (person as { email?: string | null }).email ??
          `client.${seen.size + 1}@example.com`,
        newsletterOptOut: false,
        address: null,
        city: person.city,
        taxId: null,
        notes: key === 'sender' ? null : null,
        isActive: true,
        createdAt: shipment.createdAt,
        updatedAt: shipment.createdAt,
      };
      seen.set(person.id, customer);
      customers.push(customer);
    }
  }

  const shipments: DemoRecord[] = DEMO_SHIPMENTS.map((shipment) => ({
    id: shipment.id,
    trackingNumber: shipment.trackingNumber,
    status: shipment.status,
    originCountry: 'CD',
    destinationCountry: 'CD',
    originCity: shipment.originAgency?.city ?? null,
    destinationCity: shipment.destinationAgency?.city ?? null,
    priority: shipment.priority,
    description: shipment.description,
    quantity: shipment.quantity,
    weightKg: shipment.weightKg,
    lengthCm: null,
    widthCm: null,
    heightCm: null,
    declaredValue: null,
    price: shipment.price,
    currency: shipment.currency,
    paymentStatus: shipment.paymentStatus,
    paymentMethod: shipment.paymentStatus === 'PAID' ? 'CASH' : null,
    notes: null,
    senderId: shipment.sender.id,
    recipientId: shipment.recipient.id,
    originAgencyId: shipment.originAgency?.id ?? null,
    destinationAgencyId: shipment.destinationAgency?.id ?? null,
    courierId: shipment.courier?.id ?? null,
    expectedAt: shipment.expectedAt,
    createdAt: shipment.createdAt,
    updatedAt: shipment.createdAt,
    deliveredAt: shipment.deliveredAt,
    pickedUpAt:
      DEMO_EVENTS[shipment.id]?.find((event) => event.status === 'PICKED_UP')
        ?.createdAt ?? null,
    cancelledAt: null,
    events: [...(DEMO_EVENTS[shipment.id] ?? [])],
  }));

  const highest = shipments.reduce((max, shipment) => {
    const sequence = Number.parseInt(shipment.trackingNumber.split('-').at(-1) ?? '0', 10);
    return Number.isFinite(sequence) ? Math.max(max, sequence) : max;
  }, 0);

  return {
    agencies: DEMO_AGENCIES.map((agency) => ({ ...agency, country: 'CD' })),
    customers,
    users: COURIERS.map((courier) => ({ ...courier })),
    shipments,
    counter: highest,
  };
}

/**
 * État conservé sur `globalThis` : en développement, le rechargement à chaud
 * ne doit pas effacer les saisies de l'utilisateur.
 */
const globalKey = Symbol.for('mb.demo.store');
const holder = globalThis as unknown as { [globalKey]?: Store };
const store: Store = (holder[globalKey] ??= seedStore());

export const demoDb = () => store;

export function resetDemoDb() {
  const fresh = seedStore();
  store.agencies = fresh.agencies;
  store.customers = fresh.customers;
  store.users = fresh.users;
  store.shipments = fresh.shipments;
  store.counter = fresh.counter;
}

export function nextTrackingNumber(): string {
  store.counter += 1;
  const year = new Date().getFullYear();
  return `MB-${year}-${String(store.counter).padStart(6, '0')}`;
}

export const newId = () => randomUUID();

// ---------------------------------------------------------------------------
// Présentation : même forme que les réponses Prisma (sender, recipient, ...)
// ---------------------------------------------------------------------------

const customerRef = (id: string) => {
  const customer = store.customers.find((c) => c.id === id);
  return customer
    ? {
        id: customer.id,
        fullName: customer.fullName,
        phone: customer.phone,
        city: customer.city,
      }
    : { id, fullName: 'Client inconnu', phone: '—', city: null };
};

const agencyRef = (id: string | null) => {
  if (!id) return null;
  const agency = store.agencies.find((a) => a.id === id);
  return agency
    ? {
        id: agency.id,
        code: agency.code,
        name: agency.name,
        city: agency.city,
      }
    : null;
};

export function presentShipment(shipment: DemoRecord) {
  const courier = shipment.courierId
    ? store.users.find((u) => u.id === shipment.courierId)
    : undefined;

  return {
    id: shipment.id,
    trackingNumber: shipment.trackingNumber,
    status: shipment.status,
    priority: shipment.priority,
    originCountry: shipment.originCountry,
    destinationCountry: shipment.destinationCountry,
    originCity: shipment.originCity,
    destinationCity: shipment.destinationCity,
    description: shipment.description,
    quantity: shipment.quantity,
    weightKg: shipment.weightKg,
    lengthCm: shipment.lengthCm,
    widthCm: shipment.widthCm,
    heightCm: shipment.heightCm,
    declaredValue: shipment.declaredValue,
    price: shipment.price,
    currency: shipment.currency,
    paymentStatus: shipment.paymentStatus,
    paymentMethod: shipment.paymentMethod,
    notes: shipment.notes,
    expectedAt: shipment.expectedAt,
    pickedUpAt: shipment.pickedUpAt,
    deliveredAt: shipment.deliveredAt,
    cancelledAt: shipment.cancelledAt,
    createdAt: shipment.createdAt,
    updatedAt: shipment.updatedAt,
    sender: customerRef(shipment.senderId),
    recipient: customerRef(shipment.recipientId),
    originAgency: agencyRef(shipment.originAgencyId),
    destinationAgency: agencyRef(shipment.destinationAgencyId),
    courier: courier
      ? { id: courier.id, fullName: courier.fullName, phone: courier.phone }
      : null,
  };
}

export function presentShipmentDetail(shipment: DemoRecord) {
  return {
    ...presentShipment(shipment),
    events: [...shipment.events].sort(
      (a, b) => a.createdAt.getTime() - b.createdAt.getTime(),
    ),
  };
}

export function sortDemoShipments(
  items: DemoRecord[],
  order: 'asc' | 'desc' = 'desc',
) {
  return [...items].sort((a, b) =>
    order === 'asc'
      ? a.createdAt.getTime() - b.createdAt.getTime()
      : b.createdAt.getTime() - a.createdAt.getTime(),
  );
}

export const demoCustomerRef = customerRef;
export const demoAgencyRef = agencyRef;
