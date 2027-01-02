import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it, vi } from 'vitest';
import { asFirestoreService, createFakeFirestore } from '../test/fake-firestore.js';
import { ShopSettingsService } from './shop-settings.service.js';
import { ShopVendorService } from './shop-vendor.service.js';
import { UpdateVendorDto, UpdateVendorMemberDto } from './shop.dto.js';
import { ShopService } from './shop.service.js';

/**
 * Argent, stock et cloisonnement : les défauts trouvés à l'audit de la boutique.
 * Chaque test échoue sur le code d'avant la correction.
 */

function build() {
  const fake = createFakeFirestore();
  const firestore = asFirestoreService(fake) as never;
  let calls = 0;
  const monerails = {
    configured: true,
    accepting: true,
    createCollection: vi.fn(async () => ({
      id: `col-${(calls += 1)}`,
      status: 'pending',
      message: null,
      ussdCode: null,
    })),
  };
  const getCollection = vi.fn(async (id: string) => ({
    id,
    status: 'pending',
    clientReference: null,
    message: null,
    ussdCode: null,
  }));
  Object.assign(monerails, { getCollection });
  const accounts = { createAccount: async () => ({ uid: 'u', created: true }) } as never;
  const vendors = new ShopVendorService(firestore, accounts, undefined, monerails as never);
  const settings = new ShopSettingsService(firestore);
  const shop = new ShopService(firestore, vendors, undefined, monerails as never, settings);

  const shopFor = async (slug: string) => {
    const created = await vendors.apply(`uid-${slug}`, `${slug}@exemple.cd`, { name: slug, slug });
    return vendors.review(created.id, 'admin', { status: 'ACTIVE' });
  };
  const article = (over: Record<string, unknown> = {}) =>
    shop.createProduct({
      name: 'Café',
      priceCents: 100_000,
      currency: 'XAF',
      stock: 5,
      published: true,
      ...over,
    });
  const stockOf = async (id: string) =>
    (await shop.listProducts()).find((item) => item.id === id)?.stock;
  return { fake, getCollection, monerails, vendors, settings, shop, shopFor, article, stockOf };
}

const client = { fullName: 'Sarah Ilunga', phone: '+242 06 000 00 21' };
const one = (productId: string, quantity = 1) => [{ productId, quantity }];

describe('boutique — stock', () => {
  it('n’accepte qu’un client pour le dernier exemplaire', async () => {
    const { shop, article, stockOf } = build();
    const item = await article({ stock: 1 });
    const results = await Promise.allSettled([
      shop.createOrder({ ...client, lines: one(item.id) }),
      shop.createOrder({ ...client, lines: one(item.id) }),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(await stockOf(item.id)).toBe(0);
  });

  it('cumule un article répété sur deux lignes', async () => {
    const { shop, article, stockOf } = build();
    const item = await article({ stock: 3 });
    await expect(
      shop.createOrder({ ...client, lines: [...one(item.id, 2), ...one(item.id, 2)] }),
    ).rejects.toThrow(/ne reste que 3/);
    expect(await stockOf(item.id)).toBe(3);
  });

  it('rend le stock une seule fois à l’annulation, le reprend à la réouverture', async () => {
    const { shop, article, stockOf } = build();
    const item = await article();
    const order = await shop.createOrder({ ...client, lines: one(item.id, 2) });
    expect(await stockOf(item.id)).toBe(3);
    await shop.updateOrder(order.id!, { status: 'CANCELLED' });
    await shop.updateOrder(order.id!, { status: 'CANCELLED' });
    expect(await stockOf(item.id)).toBe(5);
    await shop.updateOrder(order.id!, { status: 'CONFIRMED' });
    expect(await stockOf(item.id)).toBe(3);
  });

  it('rend le stock quand le paiement échoue', async () => {
    const { shop, article, stockOf } = build();
    const item = await article();
    const order = await shop.createOrder({
      ...client,
      lines: one(item.id, 2),
      paymentMethod: 'ONLINE',
      paymentPhone: '060000021',
    });
    await shop.applyPaymentOutcome(order.reference, 'col-1', 'FAILED');
    await shop.applyPaymentOutcome(order.reference, 'col-1', 'FAILED');
    expect(await stockOf(item.id)).toBe(5);
  });

  it('retrouve un paiement reçu même si le webhook ne passe jamais', async () => {
    const { shop, article, getCollection } = build();
    const item = await article();
    const order = await shop.createOrder({
      ...client,
      lines: one(item.id),
      paymentMethod: 'ONLINE',
      paymentPhone: '060000021',
    });
    getCollection.mockResolvedValueOnce({
      id: 'col-1',
      status: 'succeeded',
      clientReference: null,
      message: null,
      ussdCode: null,
    });
    const read = () => shop.orderPaymentStatus(order.reference, client.phone);
    expect(await read()).toEqual({ paymentStatus: 'PAID' });
    expect(await read()).toEqual({ paymentStatus: 'PAID' });
    expect(getCollection).toHaveBeenCalledTimes(1);
  });

  it('ne laisse ni commande ni stock retenu si la passerelle refuse', async () => {
    const { shop, article, stockOf, monerails } = build();
    const item = await article();
    monerails.createCollection.mockRejectedValueOnce(new Error('numéro refusé'));
    await expect(
      shop.createOrder({
        ...client,
        lines: one(item.id),
        paymentMethod: 'ONLINE',
        paymentPhone: '060000021',
      }),
    ).rejects.toThrow('numéro refusé');
    expect((await shop.listOrders()).data).toHaveLength(0);
    expect(await stockOf(item.id)).toBe(5);
  });
});

describe('boutique — références et doublons', () => {
  it('donne une référence différente à deux clients simultanés', async () => {
    const { shop, article } = build();
    const item = await article({ stock: null });
    const orders = await Promise.all(
      Array.from({ length: 5 }, () => shop.createOrder({ ...client, lines: one(item.id) })),
    );
    expect(new Set(orders.map((order) => order.reference)).size).toBe(5);
  });

  it('reprend après la plus grande référence existante, même s’il y a des trous', async () => {
    const { shop, article, fake } = build();
    const year = new Date().getFullYear();
    await fake
      .collection('shop_orders')
      .doc('ancienne')
      .set({ reference: `CMD-${year}-000041`, lines: [] });
    const item = await article();
    const order = await shop.createOrder({ ...client, lines: one(item.id) });
    expect(order.reference).toBe(`CMD-${year}-000042`);
  });

  it('ne crée qu’une commande pour deux envois simultanés de la même clé', async () => {
    const { shop, article, stockOf } = build();
    const item = await article();
    const send = () => shop.createOrder({ ...client, lines: one(item.id), clientKey: 'cle-1' });
    const [a, b] = await Promise.all([send(), send()]);
    expect(a.reference).toBe(b.reference);
    expect((await shop.listOrders()).data).toHaveLength(1);
    expect(await stockOf(item.id)).toBe(4);
  });
});

describe('boutique — livraison et fermeture', () => {
  it('facture la livraison à domicile, jamais le retrait, et l’offre au seuil', async () => {
    const { shop, settings, article } = build();
    await settings.update({
      defaultCurrency: 'XAF',
      deliveryFeeCents: 200_000,
      freeDeliveryFromCents: 300_000,
    });
    const item = await article({ stock: null });
    const home = { ...client, address: '12 rue des Palmiers' };

    expect(await shop.createOrder({ ...home, lines: one(item.id) })).toMatchObject({
      deliveryCents: 200_000,
      totalCents: 300_000,
    });
    expect(await shop.createOrder({ ...client, lines: one(item.id) })).toMatchObject({
      deliveryCents: 0,
      totalCents: 100_000,
    });
    expect(await shop.createOrder({ ...home, lines: one(item.id, 3) })).toMatchObject({
      deliveryCents: 0,
      totalCents: 300_000,
    });
  });

  it('n’applique pas un tarif fixé dans une autre devise', async () => {
    const { shop, settings, article } = build();
    await settings.update({ defaultCurrency: 'USD', deliveryFeeCents: 500 });
    const item = await article();
    const order = await shop.createOrder({ ...client, address: 'rue 1', lines: one(item.id) });
    expect(order.deliveryCents).toBe(0);
  });

  it('attribue toute la livraison au seul vendeur de la commande', async () => {
    const { shop, settings, article, shopFor } = build();
    await settings.update({ defaultCurrency: 'XAF', deliveryFeeCents: 200_000 });
    const vendor = await shopFor('cafe');
    const item = await article({ vendorId: vendor.id });
    const order = await shop.createOrder({ ...client, address: 'rue 1', lines: one(item.id) });
    expect((await shop.vendorOrderDetail(vendor.id, order.id!)).deliveryCents).toBe(200_000);
  });

  it('refuse les commandes quand la boutique est fermée', async () => {
    const { shop, settings, article } = build();
    const item = await article();
    await settings.update({ enabled: false });
    await expect(shop.createOrder({ ...client, lines: one(item.id) })).rejects.toThrow(/fermée/);
  });
});

describe('boutique — chiffres et visibilité du vendeur', () => {
  it('ne compte ni les impayées ni les annulées, et cache les impayées', async () => {
    const { shop, article, shopFor } = build();
    const vendor = await shopFor('cafe');
    const item = await article({ vendorId: vendor.id, stock: null });
    await shop.createOrder({ ...client, lines: one(item.id) });
    const cancelled = await shop.createOrder({ ...client, lines: one(item.id) });
    await shop.updateOrder(cancelled.id!, { status: 'CANCELLED' });
    const unpaid = await shop.createOrder({
      ...client,
      lines: one(item.id),
      paymentMethod: 'ONLINE',
      paymentPhone: '060000021',
    });

    expect(await shop.vendorStats(vendor.id, 'XAF')).toMatchObject({
      orders: 1,
      pending: 1,
      salesCents: 100_000,
    });
    expect((await shop.stats()).vendorSalesCents).toBe(100_000);
    expect((await shop.vendorClients(vendor.id, 'XAF'))[0]).toMatchObject({
      orders: 1,
      spentCents: 100_000,
    });
    await expect(shop.vendorOrderDetail(vendor.id, unpaid.id!)).rejects.toThrow(/introuvable/);
    await expect(shop.setVendorStatus(vendor.id, cancelled.id!, 'READY')).rejects.toThrow(
      /annulée/,
    );
  });

  it('ne montre pas la commission au client', async () => {
    const { shop, article, shopFor } = build();
    const vendor = await shopFor('cafe');
    const item = await article({ vendorId: vendor.id });
    const order = await shop.createOrder({ ...client, lines: one(item.id) });
    expect(order.lines[0]).not.toHaveProperty('commissionCents');
  });
});

describe('boutique — articles', () => {
  it('modifie la catégorie de marchandise et refuse une fausse promotion', async () => {
    const { shop, article } = build();
    const item = await article({ compareAtCents: 150_000 });
    expect((await shop.updateProduct(item.id, { cargoCategory: 'COSMETICS' })).cargoCategory).toBe(
      'COSMETICS',
    );
    await expect(shop.updateProduct(item.id, { compareAtCents: 90_000 })).rejects.toThrow(/barré/);
    // Le prix rejoint l'ancien prix barré : la promotion s'éteint d'elle-même.
    expect((await shop.updateProduct(item.id, { priceCents: 150_000 })).compareAtCents).toBeNull();
  });

  it('annonce le prix habituel et le prix remisé dans le flux', async () => {
    const { shop, article } = build();
    await article({ compareAtCents: 150_000 });
    const [entry] = await shop.productFeed('https://exemple.cg');
    expect(entry).toMatchObject({ price: '1500.00 XAF', salePrice: '1000.00 XAF' });
  });
});

describe('abonnement — Mobile Money', () => {
  async function subscribed() {
    const kit = build();
    const vendor = await kit.shopFor('cafe');
    await kit.vendors.updateSubscriptionConfig({ amountCents: 500_000, currency: 'XAF', active: true });
    const view = () => kit.vendors.subscriptionForOwner('uid-cafe');
    return { ...kit, vendor, view };
  }

  it('ne crédite qu’un mois quand le webhook est rejoué', async () => {
    const { vendors, vendor, view } = await subscribed();
    await vendors.paySubscriptionOnline('uid-cafe', '060000021');
    await vendors.applySubscriptionOutcome(vendor.id, 'col-1', 'PAID');
    const first = await view();
    expect(first).toMatchObject({ status: 'current', pending: undefined });
    await vendors.applySubscriptionOutcome(vendor.id, 'col-1', 'PAID');
    expect((await view()).paidUntil).toBe(first.paidUntil);
  });

  it('reconnaît un paiement validé après une relance ou un dépôt manuel', async () => {
    const { vendors, vendor, view } = await subscribed();
    await vendors.paySubscriptionOnline('uid-cafe', '060000021');
    await vendors.submitSubscriptionPayment('uid-cafe', 'VIR-1');
    await vendors.applySubscriptionOutcome(vendor.id, 'col-1', 'PAID');
    const after = await view();
    expect(after.paidUntil).toBeTruthy();
    // Le virement déposé reste à examiner par la direction.
    expect(after.pending?.reference).toBe('VIR-1');
  });
});

describe('espace vendeur — cloisonnement et formulaires', () => {
  it('ne laisse pas déplacer un membre vers la boutique d’un autre', async () => {
    const { vendors, shopFor } = build();
    const mine = await shopFor('cafe');
    const other = await shopFor('autre');
    const member = await vendors.addMember(mine.id, { memberId: 'm1', memberUid: 'uid-m1' });
    await vendors.updateMember(mine.id, member.id, { vendorId: other.id, note: 'x' } as never);
    expect(await vendors.listMembers(other.id)).toHaveLength(0);

    const errors = await validate(plainToInstance(UpdateVendorMemberDto, { vendorId: other.id }), {
      whitelist: true,
      forbidNonWhitelisted: true,
    });
    expect(errors).toHaveLength(1);
  });

  it('ouvre le back-office au membre rattaché par e-mail', async () => {
    const { vendors, shopFor } = build();
    const mine = await shopFor('cafe');
    await vendors.addMember(mine.id, { memberId: 'm1', memberUid: 'uid-m1' });
    expect((await vendors.access('uid-m1')).vendor.id).toBe(mine.id);
  });

  it('accepte les champs vidés du formulaire de réglages', async () => {
    const check = (value: object) => validate(plainToInstance(UpdateVendorDto, value));
    expect(await check({ email: '', accentColor: '', pickupInfo: 'x'.repeat(400) })).toHaveLength(0);
    expect(await check({ email: 'pas-un-email' })).toHaveLength(1);
    expect(await check({ accentColor: 'rouge' })).toHaveLength(1);
  });

  it('ne doit au vendeur que ses ventes encaissées en ligne et livrées, commission déduite', async () => {
    const { shop, shopFor, article } = build();
    const vendor = await shopFor('kongo');
    const item = await article({ vendorId: vendor.id, stock: 20 });
    const order = (clientKey: string, online: boolean) =>
      shop.createOrder({
        ...client,
        clientKey,
        lines: one(item.id, 2),
        ...(online ? { paymentMethod: 'ONLINE', paymentPhone: '06 555 22 11' } : {}),
      } as never);
    const paid = await order('cle-payee-1', true);
    const cash = await order('cle-retrait', false);
    await order('cle-attente', true);
    await shop.applyPaymentOutcome(paid.reference, 'col-1', 'PAID');
    await shop.updateOrder(cash.id!, { status: 'DELIVERED' });
    expect(await shop.vendorEarnings(vendor.id)).toEqual({ XAF: { available: 0, pending: 1_900 } });
    await shop.updateOrder(paid.id!, { status: 'DELIVERED' });
    expect(await shop.vendorEarnings(vendor.id)).toEqual({ XAF: { available: 1_900, pending: 0 } });
    await shop.updateOrder(paid.id!, { status: 'CANCELLED' });
    expect(await shop.vendorEarnings(vendor.id)).toEqual({});
  });
});

describe('boutique — suppression par la direction', () => {
  it('efface une boutique sans commande avec ses articles, sinon demande de la suspendre', async () => {
    const { shop, shopFor, article, vendors } = build();
    const empty = await shopFor('vide');
    await article({ vendorId: empty.id });
    expect(await shop.deleteVendor(empty.id)).toEqual({ deleted: true, name: 'vide', products: 1 });
    await expect(vendors.get(empty.id)).rejects.toThrow();

    const busy = await shopFor('kongo');
    const item = await article({ vendorId: busy.id });
    await shop.createOrder({ ...client, clientKey: 'cle-suppr', lines: one(item.id, 1) } as never);
    await expect(shop.deleteVendor(busy.id)).rejects.toThrow('Suspendez la boutique');
    expect((await vendors.get(busy.id)).name).toBe('kongo');
  });
});
