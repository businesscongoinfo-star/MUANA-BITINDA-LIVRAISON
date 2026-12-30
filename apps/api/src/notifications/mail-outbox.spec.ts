import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { asFirestoreService, createFakeFirestore } from '../test/fake-firestore.js';
import { IntegrationsService } from '../site/integrations.service.js';
import { MailerService, type MailRecord } from './mailer.service.js';

/** Ce que doit tenir l'envoi : rien de perdu, rien en double, rien de secret en base. */

const message = { to: 'awa@example.com', subject: 'Votre commande', html: '<p>x</p>', text: 'x' };
const MINUTE = 60_000;

type Reply = { status: number; body: unknown };
const ok: Reply = { status: 201, body: { messageId: '<id-1>' } };
const down: Reply = { status: 500, body: { message: 'Internal error' } };

function build(replies: Reply[] = []) {
  const fake = createFakeFirestore();
  const firestore = asFirestoreService(fake) as never;
  const integrations = new IntegrationsService(firestore);
  const calls: { url: string; headers: Record<string, string>; body: any }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, headers: init.headers as never, body: JSON.parse(String(init.body)) });
      const reply = replies.shift() ?? ok;
      return Response.json(reply.body, { status: reply.status });
    }),
  );
  const mails = () => fake._dump('mails') as unknown as MailRecord[];
  return { mailer: new MailerService(firestore, integrations), integrations, calls, mails, fake };
}

const connect = (integrations: IntegrationsService) =>
  integrations.update({
    email: { provider: 'brevo', apiKey: 'k-1', fromName: 'NATAPHIL', fromEmail: 'contact@nataphil.test' },
  });

describe('Envoi et relance des e-mails', () => {
  const env = { ...process.env };
  beforeEach(() => {
    for (const key of ['BREVO_API_KEY', 'RESEND_API_KEY', 'SMTP_HOST', 'MAIL_FROM', 'RESEND_FROM']) {
      delete process.env[key];
    }
    vi.useFakeTimers({ toFake: ['Date'] });
  });
  afterEach(() => {
    process.env = { ...env };
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('envoie par Brevo avec la clé saisie dans les Réglages', async () => {
    const { mailer, integrations, calls, mails, fake } = build();
    await fake.collection('meta').doc('site').set({ email: 'bureau@nataphil.test', phone: '+242 06 1' });
    await connect(integrations);
    const outcome = await mailer.send(message);

    expect(outcome).toMatchObject({ status: 'sent', provider: 'brevo', id: '<id-1>' });
    expect(calls[0].url).toBe('https://api.brevo.com/v3/smtp/email');
    expect(calls[0].headers['api-key']).toBe('k-1');
    expect(calls[0].body).toMatchObject({
      sender: { email: 'contact@nataphil.test', name: 'NATAPHIL' },
      to: [{ email: 'awa@example.com' }],
      replyTo: { email: 'bureau@nataphil.test' },
    });
    expect(mails()[0]).toMatchObject({ status: 'SENT', attempts: 1, payload: null });
    // L'écran ne reçoit jamais la clé.
    expect(JSON.stringify(await integrations.readStatus())).not.toContain('k-1');
  });

  it('garde un message refusé et le renvoie à l’heure prévue, une seule fois', async () => {
    const { mailer, integrations, calls, mails } = build([down, ok]);
    await connect(integrations);
    await mailer.send({ ...message, attachments: [{ filename: 'a.pdf', content: Buffer.from('pdf'), contentType: 'application/pdf' }] });
    expect(mails()[0]).toMatchObject({ status: 'WAITING', attempts: 1, error: 'Internal error' });

    await mailer.flush();
    expect(calls).toHaveLength(1);

    vi.setSystemTime(Date.now() + 6 * MINUTE);
    await Promise.all([mailer.flush(), mailer.resend(mails()[0].id).catch(() => null)]);
    expect(calls).toHaveLength(2);
    expect(calls[1].body.attachment[0]).toEqual({ name: 'a.pdf', content: Buffer.from('pdf').toString('base64') });
    expect(mails()[0]).toMatchObject({ status: 'SENT', attempts: 2, payload: null });
  });

  it('attend sans fournisseur, puis part dès que la clé est saisie', async () => {
    const { mailer, integrations, mails } = build();
    expect((await mailer.send(message)).status).toBe('skipped');
    expect(mails()[0]).toMatchObject({ status: 'WAITING', attempts: 0 });
    await connect(integrations);
    expect(await mailer.flush({ force: true })).toEqual({ sent: 1, waiting: 0 });
    expect(mails()[0].status).toBe('SENT');
  });

  it('abandonne un message trop ancien au lieu d’annoncer une vieille nouvelle', async () => {
    const { mailer, integrations, calls, mails } = build();
    await mailer.send(message);
    await connect(integrations);
    vi.setSystemTime(Date.now() + 49 * 60 * MINUTE);
    await mailer.flush();
    expect(calls).toHaveLength(0);
    expect(mails()[0].status).toBe('FAILED');
  });

  it('reprend un envoi coupé par un arrêt du serveur', async () => {
    const { mailer, integrations, calls, mails, fake } = build();
    await mailer.send(message);
    await connect(integrations);
    await fake.collection('mails').doc(mails()[0].id).set(
      { status: 'SENDING', nextAttemptAt: new Date(Date.now() + 10 * MINUTE) },
      { merge: true },
    );
    await mailer.flush({ force: true });
    expect(calls).toHaveLength(0);
    vi.setSystemTime(Date.now() + 11 * MINUTE);
    await mailer.flush();
    expect(calls).toHaveLength(1);
  });

  it('n’écrit jamais un mot de passe ou un code en base', async () => {
    const { mailer, fake } = build();
    await mailer.send({ ...message, text: 'MotDePasse-1', html: 'MotDePasse-1', retry: false });
    expect(JSON.stringify(fake._dump('mails'))).not.toContain('MotDePasse-1');
    expect(fake._dump('mails')[0].status).toBe('FAILED');
  });

  it('passe au fournisseur suivant quand le premier refuse', async () => {
    process.env.RESEND_API_KEY = 're_1';
    process.env.MAIL_FROM = 'NATAPHIL <contact@nataphil.test>';
    const { mailer, integrations, calls } = build([
      { status: 401, body: { message: 'Key not found' } },
      { status: 200, body: { id: 're_9' } },
    ]);
    await connect(integrations);
    expect(await mailer.send(message)).toMatchObject({ status: 'sent', provider: 'resend' });
    expect(calls.map((call) => new URL(call.url).host)).toEqual(['api.brevo.com', 'api.resend.com']);
  });

  it('n’insiste pas sur une adresse invalide', async () => {
    const { mailer, integrations, calls, mails } = build();
    await connect(integrations);
    await mailer.send({ ...message, to: 'pas une adresse' });
    expect(calls).toHaveLength(0);
    expect(mails()[0]).toMatchObject({ status: 'FAILED', reason: 'invalid_recipient' });
  });

  it('distingue un serveur non autorisé d’une mauvaise clé', async () => {
    const { mailer, integrations } = build([
      { status: 401, body: { message: 'We have detected you are using an unrecognised IP address' } },
    ]);
    await connect(integrations);
    expect((await mailer.send(message)).reason).toBe('ip_blocked');
  });

  it('demande la clé et l’expéditeur, et oublie la clé à la déconnexion', async () => {
    const { integrations } = build();
    await expect(
      integrations.update({ email: { provider: 'brevo', apiKey: 'k' } }),
    ).rejects.toThrow('adresse d’expéditeur');
    await connect(integrations);
    await integrations.update({ email: { provider: 'brevo', replyTo: '', teamEmail: 'eq@nataphil.test' } });
    expect((await integrations.mailConfig()).teamTo).toBe('eq@nataphil.test');
    expect((await integrations.readStatus()).email.configured).toBe(true);
    await integrations.update({ email: { disconnect: true } });
    expect((await integrations.readStatus()).email).toMatchObject({ configured: false, saved: { apiKeySet: false } });
  });

  it('liste le journal du plus récent au plus ancien, sans le contenu', async () => {
    const { mailer } = build();
    await mailer.send(message);
    vi.setSystemTime(Date.now() + MINUTE);
    await mailer.send({ ...message, subject: 'Second' });
    const rows = await mailer.journal();
    expect(rows.map((row) => row.subject)).toEqual(['Second', 'Votre commande']);
    expect(rows[0]).not.toHaveProperty('payload');
    expect(rows[0].canResend).toBe(true);
  });
});
