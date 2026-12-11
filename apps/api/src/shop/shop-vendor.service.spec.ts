import { describe, expect, it } from 'vitest';
import { ShopService } from './shop.service.js';
import {
  DEFAULT_COMMISSION_BPS,
  ShopVendorService,
  commissionOf,
  normaliseSlug,
} from './shop-vendor.service.js';
import { asFirestoreService, createFakeFirestore } from '../test/fake-firestore.js';

/**
 * Place de marché : ce qui est promis au fournisseur et à l'opérateur.
 *
 * Quatre règles vérifiées ici, celles qui coûtent cher si elles cèdent :
 *  - un article d'une boutique **non validée** n'est pas en vente ;
 *  - la commission est figée à l'achat, en centimes entiers ;
 *  - un fournisseur ne voit du client que le nom et le téléphone ;
 *  - il ne touche que sa boutique, jamais le catalogue d'un autre.
 */

function build() {
  const fake = createFakeFirestore();
  const firestore = asFirestoreService(fake) as never;
  const vendors = new ShopVendorService(firestore);
  const shop = new ShopService(firestore, vendors);
  return { shop, vendors, fake };
}

const application = {
  name: 'Monsieur Café',
  slug: 'Monsieur Café',
  city: 'Brazzaville',
  country: 'CG',
};

async function activeVendor(slug = 'monsieur-cafe', commissionBps = 500) {
  const { shop, vendors } = build();
  const created = await vendors.apply(`uid-${slug}`, `${slug}@exemple.cd`, {
    ...application,
    slug,
  });
  const active = await vendors.review(created.id, 'admin@exemple.cd', {
    status: 'ACTIVE',
    commissionBps,
  });
  return { shop, vendors, vendor: active };
}

/** Une boutique validée, plus une seconde boutique sans ligne dans la commande. */
async function activeVendorWithSecond() {
  const { shop, vendors } = build();
  const created = await vendors.apply('uid-cafe', 'cafe@exemple.cd', {
    ...application,
    slug: 'cafe',
  });
  const vendor = await vendors.review(created.id, 'admin@exemple.cd', { status: 'ACTIVE' });
  const otherCreated = await vendors.apply('uid-autre', 'autre@exemple.cd', {
    ...application,
    slug: 'autre',
  });
  const other = await vendors.review(otherCreated.id, 'admin@exemple.cd', { status: 'ACTIVE' });
  return { shop, vendor, vendors: { other } };
}

describe('place de marché — boutiques', () => {
  it('normalise une adresse de boutique lisible', () => {
    expect(normaliseSlug('Monsieur Café')).toBe('monsieur-cafe');
    expect(normaliseSlug('  --Le  Grand Marché-- ')).toBe('le-grand-marche');
    // Une adresse vide de sens est refusée : elle deviendrait une page blanche.
    expect(normaliseSlug('!!!')).toBe('');
  });

  it('démarre en attente de validation, donc invisible en vitrine', async () => {
    const { shop, vendors } = build();
    const vendor = await vendors.apply('uid-1', 'a@exemple.cd', application);

    expect(vendor.status).toBe('PENDING');
    expect(await vendors.publicVendors()).toHaveLength(0);

    // Un article publié par cette boutique n'apparaît pas non plus : publier
    // ne contourne pas la validation.
    await shop.createProduct({
      name: 'Café 5 kg',
      priceCents: 5000,
      published: true,
      vendorId: vendor.id,
    });
    expect(await shop.publicProducts()).toHaveLength(0);
  });

  it('devient visible dès la validation, et disparaît si la boutique ferme', async () => {
    const { shop, vendors, vendor } = await activeVendor();
    await shop.createProduct({
      name: 'Café 5 kg',
      priceCents: 5000,
      published: true,
      vendorId: vendor.id,
    });

    const catalogue = await shop.publicProducts();
    expect(catalogue).toHaveLength(1);
    expect(catalogue[0]).toMatchObject({ vendorName: 'Monsieur Café', vendorSlug: 'monsieur-cafe' });

    await vendors.updateOwn(`uid-monsieur-cafe`, { open: false });
    expect(await shop.publicProducts()).toHaveLength(0);
    expect(await vendors.publicVendors()).toHaveLength(0);
  });

  it('refuse une adresse déjà prise et une seconde boutique pour le même compte', async () => {
    const { vendors } = build();
    await vendors.apply('uid-1', 'a@exemple.cd', { ...application, slug: 'cafe' });
    await expect(
      vendors.apply('uid-2', 'b@exemple.cd', { ...application, slug: 'cafe' }),
    ).rejects.toThrow(/déjà prise/i);
    await expect(
      vendors.apply('uid-1', 'a@exemple.cd', { ...application, slug: 'autre' }),
    ).rejects.toThrow(/possède déjà/i);
  });

  it('applique le taux par défaut, puis celui fixé par la direction', async () => {
    const { vendors } = build();
    expect((await vendors.readMarketplaceSettings()).defaultCommissionBps).toBe(
      DEFAULT_COMMISSION_BPS,
    );

    const vendor = await vendors.apply('uid-1', 'a@exemple.cd', application);
    expect(vendor.commissionBps).toBe(DEFAULT_COMMISSION_BPS);

    const reviewed = await vendors.review(vendor.id, 'admin@exemple.cd', {
      status: 'ACTIVE',
      commissionBps: 1200,
    });
    expect(reviewed.commissionBps).toBe(1200);
    expect(reviewed.reviewedBy).toBe('admin@exemple.cd');
    expect(reviewed.reviewedAt).toBeInstanceOf(Date);
  });
});

describe('place de marché — commandes', () => {
  it('calcule une commission en centimes, jamais au centime supérieur', () => {
    // 5 % de 1999 = 99,95 → 99 : arrondir au-dessus ferait payer au fournisseur
    // plus que le contrat.
    expect(commissionOf(1999, 500)).toBe(99);
    expect(commissionOf(2000, 500)).toBe(100);
    expect(commissionOf(0, 500)).toBe(0);
    expect(commissionOf(1000, 0)).toBe(0);
    // Un taux absurde est borné à 100 %, jamais 300 %.
    expect(commissionOf(1000, 30_000)).toBe(1000);
  });

  it('fige la part du fournisseur et la commission à l’achat', async () => {
    const { shop, vendor } = await activeVendor('cafe', 1000);
    const product = await shop.createProduct({
      name: 'Café 5 kg',
      priceCents: 5000,
      published: true,
      stock: 5,
      vendorId: vendor.id,
    });

    const order = await shop.createOrder({
      fullName: 'Sarah Ilunga',
      phone: '+243 810 000 021',
      city: 'Brazzaville',
      lines: [{ productId: product.id, quantity: 2 }],
    });

    expect(order.totalCents).toBe(10_000);
    // 10 % de 10 000 = 1 000 pour l'opérateur.
    const stored = await shop.getOrder(order.id ?? '');
    expect(stored.commissionCents).toBe(1000);
    expect(stored.lines[0]).toMatchObject({
      vendorId: vendor.id,
      vendorName: 'Monsieur Café',
      commissionCents: 1000,
    });
    expect(stored.vendorStatus[vendor.id]).toBe('NEW');
  });

  it('ne montre au fournisseur que le strict nécessaire sur le client', async () => {
    const { shop, vendor } = await activeVendor();
    const product = await shop.createProduct({
      name: 'Café 5 kg',
      priceCents: 5000,
      published: true,
      vendorId: vendor.id,
    });
    await shop.createOrder({
      fullName: 'Sarah Ilunga',
      phone: '+243 810 000 021',
      email: 'sarah@exemple.cd',
      address: '12 rue des Palmiers',
      city: 'Brazzaville',
      lines: [{ productId: product.id, quantity: 1 }],
    });

    const [view] = await shop.vendorOrders(vendor.id);
    const serialised = JSON.stringify(view);
    // Décision produit : le vendeur doit pouvoir **reconnaître et joindre** le
    // client de la commande qu'il prépare — nom et téléphone, rien de plus.
    expect(view).toMatchObject({
      city: 'Brazzaville',
      status: 'NEW',
      customerName: 'Sarah Ilunga',
      customerPhone: '+243 810 000 021',
    });
    // Ni e-mail, ni adresse postale : ils restent à l'opérateur.
    expect(serialised).not.toContain('sarah@exemple.cd');
    expect(serialised).not.toContain('Palmiers');
  });

  it('donne au fournisseur le détail complet de **sa** commande, jamais celle d’une autre', async () => {
    const { shop, vendor, vendors } = await activeVendorWithSecond();
    const product = await shop.createProduct({
      name: 'Café 5 kg',
      priceCents: 5000,
      published: true,
      vendorId: vendor.id,
    });
    const order = await shop.createOrder({
      fullName: 'Sarah Ilunga',
      phone: '+243 810 000 021',
      email: 'sarah@exemple.cd',
      address: '12 rue des Palmiers',
      city: 'Brazzaville',
      lines: [{ productId: product.id, quantity: 2 }],
    });

    const orderId = order?.id ?? '';
    const detail = await shop.vendorOrderDetail(vendor.id, orderId);
    expect(detail.subtotalCents).toBe(10000);
    expect(detail.lines).toHaveLength(1);

    // Une boutique qui n'a aucune ligne dans la commande n'y a pas accès.
    await expect(shop.vendorOrderDetail(vendors.other.id, orderId)).rejects.toThrow();
  });

  it('ne donne à un fournisseur que les articles de sa boutique', async () => {
    const { shop, vendors } = build();
    const cafe = await vendors.apply('uid-cafe', 'cafe@exemple.cd', { ...application, slug: 'cafe' });
    const autre = await vendors.apply('uid-autre', 'autre@exemple.cd', {
      ...application,
      slug: 'autre',
    });

    const mine = await shop.createProduct({
      name: 'Café',
      priceCents: 1000,
      published: true,
      vendorId: cafe.id,
    });
    await shop.createProduct({
      name: 'Savon',
      priceCents: 500,
      published: true,
      vendorId: autre.id,
    });

    expect(await shop.productForOwner(mine.id, cafe.id)).not.toBeNull();
    expect(await shop.productForOwner(mine.id, autre.id)).toBeNull();
  });

  it('refuse la commande d’un article dont la boutique est suspendue', async () => {
    const { shop, vendors, vendor } = await activeVendor();
    const product = await shop.createProduct({
      name: 'Café 5 kg',
      priceCents: 5000,
      published: true,
      vendorId: vendor.id,
    });

    // Suspendue après publication : le panier ne doit pas la ressusciter.
    await vendors.review(vendor.id, 'admin@exemple.cd', { status: 'SUSPENDED' });

    await expect(
      shop.createOrder({
        fullName: 'Sarah Ilunga',
        phone: '+243 810 000 021',
        lines: [{ productId: product.id, quantity: 1 }],
      }),
    ).rejects.toThrow(/plus en vente/i);
  });

  it('laisse le fournisseur avancer sa préparation, sans toucher au statut client', async () => {
    const { shop, vendor } = await activeVendor();
    const product = await shop.createProduct({
      name: 'Café 5 kg',
      priceCents: 5000,
      published: true,
      vendorId: vendor.id,
    });
    const order = await shop.createOrder({
      fullName: 'Sarah Ilunga',
      phone: '+243 810 000 021',
      lines: [{ productId: product.id, quantity: 1 }],
    });

    await shop.setVendorStatus(vendor.id, order.id ?? '', 'READY');
    const stored = await shop.getOrder(order.id ?? '');
    expect(stored.vendorStatus[vendor.id]).toBe('READY');
    // La commande reste « reçue » côté client tant que l'opérateur n'a rien dit.
    expect(stored.status).toBe('NEW');

    await expect(
      shop.setVendorStatus(vendor.id, order.id ?? '', 'DELIVERED'),
    ).rejects.toThrow(/ne peut indiquer/i);
  });

  it('compte les ventes d’une boutique sans inclure celles des autres', async () => {
    const { shop, vendors } = build();
    const cafe = await vendors.review(
      (await vendors.apply('uid-cafe', 'cafe@exemple.cd', { ...application, slug: 'cafe' })).id,
      'admin@exemple.cd',
      { status: 'ACTIVE' },
    );
    const autre = await vendors.review(
      (await vendors.apply('uid-autre', 'autre@exemple.cd', { ...application, slug: 'autre' })).id,
      'admin@exemple.cd',
      { status: 'ACTIVE' },
    );

    const a = await shop.createProduct({
      name: 'Café',
      priceCents: 1000,
      published: true,
      vendorId: cafe.id,
    });
    const b = await shop.createProduct({
      name: 'Savon',
      priceCents: 700,
      published: true,
      vendorId: autre.id,
    });

    // Un panier qui mélange deux boutiques : chaque part reste chez son vendeur.
    await shop.createOrder({
      fullName: 'Sarah Ilunga',
      phone: '+243 810 000 021',
      lines: [
        { productId: a.id, quantity: 2 },
        { productId: b.id, quantity: 1 },
      ],
    });

    expect(await shop.vendorStats(cafe.id)).toMatchObject({ orders: 1, salesCents: 2000 });
    expect(await shop.vendorStats(autre.id)).toMatchObject({ orders: 1, salesCents: 700 });

    // Côté opérateur, la commission des deux lignes est additionnée.
    const stats = await shop.stats();
    expect(stats.vendors).toBe(2);
    expect(stats.vendorSalesCents).toBe(2700);
  });
});
