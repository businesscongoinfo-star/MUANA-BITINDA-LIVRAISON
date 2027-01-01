import { createDecipheriv, hkdfSync } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { generateRequestDetails } from 'web-push';
import {
  asFirestoreService,
  createFakeFirestore,
} from '../test/fake-firestore.js';
import { phone, RecordedPush } from '../test/push-stub.js';
import {
  accountReadyAlert,
  newOrderAlert,
  parcelAlert,
  supportRequestAlert,
} from './push-texts.js';

const NUMBER = 'MB-2027-000001';
const shipment = { trackingNumber: NUMBER, recipientId: 'c1', senderId: 'c2' };
const ready = accountReadyAlert('/compte/espace');

function setup(data: Record<string, { id: string }[]> = {}) {
  const fake = createFakeFirestore({
    customers: [
      { id: 'c1', uid: 'marie', email: 'marie@exemple.cg' },
      { id: 'c2', uid: null },
    ],
    users: [
      { id: 'boss', role: 'SUPER_ADMIN', isActive: true },
      { id: 'agent', role: 'COURIER', isActive: true },
      { id: 'parti', role: 'SUPER_ADMIN', isActive: false },
    ],
    ...data,
  } as never);
  return { fake, push: new RecordedPush(asFirestoreService(fake)) };
}

const devices = (fake: ReturnType<typeof createFakeFirestore>) =>
  fake._dump('push_subscriptions');

beforeEach(() => {
  process.env.MB_DATA_BACKEND = 'firestore';
});

describe('clés du site', () => {
  it('une seule paire, même demandée par deux serveurs à la fois', async () => {
    const { fake, push } = setup();
    const other = new RecordedPush(asFirestoreService(fake));
    const [one, two] = await Promise.all([push.publicKey(), other.publicKey()]);
    expect(one).toBe(two);
    expect(Buffer.from(one, 'base64url')).toHaveLength(65);
  });
});

describe('chiffrement', () => {
  it('le téléphone, et lui seul, relit l’alerte (RFC 8291)', async () => {
    const { push } = setup();
    const { ecdh, secret, subscription } = phone('a');
    await push.follow(subscription, 'fr', NUMBER);
    const [{ payload, options }] = push.take();

    const request = generateRequestDetails(
      subscription,
      JSON.stringify(payload),
      options,
    );
    const body = request.body as Buffer;
    const salt = body.subarray(0, 16);
    const keyLength = body[20];
    const serverKey = body.subarray(21, 21 + keyLength);
    const cipher = body.subarray(21 + keyLength);
    const derive = (ikm: Buffer, salted: Buffer, info: Buffer, size: number) =>
      Buffer.from(hkdfSync('sha256', ikm, salted, info, size));
    const ikm = derive(
      ecdh.computeSecret(serverKey),
      secret,
      Buffer.concat([
        Buffer.from('WebPush: info\0'),
        ecdh.getPublicKey(),
        serverKey,
      ]),
      32,
    );
    const key = derive(
      ikm,
      salt,
      Buffer.from('Content-Encoding: aes128gcm\0'),
      16,
    );
    const nonce = derive(
      ikm,
      salt,
      Buffer.from('Content-Encoding: nonce\0'),
      12,
    );
    const decipher = createDecipheriv('aes-128-gcm', key, nonce);
    decipher.setAuthTag(cipher.subarray(-16));
    const clear = Buffer.concat([
      decipher.update(cipher.subarray(0, -16)),
      decipher.final(),
    ]);
    // L'octet 2 marque la fin du texte.
    expect(
      JSON.parse(clear.subarray(0, clear.lastIndexOf(2)).toString()),
    ).toEqual(payload);
    expect(request.headers.Authorization).toMatch(/^vapid t=/);
  });
});

describe('suivre un colis sans compte', () => {
  it('confirme aussitôt, puis annonce chaque étape dans la langue choisie', async () => {
    const { push } = setup();
    const { subscription } = phone('a');
    expect(await push.follow(subscription, 'en', NUMBER.toLowerCase())).toEqual(
      {
        active: true,
        delivered: true,
      },
    );
    expect(push.take()[0].payload.body).toContain('Alerts are on');
    expect(await push.follows(subscription.endpoint, NUMBER)).toBe(true);

    await push.parcel(shipment, 'OUT_FOR_DELIVERY');
    expect(push.take()[0].payload).toEqual({
      title: `Parcel ${NUMBER}`,
      body: 'Your parcel is out for delivery. Keep your phone close.',
      url: `/suivi?numero=${NUMBER}`,
      tag: `colis-${NUMBER}`,
      lang: 'en',
    });
  });

  it('ne dit pas les incidents, que la page de suivi n’annonce pas', async () => {
    const { push } = setup();
    await push.follow(phone('a').subscription, 'fr', NUMBER);
    push.take();
    await push.parcel(shipment, 'INCIDENT');
    expect(push.take()).toEqual([]);
  });

  it('efface le téléphone une fois le colis livré', async () => {
    const { fake, push } = setup();
    await push.follow(phone('a').subscription, 'fr', NUMBER);
    await push.parcel(shipment, 'DELIVERED');
    expect(push.take()).toHaveLength(2);
    expect(devices(fake)).toEqual([]);
  });

  it('s’arrête quand on le demande', async () => {
    const { fake, push } = setup();
    const { subscription } = phone('a');
    await push.follow(subscription, 'fr', NUMBER);
    await push.follow(subscription, 'fr', 'MB-2027-000002');
    await push.unfollow(subscription.endpoint, NUMBER);
    expect(devices(fake)[0]).toMatchObject({ parcels: ['MB-2027-000002'] });
    push.take();
    await push.parcel(shipment, 'IN_TRANSIT');
    expect(push.take()).toEqual([]);
  });
});

describe('alertes d’un compte', () => {
  it('une seule alerte pour qui suit son propre colis', async () => {
    const { push } = setup();
    const { subscription } = phone('a');
    await push.follow(subscription, 'fr', NUMBER);
    await push.linkAccount(
      subscription,
      'fr',
      { uid: 'marie', memberId: null },
      ready,
    );
    push.take();
    await push.parcel(shipment, 'IN_TRANSIT');
    expect(push.take()).toHaveLength(1);
    await push.parcel(shipment, 'INCIDENT');
    expect(push.take()).toHaveLength(1);
  });

  it('la déconnexion coupe les alertes du compte, pas le colis suivi', async () => {
    const { push } = setup();
    const { subscription } = phone('a');
    await push.follow(subscription, 'fr', NUMBER);
    await push.linkAccount(
      subscription,
      'fr',
      { uid: 'marie', memberId: null },
      ready,
    );
    await push.unlinkAccount(subscription.endpoint);
    push.take();
    await push.toUsers(['marie'], ready);
    expect(push.take()).toEqual([]);
    expect(await push.follows(subscription.endpoint, NUMBER)).toBe(true);
  });

  it('un téléphone partagé ne montre plus les nouvelles du compte précédent', async () => {
    const { push } = setup();
    const { subscription } = phone('a');
    await push.linkAccount(
      subscription,
      'fr',
      { uid: 'marie', memberId: null },
      ready,
    );
    expect(await push.linkedTo(subscription.endpoint, 'paul')).toBe(false);
    push.take();
    await push.toUsers(['marie'], ready);
    expect(push.take()).toEqual([]);
  });

  it('l’essai est refusé pour le téléphone d’un autre', async () => {
    const { push } = setup();
    const { subscription } = phone('a');
    await push.linkAccount(
      subscription,
      'fr',
      { uid: 'marie', memberId: null },
      ready,
    );
    await expect(
      push.test(subscription.endpoint, 'paul', ready),
    ).rejects.toThrow(/pas activées/);
  });

  it('une commande prévient le compte de même adresse', async () => {
    const { push } = setup();
    const { subscription } = phone('a');
    await push.linkAccount(
      subscription,
      'fr',
      { uid: 'marie', memberId: null },
      ready,
    );
    push.take();
    await push.toCustomerEmail(
      ' Marie@exemple.cg ',
      newOrderAlert('CMD-1', '/x'),
    );
    expect(push.take()).toHaveLength(1);
  });

  it('un compte supprimé n’a plus de téléphone', async () => {
    const { fake, push } = setup();
    await push.linkAccount(
      phone('a').subscription,
      'fr',
      { uid: 'marie', memberId: null },
      ready,
    );
    await push.forgetUser('marie');
    expect(devices(fake)).toEqual([]);
  });
});

describe('personnel', () => {
  async function team() {
    const context = setup();
    for (const id of ['boss', 'agent', 'parti']) {
      await context.push.linkAccount(
        phone(id).subscription,
        'fr',
        { uid: `u-${id}`, memberId: id },
        ready,
      );
    }
    context.push.take();
    return context;
  }

  it('ne prévient que ceux qui ont le droit d’agir et sont encore en poste', async () => {
    const { push } = await team();
    await push.toTeam('support.manage', supportRequestAlert('SUP-1'));
    expect(push.take().map((item) => item.endpoint.split('/').pop())).toEqual([
      'boss',
    ]);
    await push.toMembers(['agent', 'parti'], supportRequestAlert('SUP-1'));
    expect(push.take().map((item) => item.endpoint.split('/').pop())).toEqual([
      'agent',
    ]);
  });
});

describe('téléphones perdus', () => {
  it('une adresse disparue est effacée, une panne ne l’est pas', async () => {
    const { fake, push } = setup();
    const gone = phone('parti').subscription;
    const down = phone('panne').subscription;
    await push.follow(gone, 'fr', NUMBER);
    await push.follow(down, 'fr', NUMBER);
    push.refusals.set(gone.endpoint, 410).set(down.endpoint, 503);
    await push.parcel(shipment, 'IN_TRANSIT');
    expect(devices(fake).map((device) => device.endpoint)).toEqual([
      down.endpoint,
    ]);
    expect(await push.follow(gone, 'fr', NUMBER)).toEqual({
      active: false,
      delivered: false,
    });
  });

  it('une nouvelle adresse reprend les suivis de l’ancienne', async () => {
    const { fake, push } = setup();
    const before = phone('avant').subscription;
    const after = phone('apres').subscription;
    await push.follow(before, 'pt', NUMBER);
    expect(await push.rotate(before.endpoint, after)).toEqual({ active: true });
    expect(devices(fake)).toHaveLength(1);
    expect(devices(fake)[0]).toMatchObject({
      endpoint: after.endpoint,
      parcels: [NUMBER],
      locale: 'pt',
    });
    expect(await push.rotate('https://inconnu', after)).toEqual({
      active: false,
    });
  });
});

describe('adresses refusées', () => {
  it.each([
    'http://fcm.googleapis.com/fcm/send/x',
    'https://169.254.169.254/latest/meta-data',
    'https://localhost/x',
    'https://fcm.googleapis.com.exemple.test/x',
    'https://fcm.googleapis.com:8443/x',
    'https://moi@fcm.googleapis.com/x',
    'https://exemple-push.apple.com.test/x',
    'pas une adresse',
  ])('%s', async (endpoint) => {
    const { push } = setup();
    const { subscription } = phone('a');
    await expect(
      push.follow({ ...subscription, endpoint }, 'fr', NUMBER),
    ).rejects.toThrow(/ne permet pas/);
    expect(push.take()).toEqual([]);
  });

  it.each([
    'https://updates.push.services.mozilla.com/wpush/v2/x',
    'https://web.push.apple.com/x',
    'https://wns2-par02p.notify.windows.com/w/?token=x',
  ])('accepte %s', async (endpoint) => {
    const { push } = setup();
    const { subscription } = phone('a');
    expect(
      await push.follow({ ...subscription, endpoint }, 'fr', NUMBER),
    ).toMatchObject({
      active: true,
    });
  });
});

describe('textes', () => {
  it('une étape sans intérêt ne fait sonner personne', () => {
    expect(parcelAlert(NUMBER, 'PENDING')).toBeNull();
  });
});
