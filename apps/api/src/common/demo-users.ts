import { Role } from './enums.js';

/**
 * Équipe de démonstration.
 *
 * Le magasin `demo-store` ne conserve que les livreurs ; l'équipe complète
 * (rôles, permissions, pays) est gérée ici pour que l'espace administration
 * soit utilisable sans base de données.
 */

export type DemoUser = {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  role: Role;
  agencyId: string | null;
  countries: string[];
  permissions: string[];
  isActive: boolean;
  lastConnectionAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

const hoursAgo = (h: number) => new Date(Date.now() - h * 3600_000);

const SEED: DemoUser[] = [
  {
    id: '66666666-6666-4666-8666-666666666601',
    email: 'admin@muanabitinda.cd',
    fullName: 'Administrateur Muana Bitinda',
    phone: '+243 810 000 010',
    role: Role.ADMIN,
    agencyId: '11111111-1111-4111-8111-111111111111',
    countries: [],
    permissions: [],
    isActive: true,
    lastConnectionAt: hoursAgo(1),
    createdAt: hoursAgo(720),
    updatedAt: hoursAgo(1),
  },
  {
    id: '66666666-6666-4666-8666-666666666699',
    email: 'super@muanabitinda.cd',
    fullName: 'Super Administrateur Réseau',
    phone: '+243 810 000 019',
    // Super administrateur : supervise les envois de **toutes** les agences
    // internationales (exigence de la vague 5, point 8).
    role: Role.SUPER_ADMIN,
    agencyId: null,
    countries: [],
    permissions: [],
    isActive: true,
    lastConnectionAt: hoursAgo(2),
    createdAt: hoursAgo(720),
    updatedAt: hoursAgo(2),
  },
  {
    id: '66666666-6666-4666-8666-666666666602',
    email: 'manager@muanabitinda.cd',
    fullName: 'Chantal Mbuyi',
    phone: '+243 810 000 013',
    role: Role.MANAGER,
    agencyId: '11111111-1111-4111-8111-111111111111',
    countries: ['CD', 'CG', 'RW'],
    permissions: [],
    isActive: true,
    lastConnectionAt: hoursAgo(6),
    createdAt: hoursAgo(500),
    updatedAt: hoursAgo(6),
  },
  {
    id: '66666666-6666-4666-8666-666666666603',
    email: 'agent.lubumbashi@muanabitinda.cd',
    fullName: 'Alain Kasongo',
    phone: '+243 810 000 014',
    role: Role.AGENT,
    agencyId: '22222222-2222-4222-8222-222222222222',
    countries: ['CD', 'ZM'],
    permissions: [],
    isActive: true,
    lastConnectionAt: hoursAgo(30),
    createdAt: hoursAgo(400),
    updatedAt: hoursAgo(30),
  },
  {
    id: '55555555-5555-4555-8555-555555555555',
    email: 'livreur@muanabitinda.cd',
    fullName: 'Patrick Nsimba',
    phone: '+243 810 000 011',
    role: Role.COURIER,
    agencyId: '11111111-1111-4111-8111-111111111111',
    countries: ['CD'],
    permissions: [],
    isActive: true,
    lastConnectionAt: hoursAgo(3),
    createdAt: hoursAgo(300),
    updatedAt: hoursAgo(3),
  },
  {
    id: '55555555-5555-4555-8555-555555555556',
    email: 'livreur2@muanabitinda.cd',
    fullName: 'Grace Mwamba',
    phone: '+243 810 000 012',
    role: Role.COURIER,
    agencyId: '22222222-2222-4222-8222-222222222222',
    countries: ['CD', 'ZM'],
    permissions: [],
    isActive: true,
    lastConnectionAt: hoursAgo(20),
    createdAt: hoursAgo(260),
    updatedAt: hoursAgo(20),
  },
  {
    id: '66666666-6666-4666-8666-666666666604',
    email: 'agent.douala@muanabitinda.cd',
    fullName: 'Serge Etoundi',
    phone: '+237 600 000 001',
    role: Role.AGENT,
    agencyId: null,
    countries: ['CM', 'GA', 'CF'],
    permissions: ['shipments.update'],
    isActive: false,
    lastConnectionAt: null,
    createdAt: hoursAgo(120),
    updatedAt: hoursAgo(120),
  },
];

const globalKey = Symbol.for('mb.demo.users');
const holder = globalThis as unknown as { [globalKey]?: DemoUser[] };

export const demoUsers = (): DemoUser[] => (holder[globalKey] ??= SEED.map((u) => ({ ...u })));
