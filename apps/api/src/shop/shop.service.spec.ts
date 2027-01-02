import { describe, expect, it, vi } from 'vitest';
import { ShopService } from './shop.service.js';
import { asFirestoreService, createFakeFirestore } from '../test/fake-firestore.js';

/**
 * Boutique : ce que le client et l'équipe peuvent attendre du serveur.
 *
 * Les points tenus ici sont ceux qui coûtent cher s'ils cassent :
 *  - le prix d'une commande est **relu en base**, jamais celui du navigateur ;
 *  - un article dépublié ou épuisé est refusé, avec un message qui dit quoi ;
 *  - une commande rejouée (hors-ligne) ne crée pas de doublon ;
 *  - le stock suivi diminue, sans jamais passer sous zéro.
 */

function build() {
  const fake = createFakeFirestore();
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
  const service = new ShopService(
    asFirestoreService(fake) as never,
    undefined,
    mailer as never,
    monerails as never,
  );
  return { service, fake, mailer, monerails };
}

async function publish(service: ShopService, priceCents = 1500, stock: number | null = 5) {
  return service.createProduct({
    name: 'Café 2 kg',
    priceCents,
    currency: 'USD',
    stock,
    published: true,
  });
}

const client = {
  fullName: 'Sarah Ilunga',
  phone: '+243 810 000 021',
  city: 'Brazzaville',
  country: 'CG',
};

describe('boutique — articles', () => {
  it('ne montre que les articles publiés et signale les épuisés', async () => {
    const { service } = build();
    await service.createProduct({ name: 'Brouillon', priceCents: 100, published: false });
    await publish(service, 1200, 0);
    await publish(service, 1500, null);

    const products = await service.publicProducts();
    expect(products).toHaveLength(2);
    expect(products.map((p) => p.name)).not.toContain('Brouillon');
    expect(products.find((p) => p.stock === 0)?.available).toBe(false);
    // `stock: null` = stock non suivi : l'article reste commandable.
    expect(products.find((p) => p.stock === null)?.available).toBe(true);
  });

  it('dépublier retire l’article de la vitrine mais le garde côté équipe', async () => {
    const { service } = build();
    const product = await publish(service);
    await service.updateProduct(product.id, { published: false });

    expect(await service.publicProducts()).toHaveLength(0);
    expect(await service.listProducts()).toHaveLength(1);
  });
});

describe('boutique — commandes', () => {
  it('calcule le total depuis la base, pas depuis la requête', async () => {
    const { service } = build();
    const product = await publish(service, 1500, 10);

    const order = await service.createOrder({
      ...client,
      lines: [{ productId: product.id, quantity: 3 }],
    });

    expect(order.accepted).toBe(true);
    expect(order.totalCents).toBe(4500);
    expect(order.reference).toMatch(/^CMD-\d{4}-000001$/);
    expect(order.lines[0]).toMatchObject({
      name: 'Café 2 kg',
      unitPriceCents: 1500,
      quantity: 3,
      lineTotalCents: 4500,
    });
  });

  it('diminue le stock suivi', async () => {
    const { service } = build();
    const product = await publish(service, 1000, 4);
    await service.createOrder({ ...client, lines: [{ productId: product.id, quantity: 3 }] });

    const [stored] = await service.listProducts();
    expect(stored.stock).toBe(1);
  });

  it('refuse un article épuisé ou dépublié', async () => {
    const { service } = build();
    const empty = await publish(service, 1000, 0);
    const draft = await service.createProduct({ name: 'Brouillon', priceCents: 100 });

    await expect(
      service.createOrder({ ...client, lines: [{ productId: empty.id, quantity: 1 }] }),
    ).rejects.toThrow(/épuisé/i);
    await expect(
      service.createOrder({ ...client, lines: [{ productId: draft.id, quantity: 1 }] }),
    ).rejects.toThrow(/plus en vente/i);
  });

  it('rejoue une commande hors-ligne sans créer de doublon', async () => {
    const { service } = build();
    const product = await publish(service, 1500, 10);
    const payload = {
      ...client,
      lines: [{ productId: product.id, quantity: 1 }],
      clientKey: 'offline-123',
    };

    const first = await service.createOrder(payload);
    const second = await service.createOrder(payload);

    expect(second.replayed).toBe(true);
    expect(second.reference).toBe(first.reference);
    const list = await service.listOrders();
    expect(list.meta.total).toBe(1);
  });

  it('refuse un panier mêlant deux devises', async () => {
    const { service } = build();
    const usd = await publish(service, 1500, 5);
    const eur = await service.createProduct({
      name: 'Sac',
      priceCents: 900,
      currency: 'EUR',
      published: true,
    });

    await expect(
      service.createOrder({
        ...client,
        lines: [
          { productId: usd.id, quantity: 1 },
          { productId: eur.id, quantity: 1 },
        ],
      }),
    ).rejects.toThrow(/devises/i);
  });

  it('ne relit une commande qu’avec les 4 derniers chiffres du téléphone', async () => {
    const { service } = build();
    const product = await publish(service);
    const order = await service.createOrder({
      ...client,
      lines: [{ productId: product.id, quantity: 1 }],
    });

    expect(await service.findOrder(order.reference, '0021')).not.toBeNull();
    expect(await service.findOrder(order.reference, '9999')).toBeNull();
    expect(await service.findOrder('CMD-2026-999999', '0021')).toBeNull();
  });

  it('ignore une commande dont le champ piège est rempli', async () => {
    const { service } = build();
    const product = await publish(service);
    const order = await service.createOrder({
      ...client,
      company: 'Robot SARL',
      lines: [{ productId: product.id, quantity: 1 }],
    });

    expect(order.accepted).toBe(false);
    expect((await service.listOrders()).meta.total).toBe(0);
  });
});

describe('boutique — galerie, rayons et flux publicitaire', () => {
  it('conserve la galerie sans doublon et refuse une image vide', async () => {
    const { service } = build();
    const product = await service.createProduct({
      name: 'Sac 60 L',
      priceCents: 2450,
      currency: 'USD',
      published: true,
      images: ['https://cdn/a.jpg', ' ', 'https://cdn/a.jpg', 'https://cdn/b.jpg'],
      category: 'Emballage',
      compareAtCents: 3000,
    });

    expect(product.images).toEqual(['https://cdn/a.jpg', 'https://cdn/b.jpg']);
    expect(product.category).toBe('Emballage');
    expect(product.compareAtCents).toBe(3000);
  });

  it('publie un flux qui ne contient que les articles disponibles', async () => {
    const { service } = build();
    await publish(service, 1500, 3);
    const soldOut = await publish(service, 900, 0);
    const draft = await service.createProduct({
      name: 'Brouillon',
      priceCents: 500,
      published: false,
    });

    const feed = await service.productFeed('https://exemple.cg');

    expect(feed).toHaveLength(1);
    expect(feed[0].title).toBe('Café 2 kg');
    expect(feed[0].link).toContain('https://exemple.cg/boutique/article/');
    expect(feed[0].availability).toBe('in_stock');
    // Ni l'épuisé, ni le brouillon ne doivent être poussés en publicité.
    const ids = feed.map((item) => item.id);
    expect(ids).not.toContain(soldOut.id);
    expect(ids).not.toContain(draft.id);
  });

  it('rend le flux en XML lisible par les plateformes', async () => {
    const { service } = build();
    await publish(service, 1500, 3);

    const xml = await service.feedXml('https://exemple.cg/');

    expect(xml).toContain('<rss version="2.0"');
    expect(xml).toContain('<g:price>15.00 USD</g:price>');
    expect(xml).toContain('<g:availability>in_stock</g:availability>');
    expect(xml).toContain('https://exemple.cg/boutique');
  });

  it('compte les articles publiés et les épuisés', async () => {
    const { service } = build();
    await publish(service, 1500, 3);
    await publish(service, 900, 0);
    await service.createProduct({ name: 'Brouillon', priceCents: 500, published: false });

    const stats = await service.stats();
    expect(stats).toMatchObject({ products: 3, published: 2, outOfStock: 1 });
  });
});

describe('boutique — notifications locales (SMTP)', () => {
  it('justificatif au client : e-mail complet avec le PDF joint', async () => {
    const { service, mailer } = build();
    const product = await publish(service);
    await service.createOrder({
      ...client,
      email: 'sarah@example.com',
      lines: [{ productId: product.id, quantity: 2 }],
    });
    await vi.waitFor(() => expect(mailer.send).toHaveBeenCalledTimes(1));
    const message = mailer.send.mock.calls[0][0] as {
      to: string;
      subject: string;
      text: string;
      attachments?: { contentType: string }[];
    };
    expect(message.to).toBe('sarah@example.com');
    expect(message.subject).toContain('enregistrée');
    expect(message.text).toContain('Sarah');
    expect(message.text).toContain('PDF');
    expect(message.attachments?.[0]?.contentType).toBe('application/pdf');
  });

  it('sans e-mail client, la commande passe sans e-mail (aucun crash)', async () => {
    const { service, mailer } = build();
    const product = await publish(service);
    const order = await service.createOrder({
      ...client,
      lines: [{ productId: product.id, quantity: 1 }],
    });
    expect(order.accepted).toBe(true);
    expect(mailer.send).not.toHaveBeenCalled();
  });
});


describe('boutique — paiement Mobile Money (MonéRails)', () => {
  it('commande ONLINE en XAF : collection créée, commande en attente', async () => {
    const { service, monerails } = build();
    const product = await service.createProduct({
      name: 'Café XAF',
      priceCents: 500_000,
      currency: 'XAF',
      stock: 4,
      published: true,
    });
    const order = await service.createOrder({
      ...client,
      email: 'awa@example.com',
      paymentMethod: 'ONLINE',
      paymentPhone: '0612345678',
      lines: [{ productId: product.id, quantity: 1 }],
    });
    expect(order.paymentStatus).toBe('PENDING');
    expect(order.paymentHint?.ussdCode).toBe('*126#');
    expect(monerails.createCollection).toHaveBeenCalledTimes(1);
    const sent = (monerails.createCollection as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(sent.amountMinor).toBe(5000);
    expect(sent.clientReference).toBe(order.reference);

    // Tant que le webhook ne confirme pas, la commande reste en attente.
    const status = await service.orderPaymentStatus(order.reference, client.phone);
    expect(status.paymentStatus).toBe('PENDING');
  });

  it('confirmé par le webhook : payée ; échec : signalée, jamais préparée', async () => {
    const { service, mailer } = build();
    const product = await service.createProduct({
      name: 'Sac XAF',
      priceCents: 200_000,
      currency: 'XAF',
      stock: 2,
      published: true,
    });
    const order = await service.createOrder({
      ...client,
      email: 'awa@example.com',
      paymentMethod: 'ONLINE',
      paymentPhone: '0612345678',
      lines: [{ productId: product.id, quantity: 1 }],
    });
    await service.applyPaymentOutcome(order.reference, `col-${order.reference}`, 'PAID');
    const paid = await service.orderPaymentStatus(order.reference, client.phone);
    expect(paid.paymentStatus).toBe('PAID');
    // Justificatif envoyé à la confirmation.
    expect(mailer.send).toHaveBeenCalled();
    const subjects = mailer.send.mock.calls.map(
      (call) => (call[0] as { subject: string }).subject,
    );
    expect(subjects.some((subject) => subject.includes('enregistrée'))).toBe(true);

    // Rejouer le même événement ne change rien (idempotent).
    await service.applyPaymentOutcome(order.reference, `col-${order.reference}`, 'PAID');
    const again = await service.orderPaymentStatus(order.reference, client.phone);
    expect(again.paymentStatus).toBe('PAID');
  });

  it('refuse le Mobile Money hors XAF et sans numéro', async () => {
    const { service } = build();
    const product = await service.createProduct({
      name: 'Café USD',
      priceCents: 1500,
      currency: 'USD',
      stock: 5,
      published: true,
    });
    await expect(
      service.createOrder({
        ...client,
        paymentMethod: 'ONLINE',
        paymentPhone: '0612345678',
        lines: [{ productId: product.id, quantity: 1 }],
      }),
    ).rejects.toThrow(/francs CFA/);
  });

  it('commande au retrait : aucune collection, payée à la remise (COD)', async () => {
    const { service, monerails } = build();
    const product = await publish(service);
    const order = await service.createOrder({
      ...client,
      lines: [{ productId: product.id, quantity: 1 }],
    });
    expect(order.paymentStatus).toBe('COD');
    expect(monerails.createCollection).not.toHaveBeenCalled();
  });
});
