import { describe, expect, it } from 'vitest';
import {
  assertShipmentInScope,
  scopeShipments,
  type ShipmentActor,
} from './shipments.service.js';

/**
 * Cloisonnement par rôle.
 *
 * C'est la règle de sécurité qui compte le plus pour l'entreprise : un livreur
 * ne doit pas lire le chiffre d'affaires, un agent ne doit pas voir les colis
 * d'une autre agence. On teste donc la règle pure, en dehors de Firestore.
 */
const shipment = (overrides: Record<string, unknown> = {}) => ({
  id: 's1',
  trackingNumber: 'MB-2026-000001',
  originCountry: 'CN',
  destinationCountry: 'CG',
  originAgencyId: 'agence-brazza',
  destinationAgencyId: 'agence-pointe',
  courierId: null as string | null,
  createdById: null as string | null,
  ...overrides,
});

const ALL = [
  shipment({ id: 's1', originAgencyId: 'agence-brazza', createdById: 'agent-1' }),
  shipment({
    id: 's2',
    originCountry: 'TR',
    destinationCountry: 'CD',
    originAgencyId: 'agence-kinshasa',
    courierId: 'livreur-1',
  }),
  shipment({ id: 's3', destinationCountry: 'CM', originAgencyId: 'agence-douala' }),
];

const actor = (overrides: Partial<ShipmentActor>): ShipmentActor => ({
  role: 'AGENT',
  memberId: null,
  agencyId: null,
  countries: [],
  ...overrides,
});

describe('scopeShipments', () => {
  it('laisse tout voir à l’administrateur', () => {
    expect(scopeShipments(ALL, actor({ role: 'ADMIN' })).map((s) => s.id)).toEqual([
      's1',
      's2',
      's3',
    ]);
  });

  it('limite le livreur à ses colis affectés', () => {
    expect(
      scopeShipments(ALL, actor({ role: 'COURIER', memberId: 'livreur-1' })).map(
        (s) => s.id,
      ),
    ).toEqual(['s2']);
  });

  it('ne montre rien à un livreur sans fiche liée', () => {
    expect(scopeShipments(ALL, actor({ role: 'COURIER' }))).toHaveLength(0);
  });

  it('limite l’agent à son agence et à ses propres saisies', () => {
    expect(
      scopeShipments(
        ALL,
        actor({ role: 'AGENT', agencyId: 'agence-douala', memberId: 'agent-1' }),
      ).map((s) => s.id),
    ).toEqual(['s1', 's3']);
  });

  it('limite le responsable aux pays assignés', () => {
    expect(
      scopeShipments(ALL, actor({ role: 'MANAGER', countries: ['CG'] })).map(
        (s) => s.id,
      ),
    ).toEqual(['s1']);
  });

  it('borne le responsable rattaché à une agence à son dépôt', () => {
    // Un responsable créé avec son agence (écran « Agences ») ne doit voir que
    // l'activité de ce dépôt, pas celle de tout le pays.
    expect(
      scopeShipments(
        ALL,
        actor({ role: 'MANAGER', agencyId: 'agence-brazza', countries: ['CG'] }),
      ).map((s) => s.id),
    ).toEqual(['s1']);
  });

  it('ne restreint pas le responsable sans pays assigné', () => {
    expect(scopeShipments(ALL, actor({ role: 'MANAGER' }))).toHaveLength(3);
  });

  it('laisse passer quand aucun acteur n’est fourni (suivi public)', () => {
    expect(scopeShipments(ALL, null)).toHaveLength(3);
  });

  it('renvoie une liste vide pour un rôle inconnu sans agence', () => {
    expect(scopeShipments(ALL, actor({ role: 'AGENT' }))).toHaveLength(0);
  });
});

describe('assertShipmentInScope', () => {
  it('accepte un colis du périmètre', () => {
    expect(() =>
      assertShipmentInScope(shipment(), actor({ role: 'ADMIN' })),
    ).not.toThrow();
  });

  it('répond « introuvable » pour un colis hors périmètre', () => {
    expect(() =>
      assertShipmentInScope(
        shipment({ courierId: 'autre-livreur' }),
        actor({ role: 'COURIER', memberId: 'livreur-1' }),
      ),
    ).toThrow(/introuvable/);
  });
});
