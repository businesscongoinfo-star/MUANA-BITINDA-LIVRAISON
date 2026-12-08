import { describe, expect, it, beforeEach } from 'vitest';
import { HttpException } from '@nestjs/common';
import type { CallHandler, ExecutionContext } from '@nestjs/common';
import { of } from 'rxjs';
import { RateLimitInterceptor, resetRateLimits } from './rate-limit.interceptor.js';

/**
 * Limitation de débit : on vérifie que la barrière existe réellement sur les
 * routes publiques sensibles (espace client par téléphone, amorçage), et
 * qu'elle n'inquiète pas l'usage normal.
 */
function context(path: string, ip = '203.0.113.7'): ExecutionContext {
  const request = {
    originalUrl: path,
    url: path,
    headers: { 'x-forwarded-for': ip },
    socket: { remoteAddress: ip },
  };
  return {
    getType: () => 'http',
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

const handler: CallHandler = { handle: () => of('ok') };

const run = (path: string, times: number, ip = '203.0.113.7') => {
  const interceptor = new RateLimitInterceptor();
  let allowed = 0;
  for (let index = 0; index < times; index += 1) {
    try {
      interceptor.intercept(context(path, ip), handler);
      allowed += 1;
    } catch (error) {
      expect(error).toBeInstanceOf(HttpException);
      expect((error as HttpException).getStatus()).toBe(429);
    }
  }
  return allowed;
};

describe('RateLimitInterceptor', () => {
  beforeEach(() => resetRateLimits());

  it('coupe l’énumération de l’espace client après 20 essais par minute', () => {
    expect(run('/api/public/client?phone=060000001', 25)).toBe(20);
  });

  it('laisse passer un usage normal du suivi public', () => {
    expect(run('/api/public/track/MB-2026-000001', 30)).toBe(30);
  });

  it('borne l’amorçage administrateur (anti force brute sur le jeton)', () => {
    expect(run('/api/auth/bootstrap', 8)).toBe(5);
  });

  it('compte séparément chaque adresse IP', () => {
    expect(run('/api/public/client?phone=1', 20)).toBe(20);
    expect(run('/api/public/client?phone=1', 20, '198.51.100.9')).toBe(20);
  });

  it('laisse largement passer l’API authentifiée', () => {
    expect(run('/api/shipments', 100)).toBe(100);
  });
});
