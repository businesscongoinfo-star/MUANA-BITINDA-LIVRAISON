import { of } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { createFakeFirestore } from '../test/fake-firestore.js';
import { AuditInterceptor } from './audit.interceptor.js';

async function call(request: Record<string, unknown>, result: unknown = {}) {
  const client = createFakeFirestore({ audit: [] });
  const interceptor = new AuditInterceptor({ ready: true, client } as never);
  const context = {
    getType: () => 'http',
    switchToHttp: () => ({
      getRequest: () => ({
        params: {},
        user: { memberId: 'm1', fullName: 'Direction', role: 'SUPER_ADMIN' },
        ...request,
      }),
    }),
  };
  interceptor.intercept(context as never, { handle: () => of(result) }).subscribe();
  await new Promise((resolve) => setTimeout(resolve, 0));
  return (client as unknown as { _dump(name: string): Record<string, unknown>[] })._dump('audit');
}

describe('historique des réglages', () => {
  it('garde le nom des champs, jamais la clé saisie', async () => {
    const rows = await call({
      method: 'PATCH',
      originalUrl: '/api/payments/gateway',
      body: { apiKey: 'mr_live_secret', enabled: true },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      action: 'gateway.update',
      fields: ['apiKey', 'enabled'],
      actorName: 'Direction',
    });
    expect(JSON.stringify(rows)).not.toContain('mr_live_secret');
  });

  it('note la partie du site fermée et la boutique supprimée', async () => {
    const closed = await call({
      method: 'PATCH',
      originalUrl: '/api/site/features',
      body: { shop: false },
    });
    expect(closed[0]).toMatchObject({ action: 'site.features', fields: ['shop : off'] });
    const removed = await call(
      { method: 'DELETE', originalUrl: '/api/shop/vendors/v1', params: { id: 'v1' } },
      { deleted: true, name: 'Maison Kongo' },
    );
    expect(removed[0]).toMatchObject({ action: 'vendor.delete', target: 'Maison Kongo' });
  });

  it('ignore les lectures, les simulations et les routes ordinaires', async () => {
    expect(await call({ method: 'GET', originalUrl: '/api/site' })).toHaveLength(0);
    expect(
      await call({ method: 'POST', originalUrl: '/api/newsletter/send', body: { send: false } }),
    ).toHaveLength(0);
    expect(
      await call({ method: 'PATCH', originalUrl: '/api/shop/vendors/settings', body: {} }),
    ).toHaveLength(0);
  });
});
