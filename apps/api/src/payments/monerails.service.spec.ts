import { afterEach, describe, expect, it, vi } from 'vitest';
import { createHmac } from 'node:crypto';
import { BadRequestException } from '@nestjs/common';
import { MonerailsService } from './monerails.service.js';

/**
 * Passerelle MonéRails : signature de webhook, détection opérateur et corps
 * des collections — tout ce qui casse en production si c'est faux.
 */

const ORIGINAL_ENV = { ...process.env };

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
  vi.unstubAllGlobals();
});

function service(key = 'mr_test_abc123', secret = ''): MonerailsService {
  process.env.MONERAIL_KEY = key;
  process.env.MONERAIL_WEBHOOK_SECRET = secret;
  return new MonerailsService();
}

describe('MonerailsService — configuration', () => {
  it('désactive la passerelle sans clé, et l’active avec une clé test', () => {
    const off = service('');
    expect(off.configured).toBe(false);
    expect(off.methods()).toEqual({ configured: false, currency: 'XAF', country: 'CG' });
    expect(service('mr_test_abc').configured).toBe(true);
    expect(service('mr_live_abc').configured).toBe(true);
  });

  it('refuse une collection sans clé (jamais de faux succès)', async () => {
    const monerails = service('');
    await expect(
      monerails.createCollection({
        amountMinor: 5000,
        currency: 'XAF',
        phone: '0612345678',
        customerName: 'Client Test',
      }),
    ).rejects.toThrow(BadRequestException);
  });
});

describe('MonerailsService — signature webhook', () => {
  it('accepte une signature valide dans le délai, refuse le reste', () => {
    const secret = 'whsec_test';
    const monerails = service('mr_test_abc', secret);
    const body = JSON.stringify({ type: 'collection.succeeded' });
    const t = Math.floor(Date.now() / 1000);
    const good = createHmac('sha256', secret).update(`${t}.${body}`).digest('hex');

    expect(monerails.verifySignature(body, `t=${t},v1=${good}`)).toBe(true);
    expect(monerails.verifySignature(body, `t=${t},v1=${'0'.repeat(64)}`)).toBe(false);
    expect(monerails.verifySignature(body, `t=${t - 400},v1=${good}`)).toBe(false);
    expect(monerails.verifySignature(body, undefined)).toBe(false);
    // Renouvellement du secret : l'ancienne et la nouvelle signature, dans les deux ordres.
    const other = '0'.repeat(64);
    expect(monerails.verifySignature(body, `t=${t},v1=${good},v1=${other}`)).toBe(true);
    expect(monerails.verifySignature(body, `t=${t},v1=${other},v1=${good}`)).toBe(true);
  });

  it('refuse tout sans secret configuré (à configurer côté Render)', () => {
    const monerails = service('mr_test_abc', '');
    const t = Math.floor(Date.now() / 1000);
    expect(monerails.verifySignature('{}', `t=${t},v1=ff`)).toBe(false);
  });
});

describe('MonerailsService — collections', () => {
  it('envoie le montant en francs, le pays CG et l’opérateur déduit du numéro', async () => {
    const monerails = service();
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (String(url).includes('/operators')) {
        return new Response(
          JSON.stringify({
            data: [
              { code: 'MTN', name: 'MTN Mobile Money', country: 'CG' },
              { code: 'AIRTEL', name: 'Airtel Money', country: 'CG' },
            ],
          }),
          { status: 200 },
        );
      }
      const body = JSON.parse(String(init?.body));
      return new Response(
        JSON.stringify({
          id: 'col-1',
          status: 'pending',
          client_reference: body.client_reference,
          next_action: { message: 'Validez avec votre PIN', ussd_code: '*126#' },
        }),
        { status: 201 },
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const outcome = await monerails.createCollection({
      amountMinor: 5000,
      currency: 'XAF',
      phone: '+242 05 12 34 56',
      customerName: 'Awa Ndiaye',
      description: 'Commande CMD-1',
      clientReference: 'CMD-1',
    });

    const collectionCall = fetchMock.mock.calls.find(([url]) =>
      String(url).includes('/collections'),
    );
    expect(collectionCall).toBeTruthy();
    const sent = JSON.parse(String(collectionCall![1]?.body));
    expect(sent.amount).toBe(5000);
    expect(sent.currency).toBe('XAF');
    expect(sent.operator).toBe('AIRTEL');
    expect(sent.country).toBe('CG');
    expect(sent.phone).toBe('24205123456');
    expect(outcome.id).toBe('col-1');
    expect(outcome.ussdCode).toBe('*126#');
  });

  it.each([
    ['06 555 22 11', '242065552211'],
    ['6 555 22 11', '242065552211'],
    ['+242 06 555 22 11', '242065552211'],
    ['00242 06 555 22 11', '242065552211'],
  ])('garde le 0 des numéros congolais : %s', async (phone, expected) => {
    const monerails = service('mr_test_key');
    const fetchMock = vi.fn(async (url: string, _init?: RequestInit) =>
      String(url).includes('/operators')
        ? new Response(JSON.stringify({ data: [] }), { status: 200 })
        : new Response(JSON.stringify({ id: 'col-1', status: 'pending' }), { status: 201 }),
    );
    vi.stubGlobal('fetch', fetchMock);
    await monerails.createCollection({
      amountMinor: 100,
      currency: 'XAF',
      phone,
      customerName: 'Awa',
    });
    const call = fetchMock.mock.calls.find(([url]) => String(url).includes('/collections'));
    expect(JSON.parse(String(call![1]?.body)).phone).toBe(expected);
  });

  it('remonte le refus de l’opérateur avec son code', async () => {
    const monerails = service();
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({ error: { code: 'phone_invalid', message: 'Numéro illisible.' } }),
            { status: 400 },
          ),
      ),
    );
    await expect(
      monerails.createCollection({
        amountMinor: 100,
        currency: 'XAF',
        phone: 'abc',
        customerName: 'X',
      }),
    ).rejects.toThrow(/phone_invalid/);
  });
});
