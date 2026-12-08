import { BadRequestException } from '@nestjs/common';
import { beforeEach, describe, expect, it } from 'vitest';
import { NetworkService } from './network.service.js';
import { asFirestoreService, createFakeFirestore } from '../test/fake-firestore.js';

/**
 * Réseau international.
 *
 * Deux choses sont vérifiées ici :
 *
 * 1. le comportement (pays → ville → site → zone), y compris la ville ajoutée
 *    automatiquement au référentiel ;
 * 2. la **compatibilité ascendante** : une agence créée avant ce module (sans
 *    `type`, sans responsable) doit rester lisible et apparaître comme une
 *    agence, jamais disparaître de la liste.
 */
function mount() {
  const fake = createFakeFirestore({
    agencies: [
      {
        id: 'a-bzv',
        code: 'BZV',
        name: 'Agence Brazzaville',
        country: 'CG',
        city: 'Brazzaville',
        address: 'Avenue de la Paix',
        phone: '+242 06 000 00 01',
        isActive: true,
      },
      // Agence historique : aucun champ du nouveau module.
      {
        id: 'a-old',
        code: 'OLD',
        name: 'Ancienne agence',
        country: 'CG',
        city: 'Dolisie',
        address: null,
        phone: null,
        isActive: true,
      },
    ] as never,
    users: [
      {
        id: 'u-mgr',
        email: 'chef@example.com',
        fullName: 'Chef BZV',
        role: 'MANAGER',
        agencyId: 'a-bzv',
      },
      { id: 'u-agent', email: 'agent@example.com', fullName: 'Agent', role: 'AGENT', agencyId: 'a-bzv' },
    ] as never,
    countries: [
      { id: 'c-cg', code: 'CG', name: 'Congo-Brazzaville', isActive: true },
      { id: 'c-tg', code: 'TG', name: 'Togo', isActive: true },
    ] as never,
    cities: [] as never,
    zones: [] as never,
  });

  return { fake, service: new NetworkService(asFirestoreService(fake)) };
}

describe('NetworkService — réseau international', () => {
  beforeEach(() => {
    process.env.MB_DATA_BACKEND = 'firestore';
  });

  it('lit les agences historiques comme des agences du réseau', async () => {
    const { service } = mount();
    const sites = await service.listSites();

    expect(sites.map((site) => site.code).sort()).toEqual(['BZV', 'OLD']);
    for (const site of sites) expect(site.type).toBe('AGENCY');
  });

  it('rattache le responsable d’agence mais pas les agents', async () => {
    const { service } = mount();
    const sites = await service.listSites();
    const bzv = sites.find((site) => site.code === 'BZV')!;

    expect(bzv.managers?.map((manager) => manager.fullName)).toEqual(['Chef BZV']);
  });

  it('compte les agences sans responsable dans la synthèse', async () => {
    const { service } = mount();
    const overview = await service.overview();

    expect(overview.countries.total).toBe(2);
    expect(overview.sites.total).toBe(2);
    expect(overview.sites.byType.AGENCY).toBe(2);
    expect(overview.agenciesWithoutManager).toBe(1);
  });

  it('ouvre un pays, une ville, un site, puis ajoute la ville au référentiel', async () => {
    const { service } = mount();

    // Le Togo n'est pas encore ouvert dans ce jeu de données.
    await service.updateCountry('c-tg', { isActive: false });
    await service.createCountry({ code: 'SN', name: 'Sénégal', currency: 'xof' });
    const site = await service.createSite({
      code: 'lom',
      name: 'Bureau de Lomé',
      type: 'OFFICE',
      country: 'SN',
      city: 'Dakar',
    });

    expect(site.code).toBe('LOM');
    expect(site.type).toBe('OFFICE');

    const cities = await service.listCities({ country: 'SN' });
    expect(cities.map((city) => city.name)).toContain('Dakar');

    const sites = await service.listSites({ country: 'SN' });
    expect(sites).toHaveLength(1);
  });

  it('refuse un site dont le pays n’est pas ouvert', async () => {
    const { service } = mount();

    await expect(
      service.createSite({
        code: 'XXX',
        name: 'Site hors réseau',
        type: 'OFFICE',
        country: 'ZZ',
        city: 'Inconnue',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('refuse un code pays invalide et un doublon de code site', async () => {
    const { service } = mount();

    await expect(
      service.createCountry({ code: 'Congo', name: 'Congo' } as never),
    ).rejects.toBeInstanceOf(BadRequestException);

    await expect(
      service.createSite({
        code: 'BZV',
        name: 'Doublon',
        type: 'AGENCY',
        country: 'CG',
        city: 'Brazzaville',
      }),
    ).rejects.toThrow(/déjà utilisé/);
  });

  it('filtre les sites par type, pays et recherche', async () => {
    const { service } = mount();
    await service.createSite({
      code: 'WH1',
      name: 'Entrepôt de Brazzaville',
      type: 'WAREHOUSE',
      country: 'CG',
      city: 'Brazzaville',
    });

    expect((await service.listSites({ type: 'WAREHOUSE' })).map((s) => s.code)).toEqual([
      'WH1',
    ]);
    expect((await service.listSites({ country: 'CG' })).length).toBe(3);
    expect((await service.listSites({ search: 'dolisie' })).map((s) => s.code)).toEqual([
      'OLD',
    ]);
  });
});
