import { describe, expect, it } from 'vitest';
import { scopeShipments, type ScopeFields } from '../shipments/shipments.service.js';
import { scopeCustomers } from '../customers/customers.service.js';
import { inAgencyScope } from '../agencies/agencies.service.js';

/**
 * Cloisonnement des données par pays et par agence.
 *
 * Ces règles sont la garantie multi-tenant de la plateforme : un directeur
 * d'agence ne doit pas lire l'activité d'une autre agence, un administrateur
 * pays ne doit pas voir les colis d'un autre pays. Elles sont testées ici sur
 * les fonctions pures, avec les 19 rôles, sans base de données.
 */

const shipment = (
  id: string,
  originCountry: string,
  destinationCountry: string,
  extra: Partial<ScopeFields> = {},
): ScopeFields & { id: string } => ({
  id,
  originCountry,
  destinationCountry,
  ...extra,
});

const ALL: (ScopeFields & { id: string })[] = [
  shipment('s-cg', 'CG', 'CG', { originAgencyId: 'a-bzv' }),
  shipment('s-cd', 'CD', 'CD', { originAgencyId: 'a-fih' }),
  shipment('s-cg-cd', 'CG', 'CD', {
    originAgencyId: 'a-bzv',
    destinationAgencyId: 'a-fih',
  }),
];

const ids = (rows: { id: string }[]) => rows.map((row) => row.id).sort();

describe('scopeShipments — périmètre des colis', () => {
  it('laisse tout voir à la direction', () => {
    for (const role of ['ADMIN', 'SUPER_ADMIN']) {
      expect(ids(scopeShipments(ALL, { role }))).toEqual(['s-cd', 's-cg', 's-cg-cd']);
    }
  });

  it('borne un administrateur pays à son seul pays', () => {
    const visible = scopeShipments(ALL, {
      role: 'COUNTRY_ADMIN',
      adminCountry: 'cd',
    });
    // Le colis CG→CD le concerne (il arrive chez lui), le colis CG→CG non.
    expect(ids(visible)).toEqual(['s-cd', 's-cg-cd']);
  });

  it('un admin pays sans pays renseigné retombe sur ses pays assignés', () => {
    const visible = scopeShipments(ALL, {
      role: 'COUNTRY_ADMIN',
      countries: ['CG'],
    });
    expect(ids(visible)).toEqual(['s-cg', 's-cg-cd']);
  });

  it('borne un responsable rattaché à son agence, colis entrants compris', () => {
    const visible = scopeShipments(ALL, { role: 'MANAGER', agencyId: 'a-fih' });
    expect(ids(visible)).toEqual(['s-cd', 's-cg-cd']);
  });

  it('applique la même règle aux responsables métier', () => {
    for (const role of [
      'LOGISTICS_MANAGER',
      'IMPORT_EXPORT_MANAGER',
      'DELIVERY_MANAGER',
      'FINANCE_MANAGER',
      'SALES_MANAGER',
      'WAREHOUSE_MANAGER',
    ]) {
      expect(ids(scopeShipments(ALL, { role, countries: ['CD'] }))).toEqual([
        's-cd',
        's-cg-cd',
      ]);
    }
  });

  it('ne donne au livreur que ses colis, et rien sans fiche', () => {
    const withCourier = shipment('s-mine', 'CG', 'CG', { courierId: 'u-1' });
    expect(
      scopeShipments([...ALL, withCourier], {
        role: 'COURIER',
        memberId: 'u-1',
      }).map((row) => row.id),
    ).toEqual(['s-mine']);
    expect(scopeShipments(ALL, { role: 'DRIVER', memberId: 'u-1' })).toEqual([]);
  });

  it('un agent sans agence ne voit que ce qu’il a saisi', () => {
    const mine = shipment('s-mine', 'CD', 'CD', { createdById: 'u-2' });
    expect(
      scopeShipments([...ALL, mine], { role: 'AGENT', memberId: 'u-2' }).map(
        (row) => row.id,
      ),
    ).toEqual(['s-mine']);
  });
});

const customer = (id: string) => ({ id });
const link = (
  senderId: string,
  recipientId: string,
  originCountry: string,
  destinationCountry: string,
  originAgencyId = 'a-bzv',
  destinationAgencyId: string | null = null,
) => ({
  senderId,
  recipientId,
  createdAt: new Date(),
  originCountry,
  destinationCountry,
  originAgencyId,
  destinationAgencyId,
});

const CUSTOMERS = [customer('c-cg'), customer('c-cd'), customer('c-shared')];
const SHIPMENTS = [
  link('c-cg', 'x', 'CG', 'CG'),
  link('c-cd', 'x', 'CD', 'CD', 'a-fih'),
  link('c-shared', 'x', 'CG', 'CD', 'a-bzv', 'a-fih'),
];

describe('scopeCustomers — périmètre des fiches clients', () => {
  it('laisse tout voir à la direction et au service client', () => {
    expect(ids(scopeCustomers(CUSTOMERS, SHIPMENTS, { role: 'ADMIN' }))).toEqual([
      'c-cd',
      'c-cg',
      'c-shared',
    ]);
    expect(
      ids(scopeCustomers(CUSTOMERS, SHIPMENTS, { role: 'CUSTOMER_SERVICE' })),
    ).toEqual(['c-cd', 'c-cg', 'c-shared']);
  });

  it('un admin pays ne voit que les clients liés à son pays', () => {
    expect(
      ids(
        scopeCustomers(CUSTOMERS, SHIPMENTS, {
          role: 'COUNTRY_ADMIN',
          adminCountry: 'CG',
        }),
      ),
    ).toEqual(['c-cg', 'c-shared']);
  });

  it('un agent ne voit que les clients de son agence', () => {
    expect(
      ids(
        scopeCustomers(CUSTOMERS, SHIPMENTS, {
          role: 'AGENT',
          agencyId: 'a-fih',
        }),
      ),
    ).toEqual(['c-cd', 'c-shared']);
  });

  it('sans pays ni agence, aucune fiche n’est exposée', () => {
    expect(
      scopeCustomers(CUSTOMERS, SHIPMENTS, { role: 'MANAGER' }),
    ).toEqual([]);
  });
});

describe('inAgencyScope — périmètre des agences', () => {
  const bzv = { id: 'a-bzv', country: 'CG' };
  const fih = { id: 'a-fih', country: 'CD' };

  it('un agent voit son agence et les sites de son pays, pas ceux du reste du réseau', () => {
    const actor = { role: 'AGENT', agencyId: 'a-fih', countries: ['CD'] };
    // FIH est son dépôt : toujours visible.
    expect(inAgencyScope(fih, actor)).toBe(true);
    // Brazzaville est dans un autre pays : hors de son service.
    expect(inAgencyScope(bzv, actor, { country: 'CD' })).toBe(false);
  });

  it('un agent sans pays connu ne voit que son agence', () => {
    const actor = { role: 'AGENT', agencyId: 'a-fih' };
    expect(inAgencyScope(fih, actor)).toBe(true);
    expect(inAgencyScope(bzv, actor)).toBe(false);
  });

  it('un responsable rattaché ne voit que son agence', () => {
    const actor = { role: 'MANAGER', agencyId: 'a-fih' };
    expect(inAgencyScope(bzv, actor)).toBe(false);
    expect(inAgencyScope(fih, actor)).toBe(true);
  });

  it('un admin pays ne voit que les agences de son pays', () => {
    const actor = { role: 'COUNTRY_ADMIN', adminCountry: 'CD' };
    expect(inAgencyScope(bzv, actor)).toBe(false);
    expect(inAgencyScope(fih, actor)).toBe(true);
  });

  it('un responsable sans rattachement ni pays ne voit rien', () => {
    expect(inAgencyScope(bzv, { role: 'MANAGER' })).toBe(false);
  });
});
