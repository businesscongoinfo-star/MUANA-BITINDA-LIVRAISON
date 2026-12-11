import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Logger } from '@nestjs/common';
import { ShippingRatesService } from './shipping-rates.service.js';
import { asFirestoreService, createFakeFirestore } from '../test/fake-firestore.js';

/**
 * Suppléments par catégorie de marchandise.
 *
 * Ces tests protègent la règle commerciale : un kilo de médicaments coûte plus
 * cher qu'un kilo de vêtements **à corridor identique**, le supplément se
 * calcule sur le fret réellement facturé (pas sur une base arbitraire) et il
 * ne s'applique que si la direction l'a laissé actif.
 */

/** Service branché sur le faux Firestore (magasin en mémoire). */
function service(): ShippingRatesService {
  return new ShippingRatesService(asFirestoreService(createFakeFirestore()));
}

async function seedRates(rates: ShippingRatesService) {
  await rates.save({
    fromCountry: 'CG',
    toCountry: 'CD',
    perKgCents: 1000, // 10,00 par kilo
    perM3Cents: 0,
    minimumCents: 0,
    minimumKg: 1,
    currency: 'USD',
  });
}

describe('suppléments par catégorie', () => {
  beforeEach(() => {
    // Le magasin en mémoire ne s'active qu'avec ce drapeau : sans lui, chaque
    // écriture part dans un bac à sable local différent de celui des lectures.
    process.env.MB_DATA_BACKEND = 'firestore';
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('applique le pourcentage de la catégorie sur le fret du corridor', async () => {
    const rates = service();
    await seedRates(rates);

    const plain = await rates.quote({ fromCountry: 'CG', toCountry: 'CD', weightKg: 10 });
    const medicines = await rates.quote({
      fromCountry: 'CG',
      toCountry: 'CD',
      weightKg: 10,
      category: 'MEDICINES',
    });

    // 10 kg × 10,00 = 100,00 (10 000 centimes) ; médicaments +25 % par défaut.
    expect(plain.totalCents).toBe(10_000);
    expect(medicines.breakdown?.baseCents).toBe(10_000);
    expect(medicines.breakdown?.categoryFeeCents).toBe(2_500);
    expect(medicines.totalCents).toBe(12_500);
  });

  it('classe une catégorie sans supplément au tarif standard', async () => {
    const rates = service();
    await seedRates(rates);

    const clothing = await rates.quote({
      fromCountry: 'CG',
      toCountry: 'CD',
      weightKg: 10,
      category: 'CLOTHING',
    });
    expect(clothing.breakdown?.categoryFeeCents).toBe(0);
    expect(clothing.totalCents).toBe(10_000);
  });

  it('accepte un supplément fixe au kilo, cumulable avec le pourcentage', async () => {
    const rates = service();
    await seedRates(rates);
    await rates.saveCategoryFees({
      COSMETICS: { percent: 10, perKgCents: 200, active: true, note: '' },
    });

    const quote = await rates.quote({
      fromCountry: 'CG',
      toCountry: 'CD',
      weightKg: 10,
      category: 'COSMETICS',
    });
    // 100,00 de fret → +10 % (10,00) + 2,00 × 10 kg (20,00) = 130,00.
    expect(quote.breakdown?.categoryFeeCents).toBe(3_000);
    expect(quote.totalCents).toBe(13_000);
  });

  it('ignore une catégorie désactivée', async () => {
    const rates = service();
    await seedRates(rates);
    await rates.saveCategoryFees({ MEDICINES: { percent: 50, active: false } });

    const quote = await rates.quote({
      fromCountry: 'CG',
      toCountry: 'CD',
      weightKg: 10,
      category: 'MEDICINES',
    });
    expect(quote.totalCents).toBe(10_000);
  });

  it('ne publie que les catégories réellement majorées', async () => {
    const rates = service();
    const published = await rates.publicCategoryFees();
    const codes = published.map((fee) => fee.code);
    expect(codes).toContain('MEDICINES');
    expect(codes).toContain('COSMETICS');
    expect(codes).not.toContain('CLOTHING');
  });
});
