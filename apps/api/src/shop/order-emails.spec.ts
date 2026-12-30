import { describe, expect, it, vi } from 'vitest';
import { asFirestoreService, createFakeFirestore } from '../test/fake-firestore.js';
import { ShopService } from './shop.service.js';

/** Qui est prévenu, avec quoi, à chaque étape d'une commande. */

const vendor = (id: string, name: string) => ({
  id,
  name,
  slug: id,
  status: 'ACTIVE',
  open: true,
  ownerUid: `uid-${id}`,
  ownerEmail: `${id}@shop.test`,
  email: null,
  pickupInfo: '',
  commissionBps: 0,
});

type Sent = { to: string; subject: string; text: string; html: string };

async function build() {
  const fake = createFakeFirestore({
    agencies: [{ id: 'ag-1', name: 'Agence Poto-Poto', city: 'Brazzaville' }],
  });
  const vendors = [vendor('cafe', 'Café Congo'), vendor('sacs', 'Sacs Awa')];
  const sent: Sent[] = [];
  const mailer = {
    send: vi.fn(async (mail: Sent) => void sent.push(mail)),
    sendToTeam: vi.fn(async (mail: Sent) => void sent.push({ ...mail, to: 'equipe' })),
  };
  const shop = new ShopService(
    asFirestoreService(fake) as never,
    {
      list: async () => vendors,
      visibleVendorIds: async () => new Set(['cafe', 'sacs']),
    } as never,
    mailer as never,
  );
  const product = (name: string, vendorId: string, stock: number) =>
    shop.createProduct({ name, vendorId, stock, priceCents: 500_000, currency: 'XAF', published: true } as never);
  const cafe = await product('Café <b>noir</b>', 'cafe', 5);
  const sac = await product('Sac', 'sacs', 20);
  const order = async (extra: object = {}) => {
    const { id } = await shop.createOrder({
      fullName: 'Awa Mboumba',
      phone: '+242061234567',
      email: 'awa@client.test',
      pickupAgencyId: 'ag-1',
      lines: [
        { productId: cafe.id, quantity: 3 },
        { productId: sac.id, quantity: 1 },
      ],
      ...extra,
    } as never);
    await vi.waitFor(() => expect(sent.length).toBeGreaterThanOrEqual(5));
    return id!;
  };
  return { shop, sent, order, to: (address: string) => sent.filter((mail) => mail.to === address) };
}

describe('E-mails de commande', () => {
  it('prévient le client, chaque boutique avec ses seuls articles, et l’équipe', async () => {
    const { order, to } = await build();
    await order();
    const [client] = to('awa@client.test');
    expect(client.text.replace(/\s/g, ' ')).toContain('Total : 20 000 FCFA');
    expect(client.text).toContain('Agence Poto-Poto, Brazzaville');
    expect(client.html).toContain('Café &lt;b&gt;noir&lt;/b&gt;');
    expect(client.html).toContain('/boutique/suivi?reference=');

    const shopMail = to('sacs@shop.test')[0];
    expect(shopMail.text).toContain('1 × Sac');
    expect(shopMail.text).not.toContain('Café');
    expect(shopMail.text.replace(/\s/g, ' ')).toContain('Total : 5 000 FCFA');
    expect(to('equipe')).toHaveLength(1);
    // 5 cafés, 3 vendus : il en reste 2, seul ce vendeur est alerté.
    expect(to('cafe@shop.test').map((mail) => mail.subject)).toContain('Stock bas dans votre boutique');
    expect(to('sacs@shop.test')).toHaveLength(1);
  });

  it('écrit au client dans sa langue à chaque étape, sans doublon', async () => {
    const { shop, order, to } = await build();
    const id = await order({ locale: 'en' });
    await shop.updateOrder(id, { status: 'READY' });
    await vi.waitFor(() => expect(to('awa@client.test')).toHaveLength(2));
    expect(to('awa@client.test')[1].subject).toMatch(/^Your order is ready/);
    await shop.updateOrder(id, { status: 'READY' });
    await shop.updateOrder(id, { internalNote: 'vu' });
    await new Promise((done) => setTimeout(done, 5));
    expect(to('awa@client.test')).toHaveLength(2);
  });

  it('annonce l’annulation au client et aux boutiques', async () => {
    const { shop, order, to } = await build();
    const id = await order();
    await shop.updateOrder(id, { status: 'CANCELLED' });
    await vi.waitFor(() => expect(to('sacs@shop.test')).toHaveLength(2));
    expect(to('sacs@shop.test')[1].subject).toContain('annulée');
    expect(to('awa@client.test')[1].subject).toContain('annulée');
  });

  it('prévient l’équipe quand la dernière boutique a fini', async () => {
    const { shop, order, to } = await build();
    const id = await order();
    await shop.setVendorStatus('cafe', id, 'READY');
    await new Promise((done) => setTimeout(done, 5));
    expect(to('equipe')).toHaveLength(1);
    await shop.setVendorStatus('sacs', id, 'READY');
    await vi.waitFor(() => expect(to('equipe')).toHaveLength(2));
    expect(to('equipe')[1].subject).toContain('prête à remettre');
  });
});
