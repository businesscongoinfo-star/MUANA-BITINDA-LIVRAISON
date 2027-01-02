import { describe, expect, it, vi } from 'vitest';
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
  // `accounts` n'est sollicité que par l'activation d'une invitation ; les
  // tests de catalogue n'en ont pas besoin.
  const accounts = { createAccount: async () => ({ uid: 'uid', created: true }) } as never;
  const mailer = {
    send: vi.fn(async (_message: unknown) => ({
      channel: 'email' as const,
      status: 'sent',
      provider: 'test',
    })),
    sendToTeam: vi.fn(async (_message: unknown) => null),
  };
  const monerails = {
    configured: true,
    accepting: true,
    createCollection: vi.fn(async (input: { clientReference?: string }) => ({
      id: `col-${input.clientReference ?? 'x'}`,
      status: 'pending',
      clientReference: input.clientReference ?? null,
      message: 'Validez avec votre PIN.',
      ussdCode: '*126#',
    })),
    getCollection: vi.fn(),
    verifySignature: vi.fn(() => false),
    methods: vi.fn(() => ({ configured: true, currency: 'XAF', country: 'CG' })),
  };
  const vendors = new ShopVendorService(firestore, accounts, mailer as never, monerails as never);
  const shop = new ShopService(firestore, vendors, undefined, monerails as never);
  return { shop, vendors, fake, mailer, monerails };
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

/**
 * Équipe d'une boutique : code d'accès initial, droits, et cloisonnement.
 *
 * Ce sont les règles qui, si elles cèdent, donnent à un préparateur les clés de
 * la caisse : on les vérifie une par une.
 */
describe('équipe et codes d’accès', () => {
  it('crée un code lisible, sans caractères confondables', async () => {
    const { vendors, vendor } = await activeVendor();
    const invite = await vendors.createInvite(vendor.id, {
      email: 'Chantal@Exemple.cd',
      fullName: 'Chantal',
    });
    // Majuscules, chiffres, jamais I/O/0/1 : un code se dicte au téléphone.
    expect(invite.code).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    expect(invite.email).toBe('chantal@exemple.cd');
    expect(invite.usedAt).toBeNull();
    expect(new Date(invite.expiresAt).getTime()).toBeGreaterThan(Date.now());
  });

  it('remplace l’ancien code quand on réinvite la même adresse', async () => {
    const { vendors, vendor } = await activeVendor();
    const first = await vendors.createInvite(vendor.id, { email: 'a@exemple.cd' });
    const second = await vendors.createInvite(vendor.id, { email: 'a@exemple.cd' });
    const pending = await vendors.listInvites(vendor.id);
    expect(pending).toHaveLength(1);
    expect(pending[0].id).toBe(second.id);
    await expect(vendors.inviteByCode(first.code)).rejects.toThrow();
  });

  it('active un code : le membre rejoint l’équipe et le code est consommé', async () => {
    const { vendors, vendor } = await activeVendor();
    const invite = await vendors.createInvite(vendor.id, {
      email: 'prep@exemple.cd',
      role: 'PREPARER',
      canManageSettings: false,
    });

    const result = await vendors.redeemInvite({
      code: invite.code.toLowerCase(),
      uid: '',
      email: 'prep@exemple.cd',
      password: 'motdepasse123',
      fullName: 'Préparateur',
    });
    expect(result.vendor.id).toBe(vendor.id);
    expect(result.member.role).toBe('PREPARER');
    expect(result.member.canManageProducts).toBe(true);
    expect(result.member.canManageSettings).toBe(false);

    // Le code ne vaut plus rien, et l'invitation disparaît de la liste.
    await expect(vendors.inviteByCode(invite.code)).rejects.toThrow();
    expect(await vendors.listInvites(vendor.id)).toHaveLength(0);

    // Le nouveau compte retrouve la boutique, sans en être propriétaire.
    const access = await vendors.access('uid');
    expect(access.vendor.id).toBe(vendor.id);
    expect(access.isOwner).toBe(false);
  });

  it('refuse une activation avec une autre adresse que celle invitée', async () => {
    const { vendors, vendor } = await activeVendor();
    const invite = await vendors.createInvite(vendor.id, { email: 'moi@exemple.cd' });
    await expect(
      vendors.redeemInvite({
        code: invite.code,
        uid: '',
        email: 'quelquun@exemple.cd',
        password: 'motdepasse123',
      }),
    ).rejects.toThrow(/nominative/);
  });

  it('refuse un code expiré', async () => {
    const { vendors, fake: built } = build();
    const created = await vendors.apply('uid-tard', 'tard@exemple.cd', {
      ...application,
      slug: 'tard',
    });
    const vendor = await vendors.review(created.id, 'admin@exemple.cd', { status: 'ACTIVE' });
    const invite = await vendors.createInvite(vendor.id, { email: 'tard@exemple.cd' });
    // On recule l'expiration dans le magasin simulé, comme le ferait une
    // invitation créée la semaine dernière.
    const stored = built._dump('shop_vendor_invites').find((item) => item.id === invite.id);
    expect(stored).toBeTruthy();
    await built
      .collection('shop_vendor_invites')
      .doc(invite.id)
      .set({ expiresAt: new Date(Date.now() - 86_400_000).toISOString() }, { merge: true });
    await expect(vendors.inviteByCode(invite.code)).rejects.toThrow(/expiré/);
  });

  it('le propriétaire seul modifie la fiche et l’équipe ; un membre n’a que ses droits', async () => {
    const { vendors, vendor } = await activeVendor();
    const invite = await vendors.createInvite(vendor.id, {
      email: 'support@exemple.cd',
      role: 'SUPPORT',
      canManageProducts: false,
    });
    await vendors.redeemInvite({
      code: invite.code,
      uid: '',
      email: 'support@exemple.cd',
      password: 'motdepasse123',
    });

    const access = await vendors.access('uid');
    expect(access.canManageProducts).toBe(false);
    expect(access.canManageOrders).toBe(true); // non précisé : vrai par défaut
    await expect(vendors.requireOwner('uid')).rejects.toThrow(/propriétaire/);
    // Le propriétaire, lui, passe.
    expect((await vendors.requireOwner(vendor.ownerUid)).id).toBe(vendor.id);
  });

  it('joint la photo de l’article à la ligne de commande', async () => {
    const { shop, vendors, vendor } = await activeVendor();
    const product = await shop.createProduct({
      name: 'Café moulu',
      priceCents: 2500,
      currency: 'XAF',
      vendorId: vendor.id,
      imageUrl: 'https://exemple.cd/cafe.jpg',
      published: true,
    });
    await shop.createOrder({
      lines: [{ productId: product.id, quantity: 2 }],
      fullName: 'Client Test',
      phone: '+242060000000',
      city: 'Brazzaville',
      currency: 'XAF',
    } as never);
    const orders = await shop.vendorOrders(vendor.id);
    expect(orders[0].lines[0].imageUrl).toBe('https://exemple.cd/cafe.jpg');
    // La fiche de commande porte la même vignette.
    const detail = await shop.vendorOrderDetail(vendor.id, orders[0].id);
    expect(detail.lines[0].imageUrl).toBe('https://exemple.cd/cafe.jpg');
    expect(vendors).toBeTruthy();
  });
});

describe('abonnement manuel des boutiques', () => {
  it('reste masqué tant que la direction ne l’a pas activé', async () => {
    const { vendors } = await activeVendor();
    const view = await vendors.subscriptionForOwner('uid-monsieur-cafe');
    expect(view.config.active).toBe(false);
    expect(view.status).toBe('none');
  });

  it('passe en « à régler » une fois la configuration posée', async () => {
    const { vendors } = await activeVendor();
    await vendors.updateSubscriptionConfig({
      amountCents: 5_000,
      currency: 'XAF',
      instructions: 'Orange Money +242 06 000 0000',
      active: true,
    });
    const view = await vendors.subscriptionForOwner('uid-monsieur-cafe');
    expect(view.config.amountCents).toBe(5_000);
    expect(view.status).toBe('due');
  });

  it('dépose une référence, l’admin valide : +1 mois et en attente vidé', async () => {
    const { vendors, vendor } = await activeVendor();
    await vendors.updateSubscriptionConfig({ amountCents: 2_000, active: true });
    await vendors.submitSubscriptionPayment('uid-monsieur-cafe', 'REF-OM-42');
    const waiting = await vendors.subscriptionForOwner('uid-monsieur-cafe');
    expect(waiting.status).toBe('pending');
    expect(waiting.pending?.reference).toBe('REF-OM-42');

    const result = await vendors.validateSubscriptionPayment(vendor.id, 'validate');
    expect(result.paidUntil).toBeTruthy();
    expect(result.paidUntil! > new Date().toISOString().slice(0, 10)).toBe(true);

    const after = await vendors.subscriptionForOwner('uid-monsieur-cafe');
    expect(after.status).toBe('current');
    expect(after.pending).toBeUndefined();
    expect(after.history?.[0]?.reference).toBe('REF-OM-42');
  });

  it('refuse un paiement sans rien créditer', async () => {
    const { vendors, vendor } = await activeVendor();
    await vendors.updateSubscriptionConfig({ amountCents: 2_000, active: true });
    await vendors.submitSubscriptionPayment('uid-monsieur-cafe', 'REF-KO-1');
    await vendors.validateSubscriptionPayment(vendor.id, 'reject');
    const view = await vendors.subscriptionForOwner('uid-monsieur-cafe');
    expect(view.status).toBe('due');
    expect(view.paidUntil).toBeUndefined();
  });

  it('bloque la validation sans référence ni paiement en attente', async () => {
    const { vendors, vendor } = await activeVendor();
    await expect(vendors.validateSubscriptionPayment(vendor.id, 'validate')).rejects.toThrow();
  });
});

describe('fournisseur — notifications locales (SMTP)', () => {
  async function setup() {
    const built = build();
    const created = await built.vendors.apply('uid-mail', 'mail@exemple.cd', {
      ...application,
      slug: 'mail-cafe',
    });
    const vendor = await built.vendors.review(created.id, 'admin@exemple.cd', {
      status: 'ACTIVE',
      commissionBps: 500,
    });
    return { ...built, vendor };
  }

  it('informe le propriétaire à l’ouverture puis à la validation', async () => {
    const { vendors, mailer, vendor } = await setup();
    expect(mailer.send).toHaveBeenCalledTimes(2);
    const received = mailer.send.mock.calls[0][0] as { to: string; subject: string };
    expect(received.to).toBe('mail@exemple.cd');
    expect(received.subject).toContain('bien enregistrée');
    const message = mailer.send.mock.calls[1][0] as { to: string; subject: string };
    expect(message.to).toBe('mail@exemple.cd');
    expect(message.subject).toContain(vendor.name);
    expect(message.subject).toContain('validée');
  });

  it('invite un membre avec son code d’accès par e-mail', async () => {
    const { vendors, mailer, vendor } = await setup();
    mailer.send.mockClear();
    const invite = await vendors.createInvite(vendor.id, {
      email: 'preparateur@exemple.cd',
      fullName: 'Préparateur Test',
    });
    expect(mailer.send).toHaveBeenCalledTimes(1);
    const message = mailer.send.mock.calls[0][0] as { to: string; subject: string; text: string };
    expect(message.to).toBe('preparateur@exemple.cd');
    expect(message.text).toContain(invite.code);
    expect(message.subject).toContain('Invitation');
    expect(vendors).toBeTruthy();
  });

  it('notifie l’abonnement validé et le refus', async () => {
    const { vendors, mailer, vendor } = await setup();
    mailer.send.mockClear();
    await vendors.updateSubscriptionConfig({ amountCents: 2_000, active: true });
    await vendors.submitSubscriptionPayment('uid-mail', 'REF-77');
    await vendors.validateSubscriptionPayment(vendor.id, 'validate');
    expect(mailer.send).toHaveBeenCalledTimes(1);
    expect((mailer.send.mock.calls[0][0] as { subject: string }).subject).toContain('abonnement');

    await vendors.submitSubscriptionPayment('uid-mail', 'REF-78');
    await vendors.validateSubscriptionPayment(vendor.id, 'reject');
    expect(mailer.send).toHaveBeenCalledTimes(2);
    expect((mailer.send.mock.calls[1][0] as { subject: string }).subject).toContain('refusé');
  });
});


describe('fournisseur — file de préparation payée uniquement (MonéRails)', () => {
  it('masque les commandes en attente, montre celles payées ; bloquées tant qu’impayées', async () => {
    const { shop, vendor } = await activeVendor('cafe', 500);
    const product = await shop.createProduct({
      name: 'Café XAF',
      priceCents: 5_000,
      currency: 'XAF',
      stock: 9,
      published: true,
      vendorId: vendor.id,
    });

    // Retrait (défaut) : visible tout de suite, encaissée à la remise.
    const cod = await shop.createOrder({
      fullName: 'Client Retrait',
      phone: '0611111111',
      lines: [{ productId: product.id, quantity: 1 }],
    });
    // Mobile Money : créée, mais encore en attente.
    const pending = await shop.createOrder({
      fullName: 'Client Mom',
      phone: '0622222222',
      email: 'mom@example.com',
      paymentMethod: 'ONLINE',
      paymentPhone: '0622222222',
      lines: [{ productId: product.id, quantity: 1 }],
    });

    const before = await shop.vendorOrders(vendor.id);
    const refs = before.map((order) => order.reference);
    expect(refs).toContain(cod.reference);
    expect(refs).not.toContain(pending.reference);

    // Ni validation, ni préparation tant que ce n'est pas payé.
    await expect(
      shop.setVendorStatus(vendor.id, pending.id!, 'CONFIRMED'),
    ).rejects.toThrow(/en attente/);

    // Le webhook confirme : la commande entre dans la file.
    await shop.applyPaymentOutcome(pending.reference, `col-${pending.reference}`, 'PAID');
    const after = await shop.vendorOrders(vendor.id);
    expect(after.map((order) => order.reference)).toContain(pending.reference);
    expect(after.find((order) => order.reference === pending.reference)?.paymentStatus).toBe('PAID');

    // Un échec ne prépare jamais rien.
    const failed = await shop.createOrder({
      fullName: 'Client KO',
      phone: '0633333333',
      paymentMethod: 'ONLINE',
      paymentPhone: '0633333333',
      lines: [{ productId: product.id, quantity: 1 }],
    });
    await shop.applyPaymentOutcome(failed.reference, `col-${failed.reference}`, 'FAILED');
    const last = await shop.vendorOrders(vendor.id);
    expect(last.map((order) => order.reference)).not.toContain(failed.reference);
    await expect(
      shop.setVendorStatus(vendor.id, failed.id!, 'PREPARING'),
    ).rejects.toThrow(/non reçu/);
  });
});

describe('fournisseur — abonnement Mobile Money (MonéRails)', () => {
  it('push, refus levé, confirmation webhook validée : +1 mois', async () => {
    const { vendors, vendor } = await activeVendor('cafe', 500);
    await vendors.updateSubscriptionConfig({
      amountCents: 500_000,
      currency: 'XAF',
      instructions: 'MoMo +242 06 000 0000',
      active: true,
    });

    const pushed = await vendors.paySubscriptionOnline('uid-cafe', '0612345678');
    expect(pushed.status).toBe('pending');
    expect(pushed.ussdCode).toBe('*126#');
    const waiting = await vendors.subscriptionForOwner('uid-cafe');
    expect(waiting.status).toBe('pending');
    expect(waiting.pending?.source).toBe('monerails');
    const collectionId = waiting.pending?.collectionId;
    expect(collectionId).toBeTruthy();

    // Échec du push : tentative levée, le dépôt manuel reste possible.
    await vendors.applySubscriptionOutcome(vendor.id, collectionId!, 'FAILED');
    const afterFail = await vendors.subscriptionForOwner('uid-cafe');
    expect(afterFail.pending).toBeUndefined();
    expect(afterFail.status).toBe('due');

    // Nouvel essai, confirmé par le webhook : abonné d'un mois.
    await vendors.paySubscriptionOnline('uid-cafe', '0612345678');
    const second = await vendors.subscriptionForOwner('uid-cafe');
    await vendors.applySubscriptionOutcome(vendor.id, second.pending!.collectionId!, 'PAID');
    const after = await vendors.subscriptionForOwner('uid-cafe');
    expect(after.status).toBe('current');
    expect(after.paidUntil).toBeTruthy();
    expect(after.pending).toBeUndefined();
    expect(after.history?.[0]?.reference).toBe(second.pending!.collectionId);
  });

  it('refuse le Mobile Money d’abonnement hors XAF (virement en secours)', async () => {
    const { vendors } = await activeVendor('cafe', 500);
    await vendors.updateSubscriptionConfig({ amountCents: 2_000, active: true });
    await expect(
      vendors.paySubscriptionOnline('uid-cafe', '0612345678'),
    ).rejects.toThrow(/francs CFA/);
  });
});
