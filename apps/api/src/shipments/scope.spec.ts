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

  it('limite l’agent à son service (son agence) et à ses propres saisies', () => {
    expect(
      scopeShipments(
        ALL,
        actor({ role: 'AGENT', agencyId: 'agence-douala', memberId: 'agent-1' }),
      ).map((s) => s.id),
    ).toEqual(['s1', 's3']);
  });

  it('montre à l’agent de Chine le colis qu’il a enregistré, et au bureau d’arrivée le même colis', () => {
    // Le scénario du guichet : la Chine saisit un colis vers le Congo.
    const china = shipment({
      id: 'cn-1',
      originCountry: 'CN',
      destinationCountry: 'CG',
      originAgencyId: 'agence-shanghai',
      destinationAgencyId: 'agence-brazza',
    });
    const list = [china];

    // Un collègue du service de Chine le voit, sans l'avoir saisi.
    expect(
      scopeShipments(
        list,
        actor({ role: 'AGENT', agencyId: 'agence-shanghai' }),
      ).map((s) => s.id),
    ).toEqual(['cn-1']);

    // Le bureau destinataire le voit aussi : c'est lui qui le réceptionne.
    expect(
      scopeShipments(
        list,
        actor({ role: 'AGENT', agencyId: 'agence-brazza' }),
      ).map((s) => s.id),
    ).toEqual(['cn-1']);

    // Un agent d'un autre service ne le voit pas.
    expect(
      scopeShipments(
        list,
        actor({ role: 'AGENT', agencyId: 'agence-pointe' }),
      ),
    ).toHaveLength(0);

    // Un colis de transit lui échappe aussi : il n'appartient pas à son trajet.
    expect(
      scopeShipments(
        [{ ...china, id: 'cn-2', officeIds: ['agence-dubai'] }],
        actor({ role: 'AGENT', agencyId: 'agence-pointe' }),
      ),
    ).toHaveLength(0);
  });

  it('élargit un site de tête au pays, sans sortir de ses pays de travail', () => {
    const headquarters = actor({
      role: 'AGENT',
      agencyId: 'siege',
      agencyType: 'HEADQUARTERS',
      countries: ['CG', 'CM'],
    });
    // s1 arrive au Congo, s3 part vers le Cameroun ; s2 (Turquie → RDC) reste
    // hors des pays de travail du siège.
    expect(scopeShipments(ALL, headquarters).map((s) => s.id)).toEqual([
      's1',
      's3',
    ]);

    // Sans pays sur la fiche, le siège ne s'élargit pas : liste vide hors agence.
    expect(
      scopeShipments(
        ALL,
        actor({ role: 'AGENT', agencyId: 'siege', agencyType: 'HEADQUARTERS' }),
      ),
    ).toHaveLength(0);
  });

  it('ne donne aucun élargissement à un guichet ordinaire', () => {
    expect(
      scopeShipments(
        ALL,
        actor({ role: 'AGENT', agencyId: 'agence-douala', agencyType: 'AGENCY' }),
      ).map((s) => s.id),
    ).toEqual(['s3']);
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
