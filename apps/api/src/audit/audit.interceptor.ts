import {
  Injectable,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { tap } from 'rxjs';
import type { AuthenticatedRequest } from '../firebase/auth.guard.js';
import { COLLECTIONS } from '../firebase/firestore.helpers.js';
import { newId } from '../firebase/firestore.utils.js';
import { FirestoreService } from '../firebase/firestore.service.js';

/** Actions qui changent la plateforme entière ou effacent une fiche. */
const TRACKED: [method: string, path: RegExp, action: string][] = [
  ['PATCH', /^\/api\/site$/, 'site.update'],
  ['PUT', /^\/api\/site\/logo$/, 'site.logo'],
  ['DELETE', /^\/api\/site\/logo$/, 'site.logo'],
  ['PATCH', /^\/api\/site\/features$/, 'site.features'],
  ['PATCH', /^\/api\/site\/integrations$/, 'gateway.update'],
  ['PATCH', /^\/api\/payments\/gateway$/, 'gateway.update'],
  ['POST', /^\/api\/newsletter\/send$/, 'newsletter.send'],
  ['PATCH', /^\/api\/shop\/vendors\/(?!settings$)[^/]+$/, 'vendor.update'],
  ['DELETE', /^\/api\/shop\/vendors\/[^/]+$/, 'vendor.delete'],
  ['DELETE', /^\/api\/customers\/[^/]+$/, 'customer.remove'],
  ['DELETE', /^\/api\/users\/[^/]+$/, 'user.delete'],
  ['PATCH', /^\/api\/moto\/team\/settings$/, 'moto.settings'],
  ['POST', /^\/api\/moto\/team\/zones$/, 'moto.rates'],
  ['PUT', /^\/api\/moto\/team\/zones\/[^/]+$/, 'moto.rates'],
  ['DELETE', /^\/api\/moto\/team\/zones\/[^/]+$/, 'moto.rates'],
  ['POST', /^\/api\/moto\/team\/riders$/, 'moto.rider'],
  ['PATCH', /^\/api\/moto\/team\/riders\/[^/]+$/, 'moto.rider'],
  ['DELETE', /^\/api\/moto\/team\/riders\/[^/]+$/, 'moto.rider'],
  ['POST', /^\/api\/moto\/team\/merchants$/, 'moto.merchant'],
  ['PATCH', /^\/api\/moto\/team\/merchants\/[^/]+$/, 'moto.merchant'],
  ['DELETE', /^\/api\/moto\/team\/merchants\/[^/]+$/, 'moto.merchant'],
  ['PATCH', /^\/api\/moto\/team\/rides\/[^/]+$/, 'moto.ride'],
  ['POST', /^\/api\/moto\/team\/settlements$/, 'moto.cash'],
  ['POST', /^\/api\/moto\/team\/transfers$/, 'moto.cash'],
  ['POST', /^\/api\/moto\/team\/settlements\/[^/]+\/cancel$/, 'moto.cash'],
];

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim().slice(0, 160) : null;

/**
 * Historique des réglages de la plateforme.
 *
 * Seuls les **noms** des champs sont gardés : une clé d'API ou un mot de passe
 * ne doit jamais se retrouver dans un écran d'historique. L'écriture ne retarde
 * ni ne fait échouer l'opération.
 */
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(private readonly firestore: FirestoreService) {}

  intercept(context: ExecutionContext, next: CallHandler) {
    if (context.getType() !== 'http') return next.handle();
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const path = (request.originalUrl ?? request.url ?? '').split('?')[0].replace(/\/$/, '');
    const action = TRACKED.find(([method, pattern]) => method === request.method && pattern.test(path))?.[2];
    if (!action) return next.handle();

    const body = (request.body ?? {}) as Record<string, unknown>;
    // Une simulation de newsletter n'est pas un envoi.
    if (action === 'newsletter.send' && body.send !== true) return next.handle();
    return next.handle().pipe(tap((result) => this.write(action, request, body, result)));
  }

  private write(
    action: string,
    request: AuthenticatedRequest,
    body: Record<string, unknown>,
    result: unknown,
  ): void {
    if (!this.firestore.ready || !request.user) return;
    const answer = (result ?? {}) as Record<string, unknown>;
    const id = newId();
    void this.firestore.client
      .collection(COLLECTIONS.audit)
      .doc(id)
      .set({
        id,
        action,
        target:
          action === 'newsletter.send'
            ? text(body.subject)
            : (text(answer.name) ?? text(answer.reference) ?? text(answer.number) ?? text(request.params?.id) ?? text(body.brandName)),
        fields:
          action === 'newsletter.send'
            ? []
            : Object.entries(body)
                .filter(([, value]) => value !== undefined)
                .map(([key, value]) =>
                  action === 'site.features' ? `${key} : ${value === true ? 'on' : 'off'}` : key,
                ),
        detail: null,
        actorId: request.user.memberId ?? null,
        actorName: request.user.fullName ?? request.user.email ?? null,
        actorRole: request.user.role,
        createdAt: new Date(),
      })
      .catch(() => undefined);
  }
}
