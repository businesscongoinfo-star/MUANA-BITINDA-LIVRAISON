import { Logger } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CustomersService, localeForCountry } from './customers.service.js';
import { asFirestoreService, createFakeFirestore } from '../test/fake-firestore.js';

/**
 * Pays du client : ce n'est pas un champ décoratif.
 *
 * Il détermine la **langue** des avis de dépôt et de reçu, et l'indicatif du
 * numéro de téléphone. Deux clients homonymes de deux pays voisins étaient
 * indiscernables au téléphone sans lui.
 */
describe('CustomersService — pays et langue du client', () => {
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

  it('déduit la langue du pays quand le guichet ne la précise pas', () => {
    expect(localeForCountry('AO')).toBe('pt');
    expect(localeForCountry('NG')).toBe('en');
    expect(localeForCountry('CG')).toBe('fr');
    expect(localeForCountry(null)).toBe('fr');
    // Pays hors des trois langues du site : on écrit en français.
    expect(localeForCountry('JP')).toBe('fr');
  });

  it('enregistre le pays en majuscules et la langue correspondante', async () => {
    const created = await customers.create({
      fullName: 'Ana Silva',
      phone: '+244 923 000 111',
      country: 'ao',
    });

    expect(created).toMatchObject({ country: 'AO', preferredLocale: 'pt' });
  });

  it('respecte une langue choisie explicitement', async () => {
    const created = await customers.create({
      fullName: 'Jean Kaya',
      phone: '+242 06 000 0000',
      country: 'CG',
      preferredLocale: 'en',
    });
    expect(created).toMatchObject({ country: 'CG', preferredLocale: 'en' });
  });

  it('met la langue à jour quand le pays change sans langue précisée', async () => {
    const created = await customers.create({
      fullName: 'Ana Silva',
      phone: '+244 923 000 111',
      country: 'AO',
    });

    const moved = await customers.update(created.id, { country: 'CD' });
    expect(moved).toMatchObject({ country: 'CD', preferredLocale: 'fr' });
  });

  it('filtre la liste par pays', async () => {
    await customers.create({ fullName: 'Ana Silva', phone: '+244 923 000 111', country: 'AO' });
    await customers.create({ fullName: 'Jean Kaya', phone: '+242 06 000 0000', country: 'CG' });

    const page = await customers.findAll({ country: 'ao', page: 1, pageSize: 10 } as never);
    expect(page.data).toHaveLength(1);
    expect(page.data[0].fullName).toBe('Ana Silva');
  });
});
