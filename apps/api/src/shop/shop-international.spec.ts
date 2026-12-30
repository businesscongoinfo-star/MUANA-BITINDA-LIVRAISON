import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { asFirestoreService, createFakeFirestore } from '../test/fake-firestore.js';
import { FxService } from '../payments/fx.service.js';
import { MonerailsService } from '../payments/monerails.service.js';
import { ShopVendorService, subscriptionTerms } from './shop-vendor.service.js';
import { ShopService } from './shop.service.js';

/** Payer dans sa devise un article vendu dans une autre, frais du pays compris. */

type Row = Record<string, unknown>;
const RATES = { XAF: 600, XOF: 600, NGN: 1500, CDF: 2800, EUR: 0.9 };

function build() {
  const firestore = asFirestoreService(createFakeFirestore()) as never;
  const sent: { path: string; body: Row }[] = [];
  const sessions = new Map<string, Row>();
  const collections = new Map<string, Row>();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, init?: RequestInit) => {
      const { pathname, host } = new URL(input);
      if (host === 'open.er-api.com') {
        return Response.json({ result: 'success', rates: { ...RATES, NGN: 1600 } });
      }
      if (pathname === '/v1/operators') return Response.json({ data: [] });
      const store = pathname.includes('/checkout/') ? sessions : collections;
      if (init?.method === 'POST') {
        const body = JSON.parse(String(init.body)) as Row;
        sent.push({ path: pathname, body });
        const id = `${store === sessions ? 'cs' : 'col'}-${store.size + 1}`;
        const row = {
          id,
          status: store === sessions ? 'open' : 'pending',
          url: `https://pay.test/${id}`,
          client_reference: body.client_reference,
        };
        store.set(id, row);
        return Response.json(row, { status: 201 });
      }
      return Response.json(store.get(pathname.split('/').pop()!));
    }),
  );
  const fx = new FxService(firestore);
  const monerails = new MonerailsService();
  const vendors = new ShopVendorService(firestore, {} as never, undefined, monerails, fx);
  const shop = new ShopService(firestore, vendors, undefined, monerails, undefined, fx);
  const country = (code: string, over: Row = {}) => ({
    code,
    active: true,
    feeBps: 0,
    feeFixed: 0,
    conversionBps: 0,
    ...over,
  });
  const article = (over: Row = {}) =>
    shop.createProduct({
      name: 'Pagne',
      priceCents: 1_500_000, // 15 000 NGN
      currency: 'NGN',
      stock: 3,
      published: true,
      ...over,
    } as never);
  const order = (productId: string, over: Row = {}) =>
    shop.createOrder({
      fullName: 'Sarah Ilunga',
      phone: '+242 06 000 00 21',
      paymentMethod: 'ONLINE',
      paymentPhone: '06 000 00 21',
      lines: [{ productId, quantity: 1 }],
      ...over,
    } as never);
  return { fx, vendors, shop, sent, sessions, country, article, order };
}

beforeEach(() => vi.stubEnv('MONERAIL_KEY', 'mr_test_x'));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe('Paiement international', () => {
  it('sans réglage : le Congo seul, sans frais, et aucune conversion inventée', async () => {
    const { fx } = build();
    expect(await fx.offer()).toEqual({
      countries: [{ code: 'CG', currency: 'XAF' }],
      convertible: ['USD'],
    });
    expect(await fx.quote(3_400_000, 'XAF', 'CG')).toMatchObject({ amount: 34_000, fee: 0 });
    await expect(fx.quote(100_000, 'NGN', 'CG')).rejects.toThrow('conversion');
    await expect(fx.quote(100_000, 'XAF', 'CM')).rejects.toThrow('ouvert');
  });

  it('convertit, ajoute marge et frais du pays, arrondit au franc supérieur', async () => {
    const { fx, country } = build();
    await fx.update(
      {
        rates: RATES,
        countries: [country('CG', { feeBps: 150, feeFixed: 100, conversionBps: 200 })],
      },
      'chef',
    );
    // 15 000 NGN × 600/1500 = 6 000, +2 % = 6 120, +1,5 % = 6 211,8, +100.
    expect(await fx.quote(1_500_000, 'NGN', 'CG')).toMatchObject({
      currency: 'XAF',
      base: 6_120,
      fee: 192,
      amount: 6_312,
    });
    // Même devise : pas de marge de change.
    expect(await fx.quote(1_000_000, 'XAF', 'CG')).toMatchObject({ base: 10_000, amount: 10_250 });
  });

  it('refuse un taux nul ou négatif', async () => {
    const { fx } = build();
    await expect(fx.update({ rates: { NGN: 0 } }, 'chef')).rejects.toThrow('Taux');
  });

  it('taux automatiques : relus quand ils datent', async () => {
    const { fx, country } = build();
    await fx.update({ autoRates: true, countries: [country('CG')] }, 'chef');
    expect(await fx.quote(1_600_000, 'NGN', 'CG')).toMatchObject({ amount: 6_000 });
  });

  it('Congo → Nigeria : le client paie en francs, le vendeur est crédité en nairas', async () => {
    const { fx, shop, sent, article, order } = build();
    await fx.update({ rates: RATES }, 'chef');
    const item = await article();
    const placed = await order(item.id, { paymentAmount: 6_000 });
    expect(sent[0]).toMatchObject({
      path: '/v1/collections',
      body: { amount: 6_000, currency: 'XAF', country: 'CG' },
    });
    expect(placed).toMatchObject({
      currency: 'NGN',
      totalCents: 1_500_000,
      payment: { currency: 'XAF', amount: 6_000, url: null },
    });
    expect((await shop.getOrder(placed.id!)).payment).toMatchObject({ rate: 0.4 });
  });

  it('refuse si le montant affiché n’est plus le bon, sans rien demander ni réserver', async () => {
    const { fx, shop, sent, article, order } = build();
    await fx.update({ rates: RATES }, 'chef');
    const item = await article();
    await expect(order(item.id, { paymentAmount: 5_000 })).rejects.toThrow('changer');
    expect(sent).toHaveLength(0);
    expect((await shop.listProducts())[0].stock).toBe(3);
  });

  it('autre pays : page de paiement ; un essai refusé n’annule pas, la clôture oui', async () => {
    const { fx, shop, sent, sessions, country, article, order } = build();
    await fx.update({ rates: RATES, countries: [country('CD')] }, 'chef');
    const item = await article();
    const placed = await order(item.id, { paymentCountry: 'CD', paymentPhone: undefined });
    expect(placed.payment?.url).toBe('https://pay.test/cs-1');
    // 15 000 NGN × 2800/1500 = 28 000 CDF, envoyés en centièmes.
    expect(sent[0].body).toMatchObject({ amount: 2_800_000, currency: 'CDF', countries: ['CD'] });

    await shop.applyPaymentOutcome(placed.reference, 'col-essai', 'FAILED');
    expect((await shop.getOrder(placed.id!)).paymentStatus).toBe('PENDING');

    sessions.get('cs-1')!.status = 'expired';
    expect(await shop.orderPaymentStatus(placed.reference, '0021')).toEqual({
      paymentStatus: 'EXPIRED',
    });
    expect((await shop.listProducts())[0].stock).toBe(3);

    // Payé juste après l'expiration : l'argent est là, la commande le dit.
    await shop.applyPaymentOutcome(placed.reference, 'cs-1', 'PAID');
    const late = await shop.getOrder(placed.id!);
    expect(late.paymentStatus).toBe('PAID');
    expect(late.internalNote).toContain('après expiration');
  });

  it('rend le stock des pages de paiement abandonnées', async () => {
    const { fx, shop, sessions, country, article, order } = build();
    await fx.update({ rates: RATES, countries: [country('CM')] }, 'chef');
    const item = await article();
    await order(item.id, { paymentCountry: 'CM' });
    sessions.get('cs-1')!.status = 'expired';
    expect(await shop.sweepPayments()).toBe(0);
    vi.useFakeTimers({ now: Date.now() + 2 * 3_600_000, toFake: ['Date'] });
    expect(await shop.sweepPayments()).toBe(1);
    expect((await shop.listProducts())[0].stock).toBe(3);
  });
});

describe('Abonnement mensuel', () => {
  const config = {
    amountCents: 1_000_000,
    currency: 'XAF',
    instructions: '',
    active: true,
    enforce: true,
    trialDays: 30,
    graceDays: 5,
    since: '2026-06-01',
  };

  it('essai depuis l’activation, puis délai, puis fermeture', () => {
    const vendor = { createdAt: new Date('2025-01-01'), subscription: undefined };
    expect(subscriptionTerms(vendor, config, '2026-07-01')).toMatchObject({
      trial: true,
      dueOn: '2026-07-01',
      blocked: false,
    });
    expect(subscriptionTerms(vendor, config, '2026-07-06').blocked).toBe(false);
    expect(subscriptionTerms(vendor, config, '2026-07-07').blocked).toBe(true);
    expect(subscriptionTerms(vendor, { ...config, enforce: false }, '2026-12-01').blocked).toBe(false);
    const paid = { ...vendor, subscription: { paidUntil: '2026-08-01' } };
    expect(subscriptionTerms(paid, config, '2026-07-07')).toMatchObject({ blocked: false, trial: false });
  });

  it('ferme la vitrine impayée, refuse ses commandes, rouvre au paiement', async () => {
    const { vendors, shop, article } = build();
    const created = await vendors.apply('uid-1', 'a@exemple.cg', { name: 'Maison', slug: 'maison' });
    const vendor = await vendors.review(created.id, 'chef', { status: 'ACTIVE' });
    const item = await article({ currency: 'XAF', priceCents: 100_000, vendorId: vendor.id });
    await vendors.updateSubscriptionConfig({ ...config, trialDays: 0, graceDays: 0 });
    expect(await vendors.publicVendors()).toHaveLength(1);

    vi.useFakeTimers({ now: Date.now() + 3 * 86_400_000, toFake: ['Date'] });
    expect(await vendors.publicVendors()).toHaveLength(0);
    expect(await shop.publicProducts()).toHaveLength(0);
    await expect(
      shop.createOrder({
        fullName: 'Sarah',
        phone: '06 000 00 21',
        lines: [{ productId: item.id, quantity: 1 }],
      } as never),
    ).rejects.toThrow('plus en vente');
    expect(await vendors.remindSubscriptions()).toBe(1);
    expect(await vendors.remindSubscriptions()).toBe(0);

    await vendors.validateSubscriptionPayment(vendor.id, 'validate', 'VIR-9');
    expect(await vendors.publicVendors()).toHaveLength(1);
  });

  it('se paie depuis un autre pays, dans sa devise', async () => {
    const { fx, vendors, sent, sessions, country } = build();
    await vendors.apply('uid-1', 'a@exemple.cg', { name: 'Maison', slug: 'maison' });
    await fx.update({ rates: RATES, countries: [country('CD')] }, 'chef');
    await vendors.updateSubscriptionConfig({ ...config, currency: 'USD', amountCents: 1_000 });
    const asked = await vendors.paySubscriptionOnline('uid-1', '', 'CD');
    expect(asked.url).toBe('https://pay.test/cs-1');
    expect(sent[0].body).toMatchObject({ amount: 2_800_000, currency: 'CDF' });
    expect((await vendors.subscriptionForOwner('uid-1')).pending?.url).toBe('https://pay.test/cs-1');
    // Webhook perdu : la page du vendeur relit le paiement elle-même.
    sessions.get('cs-1')!.status = 'complete';
    expect((await vendors.subscriptionForOwner('uid-1')).status).toBe('current');
  });
});
