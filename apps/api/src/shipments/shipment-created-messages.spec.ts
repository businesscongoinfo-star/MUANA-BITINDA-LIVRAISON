import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { asFirestoreService, createFakeFirestore } from '../test/fake-firestore.js';
import { MailerService } from '../notifications/mailer.service.js';
import { NotificationQueueService } from '../notifications/notification-queue.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { SmsService } from '../notifications/sms.service.js';
import { IntegrationsService } from '../site/integrations.service.js';
import { SiteService } from '../site/site.service.js';
import { ShipmentsService } from './shipments.service.js';

/** À l'enregistrement, chacun est prévenu une fois : ni oubli, ni doublon. */

const agency = (id: string, city: string, country: string) => ({
  id,
  code: id.toUpperCase(),
  name: `Agence ${city}`,
  city,
  country,
  type: 'AGENCY',
  isActive: true,
});

async function register(people: { sender: object; recipient: object }, enabled = true) {
  const firestore = asFirestoreService(
    createFakeFirestore({
      agencies: [agency('bzv', 'Brazzaville', 'CG'), agency('pnr', 'Pointe-Noire', 'CG')],
      meta: [
        {
          id: 'integrations',
          sms: { enabled, provider: 'africastalking', accountSid: 'nata', authToken: 'k' },
        },
      ],
    } as never),
  ) as never;
  let serial = 0;
  Object.assign(firestore, { newId: () => `doc-${(serial += 1)}` });
  const mailer = new MailerService(firestore);
  const mails: string[] = [];
  vi.spyOn(mailer, 'send').mockImplementation(async (mail) => {
    mails.push(String(mail.to));
    return { sent: true } as never;
  });
  const texts: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init: RequestInit) => {
      texts.push((init.body as URLSearchParams).get('to')!);
      return Response.json(
        { SMSMessageData: { Recipients: [{ statusCode: 101 }] } },
        { status: 201 },
      );
    }),
  );
  const sms = new SmsService(new IntegrationsService(firestore));
  const service = new ShipmentsService(
    firestore,
    new NotificationsService(mailer, sms, firestore, new SiteService(firestore)),
    new NotificationQueueService(firestore, mailer, sms),
  );
  await service.create(
    {
      ...people,
      originAgencyId: 'bzv',
      destinationAgencyId: 'pnr',
      originCountry: 'CG',
      destinationCountry: 'CG',
    } as never,
    { role: 'SUPER_ADMIN', memberId: 'chef', agencyId: null },
  );
  // Les envois partent après la réponse : on leur laisse le temps.
  await new Promise((resolve) => setTimeout(resolve, 150));
  return { mails: mails.sort(), texts: texts.sort() };
}

describe('Enregistrement d’un colis', () => {
  beforeEach(() => vi.stubEnv('MB_DATA_BACKEND', 'firestore'));
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('prévient l’expéditeur et le destinataire, par e-mail et par SMS', async () => {
    const sent = await register({
      sender: { fullName: 'Paul Mabiala', phone: '06 111 11 11', email: 'paul@exemple.cg' },
      recipient: { fullName: 'Sarah Ilunga', phone: '05 222 22 22', email: 'sarah@exemple.cg' },
    });
    expect(sent.texts).toEqual(['+242052222222', '+242061111111']);
    expect(sent.mails).toEqual(['paul@exemple.cg', 'sarah@exemple.cg']);
  });

  it('un numéro et une adresse partagés ne reçoivent qu’un message', async () => {
    const sent = await register({
      sender: { fullName: 'Boutique Ilunga', phone: '+242 05 222 22 22', email: 'sarah@exemple.cg' },
      recipient: { fullName: 'Sarah Ilunga', phone: '05 222 22 22', email: 'sarah@exemple.cg' },
    });
    expect(sent.texts).toEqual(['+242052222222']);
    expect(sent.mails).toEqual(['sarah@exemple.cg']);
  });

  it('SMS désactivés dans Réglages : aucun SMS, les e-mails partent', async () => {
    const sent = await register(
      {
        sender: { fullName: 'Paul Mabiala', phone: '06 111 11 11', email: 'paul@exemple.cg' },
        recipient: { fullName: 'Sarah Ilunga', phone: '05 222 22 22', email: 'sarah@exemple.cg' },
      },
      false,
    );
    expect(sent.texts).toEqual([]);
    expect(sent.mails).toHaveLength(2);
  });
});
