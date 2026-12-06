import { describe, expect, it, vi, afterEach } from 'vitest';
import { emailAddress, MailerService } from './mailer.service.js';

/**
 * Transport e-mail : les points qui cassaient en production.
 *
 * Un « envoyé » n'a de valeur que si le fournisseur l'a accepté : on teste donc
 * le diagnostic (domaine non vérifié, clé absente) et l'extraction de l'adresse
 * source, pas seulement la présence d'une variable d'environnement.
 */

const firestore = {} as never;

describe('emailAddress', () => {
  it('extrait l’adresse d’un champ « Nom <adresse> »', () => {
    expect(
      emailAddress('Muana Bitinda Logistique <contact@muana-bitinda.com>'),
    ).toBe('contact@muana-bitinda.com');
  });

  it('accepte une adresse nue', () => {
    expect(emailAddress('onboarding@resend.dev')).toBe('onboarding@resend.dev');
  });
});

describe('MailerService', () => {
  const original = { ...process.env };

  afterEach(() => {
    process.env = { ...original };
    vi.unstubAllGlobals();
  });

  it('refuse proprement quand aucun transport n’est configuré', async () => {
    delete process.env.SMTP_HOST;
    delete process.env.RESEND_API_KEY;

    const mailer = new MailerService(firestore);
    const result = await mailer.sendTest('client@example.com');

    expect(result.sent).toBe(false);
    expect(result.provider).toBe('aucun');
    expect(result.error).toContain('RESEND_API_KEY');
  });

  it('remonte le message d’erreur exact de Resend', async () => {
    process.env.RESEND_API_KEY = 're_test';
    process.env.MAIL_FROM = 'Muana Bitinda <contact@muana-bitinda.com>';
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: false,
        status: 403,
        json: async () => ({ message: 'The domain is not verified.' }),
      })),
    );

    const mailer = new MailerService(firestore);
    const result = await mailer.sendTest('client@example.com');

    expect(result.sent).toBe(false);
    expect(result.provider).toBe('resend');
    expect(result.from).toContain('contact@muana-bitinda.com');
    expect(result.error).toBe('The domain is not verified.');
  });

  it('signale le bac à sable et renvoie l’identifiant d’envoi', async () => {
    process.env.RESEND_API_KEY = 're_test';
    process.env.MAIL_FROM = 'Muana Bitinda <onboarding@resend.dev>';
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ id: 're_123' }),
    }));
    vi.stubGlobal('fetch', fetchMock);

    const mailer = new MailerService(firestore);
    const result = await mailer.sendTest('client@example.com');

    expect(result.sent).toBe(true);
    expect(result.sandbox).toBe(true);
    expect(result.id).toBe('re_123');

    // L'expéditeur envoyé à Resend est bien celui affiché dans les Réglages.
    const body = JSON.parse(
      String(
        (fetchMock.mock.calls[0] as unknown[] as [string, RequestInit])[1].body,
      ),
    );
    expect(body.from).toBe('Muana Bitinda <onboarding@resend.dev>');
    expect(body.to).toEqual(['client@example.com']);
  });
});
