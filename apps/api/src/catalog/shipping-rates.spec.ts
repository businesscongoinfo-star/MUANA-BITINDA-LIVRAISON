import { Logger } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ShippingRatesService } from './shipping-rates.service.js';
import { asFirestoreService, createFakeFirestore } from '../test/fake-firestore.js';

/**
 * Grille tarifaire : le prix d'un envoi ne doit plus dépendre de la saisie de
 * l'agent au guichet. Ces tests verrouillent la règle de priorité des
 * corridors, le minimum de facturation et le poids volumétrique.
 */
describe('ShippingRatesService', () => {
  let service: ShippingRatesService;

  beforeEach(() => {
    process.env.MB_DATA_BACKEND = 'firestore';
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    service = new ShippingRatesService(asFirestoreService(createFakeFirestore()));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('facture au poids avec un minimum de 1 kg', async () => {
    await service.save({
      fromCountry: 'CG',
      toCountry: 'CD',
      perKgCents: 1500, // 15,00 par kilo
      minimumKg: 1,
    });

    const quote = await service.quote({
      fromCountry: 'CG',
      toCountry: 'CD',
      weightKg: 0.2,
    });

    expect(quote.found).toBe(true);
    // 200 g : facturé au kilo plancher, pas au prorata.
    expect(quote.breakdown?.billableKg).toBe(1);
    expect(quote.totalCents).toBe(1500);
  });

  it('retient le plus défavorable du poids réel et du poids volumétrique', async () => {
    await service.save({ fromCountry: 'CG', toCountry: 'AE', perKgCents: 2000 });

    const quote = await service.quote({
      fromCountry: 'CG',
      toCountry: 'AE',
      weightKg: 2,
      volumeM3: 0.5, // 0,5 m³ ≈ 83,5 kg facturables
    });

    expect(quote.breakdown?.realKg).toBe(2);
    expect(quote.breakdown?.volumetricKg).toBeCloseTo(83.5);
    expect(quote.breakdown?.billableKg).toBeCloseTo(83.5);
  });

  it('applique le corridor le plus précis', async () => {
    await service.save({ fromCountry: '*', toCountry: '*', perKgCents: 5000 });
    await service.save({ fromCountry: 'CG', toCountry: '*', perKgCents: 3000 });
    await service.save({ fromCountry: 'CG', toCountry: 'FR', perKgCents: 4000 });

    const specific = await service.quote({
      fromCountry: 'CG',
      toCountry: 'FR',
      weightKg: 1,
    });
    const generic = await service.quote({
      fromCountry: 'CG',
      toCountry: 'BE',
      weightKg: 1,
    });
    const fallback = await service.quote({
      fromCountry: 'GA',
      toCountry: 'BE',
      weightKg: 1,
    });

    expect(specific.breakdown?.perKgCents).toBe(4000);
    expect(generic.breakdown?.perKgCents).toBe(3000);
    expect(fallback.breakdown?.corridor).toBe('tarif général');
  });

  it('respecte le minimum de facturation en valeur', async () => {
    await service.save({
      fromCountry: 'CG',
      toCountry: 'CD',
      perKgCents: 1000,
      minimumCents: 8000,
    });
    const quote = await service.quote({
      fromCountry: 'CG',
      toCountry: 'CD',
      weightKg: 2,
    });
    expect(quote.totalCents).toBe(8000);
  });

  it('ne trouve rien sans grille : le guichet garde la main', async () => {
    const quote = await service.quote({ fromCountry: 'CG', toCountry: 'JP', weightKg: 3 });
    expect(quote.found).toBe(false);
    expect(quote.breakdown).toBeNull();
  });

  it('refuse un tarif sans aucun prix', async () => {
    await expect(
      service.save({ fromCountry: 'CG', toCountry: 'CD', perKgCents: 0, perM3Cents: 0 }),
    ).rejects.toThrow(/au moins un prix/);
  });
});

/**
 * Le corridor se choisit dans une liste de pays. Un code saisi à la main était
 * tronqué à deux lettres puis accepté : le tarif apparaissait dans la grille et
 * ne s'appliquait à aucun colis.
 */
describe('ShippingRatesService — corridors refusés', () => {
  let service: ShippingRatesService;

  beforeEach(() => {
    process.env.MB_DATA_BACKEND = 'firestore';
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    service = new ShippingRatesService(asFirestoreService(createFakeFirestore()));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('refuse un code pays qui n’en est pas un', async () => {
    await expect(
      service.save({ fromCountry: 'France', toCountry: 'CD', perKgCents: 1000 }),
    ).rejects.toThrow(/liste/);
    await expect(
      service.save({ fromCountry: 'C0', toCountry: 'CD', perKgCents: 1000 }),
    ).rejects.toThrow(/liste/);
  });

  it('refuse un corridor qui part et arrive au même pays', async () => {
    await expect(
      service.save({ fromCountry: 'CG', toCountry: 'cg', perKgCents: 1000 }),
    ).rejects.toThrow(/différents/);
  });

  it('accepte un corridor précis et un corridor général', async () => {
    await expect(
      service.save({ fromCountry: 'cg', toCountry: 'cd', perKgCents: 1000 }),
    ).resolves.toMatchObject({ fromCountry: 'CG', toCountry: 'CD' });
    await expect(
      service.save({ fromCountry: '*', toCountry: '*', perKgCents: 500 }),
    ).resolves.toMatchObject({ fromCountry: '*', toCountry: '*' });
  });
});
