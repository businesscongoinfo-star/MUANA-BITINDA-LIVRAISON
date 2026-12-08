import { describe, expect, it } from 'vitest';
import { QuotesService } from './quotes.service.js';
import { asFirestoreService, createFakeFirestore } from '../test/fake-firestore.js';
import type { MailerService } from '../notifications/mailer.service.js';
import type { SiteService } from '../site/site.service.js';

/**
 * Demandes de devis : ce qui est promis au visiteur.
 *
 * Trois points sont tenus par ces tests :
 *  - une demande déposée est **vraiment** écrite en base et reçoit une
 *    référence lisible ;
 *  - le client et l'équipe sont prévenus, sans que l'enregistrement dépende
 *    de l'e-mail ;
 *  - le champ piège et le suivi commercial (statuts, montant) se comportent
 *    comme convenu côté serveur.
 */

function build(mailStatus: 'sent' | 'failed' = 'sent') {
  const fake = createFakeFirestore();
  const mails: { to: string; subject: string }[] = [];
  const mailer = {
    send: async (message: { to: string; subject: string }) => {
      mails.push(message);
      return { channel: 'email', status: mailStatus, provider: 'test' };
    },
  } as unknown as MailerService;
  const site = {
    read: async () => ({
      phone: '+242 06 417 79 09',
      email: 'contact@muana-bitinda.test',
      supportEmail: 'support@muana-bitinda.test',
    }),
  } as unknown as SiteService;

  return {
    service: new QuotesService(asFirestoreService(fake) as never, mailer, site),
    fake,
    mails,
  };
}

const dto = {
  fullName: 'Alice Makosso',
  phone: '+242061234567',
  email: 'Alice@Example.COM',
  originCountry: 'CN',
  originCity: 'Guangzhou',
  destinationCountry: 'CG',
  destinationCity: 'Brazzaville',
  goodsType: 'Textile',
  packages: 12,
  weightKg: 340,
  volumeM3: 2.5,
  mode: 'AIR' as const,
  description: 'Cartons de vêtements',
};

describe('QuotesService', () => {
  it('enregistre la demande et génère une référence DEV-AAAA-NNNNNN', async () => {
    const { service, fake } = build();

    const result = await service.create(dto);

    expect(result.accepted).toBe(true);
    expect(result.reference).toMatch(/^DEV-\d{4}-\d{6}$/);

    const [stored] = fake._dump('quotes');
    expect(stored.fullName).toBe('Alice Makosso');
    // L'e-mail est normalisé : la relance ne dépend pas de la casse saisie.
    expect(stored.email).toBe('alice@example.com');
    expect(stored.status).toBe('NEW');
    expect(stored.reference).toBe(result.reference);
  });

  it('prévient le client et l’équipe, et n’expose pas le support au client', async () => {
    const { service, mails } = build();

    await service.create(dto);

    expect(mails.map((mail) => mail.to)).toEqual([
      'alice@example.com',
      'support@muana-bitinda.test',
    ]);
    expect(mails[0].subject).toContain('devis');
  });

  it('conserve la demande même si l’e-mail échoue', async () => {
    const { service, fake } = build('failed');

    const result = await service.create(dto);

    expect(result.accepted).toBe(true);
    expect(result.email).toBe('failed');
    expect(fake._dump('quotes')).toHaveLength(1);
  });

  it('ignore silencieusement une soumission avec champ piège rempli', async () => {
    const { service, fake, mails } = build();

    const result = await service.create({ ...dto, company: 'Robots SARL' });

    expect(result.accepted).toBe(false);
    expect(fake._dump('quotes')).toHaveLength(0);
    expect(mails).toHaveLength(0);
  });

  it('donne deux références différentes à deux demandes successives', async () => {
    const { service } = build();

    const first = await service.create(dto);
    const second = await service.create({ ...dto, email: 'bob@example.com' });

    expect(first.reference).not.toBe(second.reference);
  });

  it('fait avancer le statut sans écraser les autres champs', async () => {
    const { service, fake } = build();
    const created = await service.create(dto);

    await service.update(created.id!, {
      status: 'QUOTED',
      quotedAmount: 1_250_000,
      currency: 'xaf',
      internalNote: 'Client pressé',
    });

    const [stored] = fake._dump('quotes');
    expect(stored.status).toBe('QUOTED');
    expect(stored.quotedAmount).toBe(1_250_000);
    expect(stored.currency).toBe('XAF');
    expect(stored.internalNote).toBe('Client pressé');
    expect(stored.fullName).toBe('Alice Makosso');
  });

  it('compte les demandes par statut pour le tableau de bord', async () => {
    const { service } = build();
    await service.create(dto);

    const stats = await service.stats();
    expect(stats.total).toBe(1);
    expect(stats.NEW).toBe(1);
  });

  it('refuse une demande inconnue à la modification', async () => {
    const { service } = build();
    await expect(service.update('inconnu', { status: 'WON' })).rejects.toThrow();
  });
});
