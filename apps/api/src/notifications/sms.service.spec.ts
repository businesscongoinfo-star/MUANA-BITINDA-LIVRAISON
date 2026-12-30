import { afterEach, describe, expect, it, vi } from 'vitest';
import { toE164 } from '../common/phone-e164.js';
import { SmsService, plainSms } from './sms.service.js';

const serviceWith = (credentials: unknown) =>
  new SmsService({ smsCredentials: async () => credentials } as never);
const reply = (status: number, body: unknown) => {
  const fetchMock = vi.fn(async (_url: string, _init: RequestInit) =>
    Response.json(body, { status }),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};

afterEach(() => vi.unstubAllGlobals());

describe('Numéros', () => {
  it('garde le zéro des numéros congolais, sous toutes les écritures', () => {
    for (const raw of [
      '06 123 45 67',
      '+242 06 123 45 67',
      '242061234567',
      '00242061234567',
      '6 123 45 67',
    ]) {
      expect(toE164(raw)).toBe('+242061234567');
    }
    expect(toE164('+234 803 123 4567')).toBe('+2348031234567');
    expect(toE164('06 123')).toBeNull();
    expect(toE164('')).toBeNull();
  });
});

describe('Fournisseurs SMS', () => {
  it('Africa’s Talking : un 201 avec un numéro refusé est un échec', async () => {
    const at = { provider: 'africastalking', accountSid: 'nataphil', authToken: 'k', from: '' };
    const fetchMock = reply(201, {
      SMSMessageData: { Message: 'Sent to 0/1', Recipients: [{ statusCode: 406, status: 'UserInBlacklist' }] },
    });
    expect(await serviceWith(at).send('06 123 45 67', 'Bonjour')).toMatchObject({
      status: 'failed',
      error: 'UserInBlacklist',
    });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.africastalking.com/version1/messaging');
    expect(Object.fromEntries(init.body as URLSearchParams)).toEqual({
      username: 'nataphil',
      to: '+242061234567',
      message: 'Bonjour',
    });
    reply(201, { SMSMessageData: { Recipients: [{ statusCode: 101, status: 'Success' }] } });
    expect((await serviceWith(at).send('06 123 45 67', 'Bonjour')).status).toBe('sent');
  });

  it('Brevo : expéditeur, clé et message d’erreur', async () => {
    const brevo = { provider: 'brevo', accountSid: '', authToken: 'k', from: 'NATAPHIL' };
    const fetchMock = reply(402, { code: 'not_enough_credits', message: 'Crédit épuisé' });
    expect(await serviceWith(brevo).send('06 123 45 67', 'Bonjour')).toMatchObject({
      status: 'failed',
      error: 'Crédit épuisé',
    });
    expect(JSON.parse(String(fetchMock.mock.calls[0][1].body))).toMatchObject({
      sender: 'NATAPHIL',
      recipient: '242061234567',
    });
  });

  it('sans fournisseur : rien ne part, et on le dit', async () => {
    expect((await serviceWith(null).send('06 123 45 67', 'x')).status).toBe('skipped');
  });

  it('écrit le message sans caractère qui en double le prix', () => {
    expect(plainSms('Colis prêt : Dubaï → Kinshasa — « reçu »')).toBe(
      'Colis pret : Dubai > Kinshasa - "recu"',
    );
    expect(plainSms('Arrivé à Pointe-Noire')).toBe('Arrivé à Pointe-Noire');
  });
});
