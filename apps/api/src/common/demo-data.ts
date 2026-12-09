import { ShipmentStatus } from './enums.js';

/**
 * Jeu de données de démonstration.
 *
 * Utilisé **uniquement** quand Firebase n'est pas configuré : cela permet de
 * tester l'interface en ligne sans base, avec un bandeau explicite. Ces mêmes
 * données servent à amorcer Firestore (`firestore.seed.ts`).
 */

const now = Date.now();
const hoursAgo = (h: number) => new Date(now - h * 3600_000);
const daysAhead = (d: number) => new Date(now + d * 86_400_000);

export const DEMO_AGENCIES = [
  {
    id: '11111111-1111-4111-8111-111111111111',
    code: 'KIN',
    name: 'Agence Kinshasa',
    country: 'CD',
    city: 'Kinshasa',
    address: 'Avenue du Commerce, Gombe',
    phone: '+243 810 000 001',
    isActive: true,
    createdAt: hoursAgo(720),
    updatedAt: hoursAgo(720),
  },
  {
    id: '22222222-2222-4222-8222-222222222222',
    code: 'FBM',
    name: 'Agence Lubumbashi',
    country: 'CD',
    city: 'Lubumbashi',
    address: 'Avenue Mobutu, Centre-ville',
    phone: '+243 810 000 004',
    isActive: true,
    createdAt: hoursAgo(700),
    updatedAt: hoursAgo(700),
  },
];

const CUSTOMERS = [
  {
    id: '33333333-3333-4333-8333-333333333331',
    fullName: 'Etablissement Mbuyi SARL',
    email: 'mbuyi@example.com',
    phone: '+243 810 000 020',
    city: 'Kinshasa',
  },
  {
    id: '33333333-3333-4333-8333-333333333332',
    fullName: 'Sarah Ilunga',
    email: 'sarah.ilunga@example.com',
    phone: '+243 810 000 021',
    city: 'Lubumbashi',
  },
  {
    id: '33333333-3333-4333-8333-333333333333',
    fullName: 'Joseph Kabeya',
    email: 'joseph.kabeya@example.com',
    phone: '+243 810 000 022',
    city: 'Kinshasa',
  },
  {
    id: '33333333-3333-4333-8333-333333333334',
    fullName: 'Coopérative Katanga Café',
    email: 'katanga.cafe@example.com',
    phone: '+243 810 000 023',
    city: 'Lubumbashi',
  },
];

const agency = (code: 'KIN' | 'FBM') =>
  DEMO_AGENCIES.find((a) => a.code === code)!;

export type DemoShipment = {
  id: string;
  trackingNumber: string;
  status: ShipmentStatus;
  priority: 'STANDARD' | 'EXPRESS' | 'SAME_DAY';
  description: string | null;
  quantity: number;
  weightKg: number | null;
  price: number | null;
  currency:
    | 'USD' | 'EUR' | 'GBP' | 'CNY' | 'AED' | 'TRY' | 'NGN' | 'ZAR'
    | 'XAF' | 'XOF' | 'CDF' | 'AOA' | 'RWF' | 'KES' | 'MAD';
  paymentStatus: 'UNPAID' | 'PARTIALLY_PAID' | 'PAID' | 'REFUNDED';
  createdAt: Date;
  expectedAt: Date | null;
  deliveredAt: Date | null;
  sender: { id: string; fullName: string; phone: string; city: string | null };
  recipient: { id: string; fullName: string; phone: string; city: string | null };
  originAgency: { id: string; code: string; name: string; city: string } | null;
  destinationAgency: { id: string; code: string; name: string; city: string } | null;
  courier: { id: string; fullName: string; phone: string | null } | null;
};

function build(
  index: number,
  status: ShipmentStatus,
  priority: DemoShipment['priority'],
  description: string,
  price: number,
  opts: {
    sender: number;
    recipient: number;
    from: 'KIN' | 'FBM';
    to: 'KIN' | 'FBM';
    hours: number;
    weight?: number;
    payment?: DemoShipment['paymentStatus'];
  },
): { shipment: DemoShipment; events: DemoEvent[] } {
  const year = new Date(now).getFullYear();
  const created = hoursAgo(opts.hours);
  const flow: ShipmentStatus[] = [
    'PENDING',
    'CONFIRMED',
    'PICKED_UP',
    'IN_TRANSIT',
    'OUT_FOR_DELIVERY',
    'DELIVERED',
  ];
  const reached = flow.slice(0, flow.indexOf(status) + 1);
  const steps = reached.length > 0 ? reached : ['PENDING'];

  const labels: Record<string, { note: string; location: string }> = {
    PENDING: { note: 'Expédition enregistrée', location: agency(opts.from).city },
    CONFIRMED: { note: 'Colis pris en charge au dépôt', location: agency(opts.from).city },
    PICKED_UP: { note: 'Colis scanné et mis en sac', location: agency(opts.from).city },
    IN_TRANSIT: {
      note: 'Départ du hub',
      location: `${agency(opts.from).city} → ${agency(opts.to).city}`,
    },
    OUT_FOR_DELIVERY: { note: 'En cours de livraison', location: agency(opts.to).city },
    DELIVERED: { note: 'Remis au destinataire', location: agency(opts.to).city },
  };

  const events: DemoEvent[] = steps.map((step, i) => ({
    status: step as ShipmentStatus,
    location: labels[step].location,
    note: labels[step].note,
    createdAt: new Date(created.getTime() + i * 3 * 3600_000),
  }));

  const sender = CUSTOMERS[opts.sender];
  const recipient = CUSTOMERS[opts.recipient];

  return {
    shipment: {
      id: `44444444-4444-4444-8444-${String(index).padStart(12, '0')}`,
      trackingNumber: `MB-${year}-${String(index).padStart(6, '0')}`,
      status,
      priority,
      description,
      quantity: 1,
      weightKg: opts.weight ?? 5,
      price,
      currency: 'USD',
      paymentStatus: opts.payment ?? 'PAID',
      createdAt: created,
      expectedAt: daysAhead(1),
      deliveredAt: status === 'DELIVERED' ? events[events.length - 1].createdAt : null,
      sender,
      recipient,
      originAgency: agency(opts.from),
      destinationAgency: agency(opts.to),
      courier:
        status === 'IN_TRANSIT' || status === 'OUT_FOR_DELIVERY'
          ? { id: '55555555-5555-4555-8555-555555555555', fullName: 'Patrick Nsimba', phone: '+243 810 000 011' }
          : null,
    },
    events,
  };
}

export type DemoEvent = {
  status: ShipmentStatus;
  location: string | null;
  note: string | null;
  createdAt: Date;
};

const built = [
  build(1, 'DELIVERED', 'EXPRESS', 'Documents administratifs', 45, {
    sender: 0,
    recipient: 1,
    from: 'KIN',
    to: 'FBM',
    hours: 96,
    weight: 1.2,
  }),
  build(2, 'OUT_FOR_DELIVERY', 'SAME_DAY', 'Échantillons de café (2 kg)', 30, {
    sender: 3,
    recipient: 2,
    from: 'FBM',
    to: 'KIN',
    hours: 20,
    weight: 2,
  }),
  build(3, 'IN_TRANSIT', 'EXPRESS', '2 cartons de pièces détachées', 85, {
    sender: 0,
    recipient: 1,
    from: 'KIN',
    to: 'FBM',
    hours: 12,
    weight: 12.5,
    payment: 'PARTIALLY_PAID',
  }),
  build(4, 'CONFIRMED', 'STANDARD', 'Fournitures de bureau', 18, {
    sender: 2,
    recipient: 3,
    from: 'KIN',
    to: 'FBM',
    hours: 5,
    weight: 3.4,
    payment: 'UNPAID',
  }),
  build(5, 'PENDING', 'STANDARD', 'Colis divers', 12, {
    sender: 1,
    recipient: 2,
    from: 'KIN',
    to: 'KIN',
    hours: 1,
    weight: 1.8,
    payment: 'UNPAID',
  }),
];

export const DEMO_SHIPMENTS: DemoShipment[] = built.map((b) => b.shipment);
export const DEMO_EVENTS: Record<string, DemoEvent[]> = Object.fromEntries(
  built.map((b) => [b.shipment.id, b.events]),
);

/**
 * Le mode démo est actif uniquement si Firebase n'est pas configuré.
 *
 * `FirebaseModule` pose `MB_DATA_BACKEND=demo` au démarrage quand aucune
 * clé de compte de service n'est exploitable.
 */
export const isDemoMode = (): boolean =>
  process.env.MB_DATA_BACKEND !== 'firestore';
