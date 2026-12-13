import { describe, expect, it } from 'vitest';
import { ShopService } from './shop.service.js';
import { ShopVendorService } from './shop-vendor.service.js';
import { ShopMessagesService } from './shop-messages.service.js';
import { asFirestoreService, createFakeFirestore } from '../test/fake-firestore.js';

/**
 * Messagerie client ↔ boutique, et historique de commandes du client.
 *
 * Les règles tenues ici sont celles qui coûtent cher si elles cèdent :
 *  - un client ne lit **jamais** la conversation d'un autre (404, pas 403) ;
 *  - une boutique ne lit que les conversations de **sa** boutique ;
 *  - une question sur un article d'une autre boutique est refusée ;
 *  - l'historique d'un client ne contient que **ses** commandes, retrouvées
 *    par son e-mail ou son téléphone — jamais par une référence devinée.
 */

function build() {
  const fake = createFakeFirestore();
  const firestore = asFirestoreService(fake) as never;
  const accounts = { createAccount: async () => ({ uid: 'uid', created: true }) } as never;
  const vendors = new ShopVendorService(firestore, accounts);
  const shop = new ShopService(firestore, vendors);
  const mailer = {
    send: async () => ({ channel: 'email', status: 'skipped' }),
  } as never;
  const messages = new ShopMessagesService(firestore, shop, vendors, mailer);
  return { shop, vendors, messages };
}

async function activeVendor(
  vendors: ShopVendorService,
  slug: string,
  owner: string,
  email = `${slug}@boutique.cd`,
) {
  const created = await vendors.apply(owner, email, {
    name: `Boutique ${slug}`,
    slug,
    city: 'Brazzaville',
    country: 'CG',
  });
  return vendors.review(created.id, 'admin@exemple.cd', { status: 'ACTIVE' });
}

describe('messagerie client ↔ boutique', () => {
  it('ouvre une conversation, la retrouve, et ne la duplique pas', async () => {
    const { vendors, messages } = build();
    await activeVendor(vendors, 'cafe', 'uid-cafe');

    const first = await messages.startClientConversation('uid-client', {
      vendorSlug: 'cafe',
      message: '  Est-ce que le café est moulu ?  ',
      clientName: 'Sarah',
    });
    expect(first.messages).toHaveLength(1);
    expect(first.messages[0].body).toBe('Est-ce que le café est moulu ?');
    expect(first.vendorSlug).toBe('cafe');

    // Même boutique, même article : le second message rejoint le premier fil.
    const second = await messages.startClientConversation('uid-client', {
      vendorSlug: 'cafe',
      message: 'Et en 5 kg ?',
    });
    expect(second.id).toBe(first.id);
    expect(second.messages).toHaveLength(2);
  });

  it('refuse une boutique non validée et un article d’une autre boutique', async () => {
    const { shop, vendors, messages } = build();
    await activeVendor(vendors, 'cafe', 'uid-cafe');
    const other = await activeVendor(vendors, 'epices', 'uid-epices');
    const product = await shop.createProduct({
      name: 'Curry',
      priceCents: 900,
      published: true,
      vendorId: other.id,
    });

    await expect(
      messages.startClientConversation('uid-client', {
        vendorSlug: 'epices-inconnue',
        message: 'Bonjour',
      }),
    ).rejects.toThrow(/introuvable/i);

    await expect(
      messages.startClientConversation('uid-client', {
        vendorSlug: 'cafe',
        productId: product.id,
        message: 'Bonjour',
      }),
    ).rejects.toThrow(/introuvable/i);
  });

  it('borne chaque côté à ses propres conversations', async () => {
    const { vendors, messages } = build();
    await activeVendor(vendors, 'cafe', 'uid-cafe');
    await activeVendor(vendors, 'epices', 'uid-epices');

    const mine = await messages.startClientConversation('uid-client', {
      vendorSlug: 'cafe',
      message: 'Question',
    });

    // Un autre client ne voit rien et ne peut pas ouvrir le fil.
    expect(await messages.forClient('uid-autre')).toHaveLength(0);
    await expect(messages.clientConversation('uid-autre', mine.id)).rejects.toThrow(
      /introuvable/i,
    );
    // La boutique voisine non plus.
    await expect(messages.markVendorRead('uid-epices', mine.id)).rejects.toThrow(
      /introuvable/i,
    );
  });

  it('compte les messages non lus de chaque côté', async () => {
    const { vendors, messages } = build();
    await activeVendor(vendors, 'cafe', 'uid-cafe');

    const conversation = await messages.startClientConversation('uid-client', {
      vendorSlug: 'cafe',
      message: 'Bonjour',
    });

    // Côté boutique : le message du client est non lu.
    const vendorRows = await messages.forVendor('uid-cafe');
    expect(vendorRows[0].unread).toBe(1);
    // Côté client : il vient d'écrire, donc rien à lire.
    expect(await messages.unreadForClient('uid-client')).toBe(0);

    await messages.replyVendor('uid-cafe', conversation.id, { message: 'Oui, moulu.' });
    expect(await messages.unreadForClient('uid-client')).toBe(1);

    await messages.markClientRead('uid-client', conversation.id);
    expect(await messages.unreadForClient('uid-client')).toBe(0);
  });

  it('signe le message de la boutique avec son nom, jamais un champ libre', async () => {
    const { vendors, messages } = build();
    await activeVendor(vendors, 'cafe', 'uid-cafe');

    const conversation = await messages.startClientConversation('uid-client', {
      vendorSlug: 'cafe',
      message: 'Bonjour',
    });
    const replied = await messages.replyVendor('uid-cafe', conversation.id, {
      message: 'Bonjour, oui.',
      authorName: 'Paul',
    });
    const last = replied.messages.at(-1)!;
    expect(last.author).toBe('SHOP');
    expect(last.authorName).toBe('Paul');
  });
});

describe('historique de commandes du client', () => {
  it('ne renvoie que les commandes du client, par e-mail ou téléphone', async () => {
    const { shop } = build();
    const product = await shop.createProduct({
      name: 'Ensemble',
      priceCents: 3000,
      currency: 'XAF',
      published: true,
    });

    await shop.createOrder({
      fullName: 'Sarah Ilunga',
      phone: '+242 06 000 00 21',
      email: 'sarah@exemple.cd',
      lines: [{ productId: product.id, quantity: 1 }],
    });
    await shop.createOrder({
      fullName: 'Autre Client',
      phone: '+242 06 999 99 99',
      email: 'autre@exemple.cd',
      lines: [{ productId: product.id, quantity: 2 }],
    });

    const byEmail = await shop.ordersForClient({ email: 'SARAH@exemple.cd' });
    expect(byEmail).toHaveLength(1);
    expect(byEmail[0].fullName).toBe('Sarah Ilunga');

    // Même numéro écrit autrement (espaces, préfixe) : c'est la même personne.
    const byPhone = await shop.ordersForClient({ phone: '06 000 00 21' });
    expect(byPhone).toHaveLength(1);

    // Sans clé, rien n'est devinable.
    expect(await shop.ordersForClient({})).toHaveLength(0);
    expect(await shop.ordersForClient({ email: 'inconnu@exemple.cd' })).toHaveLength(0);
  });
});

describe('rattachement d’une ancienne commande', () => {
  it('rattache par référence + 4 derniers chiffres, une seule fois', async () => {
    const { shop } = build();
    const product = await shop.createProduct({
      name: 'Ensemble',
      priceCents: 3000,
      currency: 'XAF',
      published: true,
    });
    const order = await shop.createOrder({
      fullName: 'Sarah Ilunga',
      phone: '+242 06 000 00 21',
      lines: [{ productId: product.id, quantity: 1 }],
    });

    // Avant rattachement : ni e-mail ni téléphone de fiche ne la trouve.
    expect(await shop.ordersForClient({ uid: 'uid-sarah', phone: null })).toHaveLength(0);

    const claimed = await shop.claimOrder('uid-sarah', order.reference, '0021');
    expect(claimed.claimedUid).toBe('uid-sarah');

    // Après : elle apparaît par le seul uid, même sans e-mail connu.
    const history = await shop.ordersForClient({ uid: 'uid-sarah' });
    expect(history.map((row) => row.id)).toContain(order.id);

    // Une commande déjà rattachée n'est pas reprise par un autre compte.
    await expect(
      shop.claimOrder('uid-autre', order.reference, '0021'),
    ).rejects.toThrow(/autre compte/i);

    // Le rattachement est idempotent pour son propriétaire.
    await expect(shop.claimOrder('uid-sarah', order.reference, '0021')).resolves.toBeTruthy();
  });

  it('refuse une référence ou un téléphone qui ne correspondent pas', async () => {
    const { shop } = build();
    const product = await shop.createProduct({
      name: 'Ensemble',
      priceCents: 3000,
      published: true,
    });
    const order = await shop.createOrder({
      fullName: 'Sarah Ilunga',
      phone: '+242 06 000 00 21',
      lines: [{ productId: product.id, quantity: 1 }],
    });

    await expect(shop.claimOrder('uid-x', 'CMD-2026-999999', '0021')).rejects.toThrow(
      /introuvable/i,
    );
    await expect(shop.claimOrder('uid-x', order.reference, '9999')).rejects.toThrow(
      /introuvable/i,
    );
  });
});
