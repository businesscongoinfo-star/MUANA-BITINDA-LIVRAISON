import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ClientAccountsService } from './client-accounts.service.js';
import { ClientAuthGuard } from './client-auth.guard.js';
import type { FirebaseAuthService } from '../firebase/auth.service.js';
import type { FirestoreService } from '../firebase/firestore.service.js';

/**
 * Comptes clients et demandes de livraison.
 *
 * Firestore est simulé en mémoire, comme dans `shipments.service.spec.ts` :
 * `collection(...).doc(...).get()/set()`, `where(...).limit(1).get()` et le
 * `get()` de collection. Les tests portent sur les décisions qui comptent :
 * qui voit quoi, et ce qu'un client ne peut pas s'accorder lui-même.
 */
type Doc = Record<string, unknown> & { id: string };

function fakeFirestore(initial: Record<string, Doc[]> = {}) {
  const store = new Map<string, Map<string, Doc>>();
  for (const [name, docs] of Object.entries(initial)) {
    store.set(name, new Map(docs.map((doc) => [doc.id, { ...doc }])));
  }

  const docsOf = (name: string) => {
    if (!store.has(name)) store.set(name, new Map());
    return store.get(name)!;
  };

  const collection = (name: string) => {
    const docs = docsOf(name);
    return {
      doc: (id: string) => ({
        get: async () => ({
          exists: docs.has(id),
          id,
          data: () => docs.get(id),
        }),
        set: async (value: Record<string, unknown>, opts?: { merge?: boolean }) => {
          const previous = opts?.merge ? (docs.get(id) ?? {}) : {};
          docs.set(id, { ...previous, ...value, id } as Doc);
        },
      }),
      where: (_field: string, _op: string, value: unknown) => {
        const filtered = () => ({
          limit: () => ({
            get: async () => {
              const hits = [...docs.values()].filter(
                (doc) => Object.values(doc).includes(value),
              );
              return {
                empty: hits.length === 0,
                docs: hits.map((doc) => ({
                  id: doc.id,
                  data: () => doc,
                  get: (key: string) => doc[key],
                })),
              };
            },
          }),
        });
        return filtered();
      },
      get: async () => ({
        docs: [...docs.values()].map((doc) => ({
          id: doc.id,
          data: () => doc,
          get: (key: string) => doc[key],
        })),
      }),
    };
  };

  return { collection, docsOf };
}

const auth = (overrides: Partial<Record<string, unknown>> = {}) =>
  ({
    createAccount: async () => ({ uid: 'uid-nouveau', created: true }),
    verifyIdToken: async () => ({ uid: 'uid-client', email: 'client@example.com' }),
    findMember: async () => null,
    ...overrides,
  }) as unknown as FirebaseAuthService;

function mount(initial: Record<string, Doc[]>, members: unknown = null) {
  const fake = fakeFirestore(initial);
  const firestore = {
    ready: true,
    client: fake,
    newId: () => `id-${Math.random().toString(36).slice(2, 8)}`,
  } as unknown as FirestoreService;
  const mailer = {
    send: vi.fn(async (_message: unknown) => ({
      channel: 'email' as const,
      status: 'sent',
      provider: 'test',
    })),
  };
  return {
    fake,
    mailer,
    service: new ClientAccountsService(
      firestore,
      auth(members ? { findMember: async () => members } : {}),
      mailer as never,
    ),
  };
}

const CUSTOMER = {
  id: 'cust-1',
  type: 'INDIVIDUAL',
  fullName: 'Sarah Ilunga',
  phone: '+243 810 000 021',
  email: 'sarah@example.com',
  address: null,
  city: 'Brazzaville',
  country: 'CG',
  taxId: null,
  isActive: true,
  uid: 'uid-client',
  selfRegistered: true,
  searchKey: 'sarah ilunga',
  createdAt: new Date('2026-01-01'),
  updatedAt: new Date('2026-01-01'),
};

describe('ClientAccountsService — inscription', () => {
  it('refuse une inscription sans e-mail (aucun moyen de se reconnecter)', async () => {
    const { service } = mount({ customers: [] });
    await expect(
      service.register({ fullName: 'Sans Mail', phone: '+243810000099' } as never, 'motdepasse'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('refuse un mot de passe de moins de 8 caractères', async () => {
    const { service } = mount({ customers: [] });
    await expect(
      service.register(
        { fullName: 'Court', phone: '+243810000098', email: 'court@example.com' } as never,
        'court',
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('refuse un second compte sur le même e-mail (409)', async () => {
    const { service } = mount({ customers: [CUSTOMER] });
    await expect(
      service.register(
        { fullName: 'Doublon', phone: '+243810000097', email: 'SARAH@example.com' } as never,
        'motdepasse',
      ),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('refuse un second compte sur le même téléphone (409)', async () => {
    const { service } = mount({ customers: [CUSTOMER] });
    await expect(
      service.register(
        { fullName: 'Doublon', phone: '0810000021', email: 'autre@example.com' } as never,
        'motdepasse',
      ),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('crée la fiche et y inscrit l’uid Firebase', async () => {
    const { service, fake } = mount({ customers: [] });
    const view = await service.register(
      {
        fullName: 'Nouveau Client',
        phone: '+243810000096',
        email: 'Nouveau@Example.com',
        city: 'Pointe-Noire',
      } as never,
      'motdepasse',
    );

    expect(view.email).toBe('nouveau@example.com');
    const stored = [...fake.docsOf('customers').values()][0];
    expect(stored.uid).toBe('uid-nouveau');
    expect(stored.selfRegistered).toBe(true);
  });

  it('rattache une fiche créée au guichet au lieu d’en créer une seconde', async () => {
    const guichet = { ...CUSTOMER, id: 'cust-guichet', uid: null };
    const { service, fake } = mount({ customers: [guichet] });

    const view = await service.register(
      { fullName: 'Sarah Ilunga', phone: '+243810000021', email: 'sarah@example.com' } as never,
      'motdepasse',
    );

    expect(view.id).toBe('cust-guichet');
    expect(fake.docsOf('customers').size).toBe(1);
    expect(fake.docsOf('customers').get('cust-guichet')?.uid).toBe('uid-nouveau');
  });
});

describe('ClientAccountsService — accès aux données', () => {
  it('ne renvoie que les demandes du client connecté', async () => {
    const { service } = mount({
      customers: [CUSTOMER],
      delivery_requests: [
        { id: 'req-1', uid: 'uid-client', status: 'PENDING', createdAt: new Date('2026-01-02') },
        { id: 'req-2', uid: 'uid-autre', status: 'PENDING', createdAt: new Date('2026-01-03') },
      ],
    });

    const rows = await service.listOwnRequests('uid-client');
    expect(rows.map((row) => row.id)).toEqual(['req-1']);
  });

  it('crée une demande sans tarif : le devis vient de l’agence', async () => {
    const { service } = mount({ customers: [CUSTOMER], delivery_requests: [] });

    const request = await service.createRequest(
      CUSTOMER as never,
      'uid-client',
      {
        recipientName: 'Destinataire',
        recipientPhone: '+243810000095',
        description: 'Carton de tissus',
      } as never,
    );

    expect(request.status).toBe('PENDING');
    expect(request.quotedPrice).toBeNull();
    expect(request.quotedCurrency).toBeNull();
  });

  it('refuse un devis nul ou négatif', async () => {
    const { service } = mount({
      customers: [CUSTOMER],
      delivery_requests: [{ id: 'req-1', uid: 'uid-client', status: 'PENDING' }],
    });

    await expect(
      service.updateRequest('req-1', { quotedPrice: 0, quotedCurrency: 'XAF' } as never),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('exige la devise du devis (XAF ≠ XOF)', async () => {
    const { service } = mount({
      customers: [CUSTOMER],
      delivery_requests: [{ id: 'req-1', uid: 'uid-client', status: 'PENDING' }],
    });

    await expect(
      service.updateRequest('req-1', { quotedPrice: 25_000 } as never),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('enregistre le devis complet d’une demande', async () => {
    const { service } = mount({
      customers: [CUSTOMER],
      delivery_requests: [{ id: 'req-1', uid: 'uid-client', status: 'PENDING' }],
    });

    const updated = await service.updateRequest('req-1', {
      status: 'QUOTED',
      quotedPrice: 25_000,
      quotedCurrency: 'XAF',
      reply: 'Enlèvement lundi.',
    } as never);

    expect(updated).toMatchObject({
      status: 'QUOTED',
      quotedPrice: 25_000,
      quotedCurrency: 'XAF',
    });
  });
});

describe('ClientAccountsService — fiche à la première connexion', () => {
  it('crée une fiche minimale quand le compte Firebase existe sans fiche client', async () => {
    const { service, fake } = mount({ customers: [] });

    const account = await service.ensureAccount('uid-nouveau', 'nouveau@example.com');

    expect(account.email).toBe('nouveau@example.com');
    expect(fake.docsOf('customers').size).toBe(1);
    expect([...fake.docsOf('customers').values()][0].uid).toBe('uid-nouveau');
  });

  it('réutilise la fiche existante au lieu d’en créer une autre', async () => {
    const { service, fake } = mount({ customers: [CUSTOMER] });

    const account = await service.ensureAccount('uid-client', 'sarah@example.com');

    expect(account.id).toBe('cust-1');
    expect(fake.docsOf('customers').size).toBe(1);
  });

  it('refuse un compte désactivé', async () => {
    const { service } = mount({
      customers: [{ ...CUSTOMER, isActive: false }],
    });

    await expect(
      service.ensureAccount('uid-client', 'sarah@example.com'),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('permet de renseigner son téléphone après coup', async () => {
    const { service, fake } = mount({
      customers: [{ ...CUSTOMER, phone: '' }],
    });

    const account = await service.updateOwnAccount('uid-client', 'sarah@example.com', {
      phone: '+243 810 000 031',
    });

    expect(account.phone).toBe('+243 810 000 031');
    expect(fake.docsOf('customers').get('cust-1')?.phone).toBe('+243 810 000 031');
  });
});

describe('ClientAuthGuard', () => {
  const context = (headers: Record<string, string>) =>
    ({
      switchToHttp: () => ({
        getRequest: () => ({ headers }),
      }),
    }) as never;

  it('refuse une requête sans jeton (401)', async () => {
    const guard = new ClientAuthGuard(auth());
    await expect(guard.canActivate(context({}))).rejects.toThrow(/Connectez-vous/);
  });

  it('accepte un client sans fiche équipe, sans lui donner de rôle', async () => {
    const request: Record<string, unknown> = { headers: { authorization: 'Bearer jeton' } };
    const guard = new ClientAuthGuard(auth());
    const ctx = {
      switchToHttp: () => ({ getRequest: () => request }),
    } as never;

    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect((request.user as { role: string | null }).role).toBeNull();
    expect((request.user as { memberId: string | null }).memberId).toBeNull();
  });

  it('refuse un compte client désactivé côté équipe', async () => {
    const guard = new ClientAuthGuard(
      auth({ findMember: async () => ({ id: 'u1', isActive: false, role: 'AGENT' }) }),
    );
    await expect(
      guard.canActivate(context({ authorization: 'Bearer jeton' })),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});

describe('garanties', () => {
  beforeEach(() => {
    // Les tests ne doivent jamais dépendre du backend de démonstration.
  });

  it('une demande inconnue est introuvable', async () => {
    const { service } = mount({ customers: [CUSTOMER], delivery_requests: [] });
    await expect(
      service.updateRequest('inconnue', { status: 'REVIEWING' } as never),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('ClientAccountsService — vérification d’e-mail', () => {
  it('envoie le code, refuse un code faux, confirme le bon', async () => {
    const { service, mailer } = mount({ customers: [] });
    await service.register(
      {
        fullName: 'Sarah Ilunga',
        phone: '+243810000042',
        email: 'vérif@example.com',
        city: 'Brazzaville',
      } as never,
      'motdepasse123',
    );
    expect(mailer.send).toHaveBeenCalledTimes(1);
    const message = mailer.send.mock.calls[0][0] as { subject: string; text: string };
    expect(message.subject).toContain('identifiants');
    const matched = message.text.match(/Code de vérification[^:]*: (\d{6})/);
    expect(matched).not.toBeNull();
    const code = matched![1];

    await expect(service.verifyEmail('vérif@example.com', '999999')).rejects.toThrow(
      /incorrect/i,
    );
    const result = await service.verifyEmail('vérif@example.com', code);
    expect(result.verified).toBe(true);

    // Déjà confirmée : plus aucun renvoi.
    await service.resendVerification('vérif@example.com');
    expect(mailer.send).toHaveBeenCalledTimes(1);
  });
});
