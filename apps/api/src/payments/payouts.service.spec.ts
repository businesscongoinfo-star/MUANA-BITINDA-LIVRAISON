import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { asFirestoreService, createFakeFirestore } from '../test/fake-firestore.js';
import { MonerailsService } from './monerails.service.js';
import { PayoutsService } from './payouts.service.js';

/**
 * Décaissements : de l'argent réel quitte le compte. Chaque test décrit une
 * façon de payer deux fois, ou trop.
 */

type Row = Record<string, unknown>;
type Answer = (body: Row) => Response | Promise<Response>;

const shop = { id: 'v1', name: 'Maison Kongo', status: 'ACTIVE' } as never;
const ask = (over: Row = {}) => ({
  amount: 10_000,
  phone: '06 555 22 11',
  recipientName: 'Grace Mbemba',
  clientKey: 'formulaire-1',
  ...over,
});

function build() {
  const fake = createFakeFirestore();
  const earnings = { available: 15_000, pending: 0 };
  const gateway = new Map<string, Row>();
  const sent: { key: string; body: Row }[] = [];
  const accept: Answer = (body) => {
    const row = {
      id: `gw-${gateway.size + 1}`,
      status: 'pending',
      fee: 150,
      livemode: false,
      client_reference: body.client_reference,
    };
    gateway.set(row.id, row);
    return Response.json(row, { status: 201 });
  };
  let answer = accept;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, init?: RequestInit) => {
      const url = new URL(input);
      if (url.pathname === '/v1/operators') {
        return Response.json({ data: [{ code: 'MTN', name: 'MTN MoMo' }] });
      }
      if (init?.method === 'POST') {
        const body = JSON.parse(String(init.body)) as Row;
        sent.push({ key: (init.headers as Record<string, string>)['idempotency-key'], body });
        return answer(body);
      }
      const wanted = url.searchParams.get('client_reference');
      if (wanted) {
        return Response.json({
          data: [...gateway.values()].filter((row) => row.client_reference === wanted),
        });
      }
      const row = gateway.get(url.pathname.split('/').pop()!);
      return row ? Response.json(row) : Response.json({ error: {} }, { status: 404 });
    }),
  );
  const mails: { to: string; subject: string; text: string }[] = [];
  const payouts = new PayoutsService(
    asFirestoreService(fake) as never,
    new MonerailsService(),
    { vendorEarnings: async () => ({ XAF: earnings, NGN: { available: 90_000, pending: 0 } }) } as never,
    {
      get: async () => shop,
      sendToOwner: (_: unknown, mail: never) => mails.push({ ...(mail as object), to: 'boutique' } as never),
    } as never,
    { sendToTeam: async (mail: never) => mails.push({ ...(mail as object), to: 'equipe' } as never) } as never,
  );
  const xaf = async () => (await payouts.wallet('v1')).balances[0];
  return { mails, xaf, payouts, earnings, gateway, sent, accept, setAnswer: (next: Answer) => (answer = next) };
}

describe('Décaissements', () => {
  beforeEach(() => {
    vi.stubEnv('MONERAIL_KEY', 'mr_test_x');
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('refuse un retrait au-delà du solde, y compris en deux demandes simultanées', async () => {
    const { xaf, payouts } = build();
    await expect(payouts.request(shop, 'a', ask({ amount: 15_001 }))).rejects.toThrow('dépasse');
    const both = await Promise.allSettled([
      payouts.request(shop, 'a', ask({ clientKey: 'formulaire-1' })),
      payouts.request(shop, 'a', ask({ clientKey: 'formulaire-2' })),
    ]);
    expect(both.filter((item) => item.status === 'fulfilled')).toHaveLength(1);
    expect((await xaf()).available).toBe(5_000);
  });

  it('un double envoi du formulaire ne crée qu’une demande', async () => {
    const { xaf, payouts } = build();
    const first = await payouts.request(shop, 'a', ask({ amount: 5_000 }));
    const second = await payouts.request(shop, 'a', ask({ amount: 5_000 }));
    expect(second.id).toBe(first.id);
    expect((await xaf()).inProgress).toBe(5_000);
  });

  it('prévient la boutique et l’équipe, avec le montant exact et la raison d’un refus', async () => {
    const { mails, payouts } = build();
    const { id } = await payouts.request(shop, 'a', ask({ amount: 5_000 }));
    await payouts.request(shop, 'a', ask({ amount: 5_000 }));
    await vi.waitFor(() => expect(mails.map((mail) => mail.to).sort()).toEqual(['boutique', 'equipe']));
    expect(mails[0].subject.replace(/\s/g, ' ')).toContain('5 000 FCFA');
    await payouts.refuse(id, 'chef', 'Numéro à un autre nom');
    await vi.waitFor(() => expect(mails).toHaveLength(3));
    expect(mails[2].subject).toContain('refusée');
    expect(mails[2].text).toContain('Numéro à un autre nom');
  });

  it('refuse un numéro incomplet', async () => {
    const { payouts } = build();
    await expect(payouts.request(shop, 'a', ask({ phone: '06 555 22' }))).rejects.toThrow('Numéro');
  });

  it('n’envoie rien avant validation, puis une seule fois malgré deux clics', async () => {
    const { xaf, payouts, sent, gateway } = build();
    const { id } = await payouts.request(shop, 'a', ask());
    expect(sent).toHaveLength(0);
    await Promise.allSettled([payouts.send(id, 'chef'), payouts.send(id, 'chef')]);
    expect(sent).toHaveLength(1);
    expect(sent[0].body).toMatchObject({
      amount: 10_000,
      currency: 'XAF',
      recipient: { type: 'mobile_money', phone: '242065552211', operator: 'MTN', country: 'CG' },
    });
    gateway.get('gw-1')!.status = 'succeeded';
    await payouts.applyWebhook('gw-1');
    expect(await xaf()).toMatchObject({
      paid: 10_000,
      inProgress: 0,
      available: 5_000,
    });
  });

  it('rend l’argent au solde une seule fois après un échec', async () => {
    const { xaf, payouts, gateway } = build();
    const { id } = await payouts.request(shop, 'a', ask());
    await payouts.send(id, 'chef');
    gateway.get('gw-1')!.status = 'failed';
    await payouts.applyWebhook('gw-1');
    await payouts.applyWebhook('gw-1');
    expect((await xaf()).available).toBe(15_000);
    // Le verrou suit : tout le solde redevient retirable, pas davantage.
    await payouts.request(shop, 'a', ask({ amount: 15_000, clientKey: 'formulaire-2' }));
    await expect(
      payouts.request(shop, 'a', ask({ amount: 500, clientKey: 'formulaire-3' })),
    ).rejects.toThrow('dépasse');
  });

  it('réponse perdue : retrouve l’envoi au lieu de payer une seconde fois', async () => {
    const { payouts, sent, setAnswer, accept } = build();
    const { id } = await payouts.request(shop, 'a', ask());
    setAnswer(async (body) => {
      await accept(body);
      throw new Error('coupure');
    });
    expect((await payouts.send(id, 'chef')).status).toBe('SENDING');
    await expect(payouts.send(id, 'chef')).rejects.toThrow('déjà');
    expect(await payouts.check(id)).toMatchObject({ status: 'PROCESSING', gatewayId: 'gw-1' });
    expect(sent).toHaveLength(1);
  });

  it('envoi jamais arrivé : la reprise garde la même clé', async () => {
    const { payouts, sent, setAnswer, accept } = build();
    const { id } = await payouts.request(shop, 'a', ask());
    setAnswer(() => {
      throw new Error('coupure');
    });
    await payouts.send(id, 'chef');
    setAnswer(accept);
    await payouts.check(id);
    expect(sent).toHaveLength(2);
    expect(sent[1]).toEqual(sent[0]);
  });

  it('refus certain (solde insuffisant) : revient à valider, avec une nouvelle clé', async () => {
    const { payouts, sent, setAnswer, accept } = build();
    const { id } = await payouts.request(shop, 'a', ask());
    setAnswer(() =>
      Response.json(
        { error: { code: 'balance_insufficient', message: 'Solde insuffisant' } },
        { status: 402 },
      ),
    );
    expect(await payouts.send(id, 'chef')).toMatchObject({
      status: 'REQUESTED',
      note: 'Solde insuffisant',
    });
    setAnswer(accept);
    expect((await payouts.send(id, 'chef')).status).toBe('PROCESSING');
    expect(sent[1].key).not.toBe(sent[0].key);
  });

  it('bloque l’envoi si une commande a été annulée entre-temps', async () => {
    const { payouts, earnings, sent } = build();
    const { id } = await payouts.request(shop, 'a', ask());
    earnings.available = 2_000;
    await expect(payouts.send(id, 'chef')).rejects.toThrow('ne couvre plus');
    expect(sent).toHaveLength(0);
    await payouts.refuse(id, 'chef', 'Commande annulée');
    expect((await payouts.wallet('v1')).items[0]).toMatchObject({
      status: 'REFUSED',
      note: 'Commande annulée',
    });
  });

  it('ignore un décaissement étranger au site', async () => {
    const { payouts, gateway } = build();
    gateway.set('gw-x', { id: 'gw-x', status: 'succeeded', client_reference: 'inv_118' });
    await expect(payouts.applyWebhook('gw-x')).resolves.toBeUndefined();
  });

  it('verse des nairas par virement, enregistré une seule fois, sans toucher aux francs', async () => {
    const { xaf, payouts, sent } = build();
    const bank = {
      method: 'BANK',
      currency: 'NGN',
      amount: 60_000,
      bankName: 'Access Bank',
      accountNumber: '0123456789',
      phone: undefined,
    };
    const { id } = await payouts.request(shop, 'a', ask(bank) as never);
    await expect(payouts.send(id, 'chef')).rejects.toThrow('virement');
    await expect(
      payouts.request(shop, 'a', ask({ ...bank, clientKey: 'formulaire-2' }) as never),
    ).rejects.toThrow('dépasse');
    const both = await Promise.allSettled([
      payouts.settle(id, 'chef', 'VIR-1'),
      payouts.settle(id, 'chef', 'VIR-2'),
    ]);
    expect(both.filter((item) => item.status === 'fulfilled')).toHaveLength(1);
    expect(sent).toHaveLength(0);
    expect(await xaf()).toMatchObject({ currency: 'XAF', available: 15_000 });
    const wallet = await payouts.wallet('v1');
    expect(wallet.balances[1]).toMatchObject({ currency: 'NGN', available: 30_000, paid: 60_000 });
  });

  it('refuse le Mobile Money dans une autre devise que le franc CFA', async () => {
    const { payouts } = build();
    await expect(payouts.request(shop, 'a', ask({ currency: 'NGN' }))).rejects.toThrow('virement');
  });
});
