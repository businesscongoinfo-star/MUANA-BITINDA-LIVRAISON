import { asFirestoreService, createFakeFirestore, type Doc } from '../test/fake-firestore.js';
import { AccountDeletionService } from './account-deletion.service.js';
import { ClientAccountsService } from './client-accounts.service.js';

const EMAIL = 'marie@example.com';
const CUSTOMER = {
  id: 'c1',
  uid: 'u1',
  fullName: 'Marie Loemba',
  phone: '+242060000001',
  email: EMAIL,
  address: '12 rue Mbochis',
  city: 'Brazzaville',
  isActive: true,
};
const now = () => Math.floor(Date.now() / 1000);
const user = () => ({ uid: 'u1', email: EMAIL, authTime: now() });

function setup(
  data: Record<string, Doc[]> = {},
  over: { member?: unknown; shop?: unknown; login?: () => Promise<void> } = {},
) {
  const fake = createFakeFirestore({ customers: [{ ...CUSTOMER }], ...data });
  const firestore = asFirestoreService(fake);
  const logins = { deleteAccount: vi.fn(over.login ?? (async () => undefined)) };
  const mailer = { send: vi.fn(async () => ({ sent: true })) };
  const auth = {
    findMember: async () => over.member ?? null,
    createAccount: async () => ({ uid: 'u2', created: true }),
  };
  const service = new AccountDeletionService(
    firestore,
    auth as never,
    logins as never,
    { findByOwner: async () => over.shop ?? null, findByMember: async () => null } as never,
    mailer as never,
  );
  const accounts = new ClientAccountsService(firestore, auth as never);
  return { fake, service, logins, mailer, accounts };
}

const refused = (code: string) => expect.objectContaining({ response: expect.objectContaining({ code }) });

describe('suppression de compte client', () => {
  it('efface la connexion et toutes les coordonnées', async () => {
    const { fake, service, logins, mailer } = setup({
      delivery_requests: [
        { id: 'r1', uid: 'u1', recipientName: 'Paul' },
        { id: 'r2', uid: 'autre', recipientName: 'Jean' },
      ],
      support_threads: [
        { id: 't1', uid: 'u1', claim: null },
        { id: 't2', uid: 'autre', claim: null },
      ],
      shop_conversations: [
        {
          id: 's1',
          clientUid: 'u1',
          clientName: 'Marie Loemba',
          clientEmail: EMAIL,
          messages: [
            { id: 'a', author: 'CLIENT', authorName: 'Marie Loemba', body: 'Bonjour' },
            { id: 'b', author: 'VENDOR', authorName: 'Boutique', body: 'Bonjour' },
          ],
        },
      ],
    });
    await expect(service.deleteOwn(user())).resolves.toEqual({ deleted: true });

    expect(logins.deleteAccount).toHaveBeenCalledWith('u1');
    const everything = ['customers', 'delivery_requests', 'support_threads', 'shop_conversations']
      .map((name) => JSON.stringify(fake._dump(name)))
      .join();
    for (const trace of ['Marie', EMAIL, '060000001', 'Mbochis', 'Paul']) {
      expect(everything).not.toContain(trace);
    }
    expect(fake._dump('delivery_requests').map((row) => row.id)).toEqual(['r2']);
    expect(fake._dump('support_threads').map((row) => row.id)).toEqual(['t2']);
    expect(mailer.send).toHaveBeenCalledWith(expect.objectContaining({ to: EMAIL }));
  });

  it('garde nom et téléphone quand des colis existent, et rien d’autre', async () => {
    const { fake, service } = setup({
      shipments: [{ id: 'p1', senderId: 'c1', recipientId: 'x', status: 'DELIVERED' }],
    });
    await service.deleteOwn(user());
    expect(fake._dump('customers')[0]).toMatchObject({
      fullName: 'Marie Loemba',
      phone: '+242060000001',
      email: null,
      address: null,
      uid: null,
      isActive: false,
    });
  });

  it.each([
    ['une connexion ancienne', 'REAUTH_REQUIRED', {}, {}, { authTime: now() - 3600 }],
    ['un membre du personnel', 'ACCOUNT_STAFF', {}, { member: { id: 'm' } }, {}],
    ['un propriétaire de boutique', 'ACCOUNT_SHOP', {}, { shop: { id: 'v' } }, {}],
    [
      'un colis en route',
      'ACCOUNT_PARCELS',
      { shipments: [{ id: 'p', senderId: 'x', recipientId: 'c1', status: 'IN_TRANSIT' }] },
      {},
      {},
    ],
    [
      'une commande en cours',
      'ACCOUNT_ORDERS',
      { shop_orders: [{ id: 'o', email: 'Marie@Example.com', status: 'NEW' }] },
      {},
      {},
    ],
  ])('refuse %s sans rien effacer', async (_, code, data, over, patch) => {
    const { fake, service, logins } = setup(data as Record<string, Doc[]>, over);
    await expect(service.deleteOwn({ ...user(), ...patch })).rejects.toEqual(refused(code));
    expect(logins.deleteAccount).not.toHaveBeenCalled();
    expect(fake._dump('customers')[0]).toMatchObject({ email: EMAIL, uid: 'u1' });
  });

  it('ne bloque pas pour une commande au paiement abandonné ou pour celle d’un autre', async () => {
    const { service } = setup({
      shop_orders: [
        { id: 'o1', email: EMAIL, status: 'NEW', paymentStatus: 'EXPIRED' },
        { id: 'o2', email: EMAIL, status: 'NEW', claimedUid: 'autre' },
      ],
    });
    await expect(service.deleteOwn(user())).resolves.toEqual({ deleted: true });
  });

  it('n’efface rien si Firebase refuse', async () => {
    const { fake, service } = setup({}, { login: async () => Promise.reject(new Error('panne')) });
    await expect(service.deleteOwn(user())).rejects.toThrow('panne');
    expect(fake._dump('customers')[0]).toMatchObject({ email: EMAIL, uid: 'u1' });
  });

  it('un jeton encore valide ne recrée pas la fiche', async () => {
    const { fake, service, accounts } = setup();
    await service.deleteOwn(user());
    await expect(accounts.ensureAccount('u1', EMAIL)).rejects.toThrow('supprimé');
    expect(fake._dump('customers')).toHaveLength(1);
  });

  it('une nouvelle inscription repart d’une fiche neuve', async () => {
    const { fake, service, accounts } = setup({
      shipments: [{ id: 'p1', senderId: 'c1', recipientId: 'x', status: 'DELIVERED' }],
    });
    await service.deleteOwn(user());
    const view = await accounts.register(
      { fullName: 'Autre Personne', phone: CUSTOMER.phone, email: 'autre@example.com' } as never,
      'motdepasse',
    );
    expect(view.id).not.toBe('c1');
    expect(fake._dump('customers')).toHaveLength(2);
  });
});
