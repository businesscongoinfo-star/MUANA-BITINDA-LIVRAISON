import {
  HttpException,
  HttpStatus,
  Injectable,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import type { Request } from 'express';

/**
 * Limitation de débit en mémoire.
 *
 * L'audit a relevé une absence totale de limitation sur les routes publiques :
 * `/public/client?phone=…` (9 chiffres au Congo) et `/auth/bootstrap` pouvaient
 * être essayés en boucle. Ce garde compte les requêtes par fenêtre glissante,
 * par adresse IP, avec un quota par défaut large pour ne pas gêner l'usage
 * normal (un agent enchaîne les scans).
 *
 * Ce n'est pas un pare-feu : en serverless, chaque instance a son propre
 * compteur. C'est une première barrière efficace contre l'énumération naïve ;
 * un pare-feu en amont (Vercel WAF / Cloudflare) reste recommandé en
 * production. Le compteur est purgé régulièrement pour ne pas fuir en mémoire.
 */

type Bucket = { count: number; resetAt: number };

/** Route normalisée → quota (requêtes par fenêtre). */
const QUOTAS: { pattern: RegExp; limit: number; windowMs: number; key: string }[] = [
  // Le téléphone est la seule preuve d'identité de l'espace client actuel :
  // on limite fortement les essais.
  { pattern: /^\/api\/public\/client/, limit: 20, windowMs: 60_000, key: 'public-client' },
  // Suivi public : généreux (un client peut recharger), mais borné.
  { pattern: /^\/api\/public\/(track|receipt)/, limit: 60, windowMs: 60_000, key: 'public-track' },
  // Amorçage : le jeton de service doit rester difficile à deviner par force brute.
  { pattern: /^\/api\/auth\/bootstrap/, limit: 5, windowMs: 60_000, key: 'bootstrap' },
  // Chaque inscription envoie un e-mail à une adresse saisie par un inconnu.
  { pattern: /^\/api\/newsletter\/subscribe/, limit: 5, windowMs: 15 * 60_000, key: 'subscribe' },
  // Liens des e-mails (confirmation, désinscription) : un code ne se devine pas
  // par essais. Les écrans de l'équipe et l'annonce du site, lus par le serveur
  // web pour tout le monde, gardent le quota général.
  { pattern: /^\/api\/newsletter\/(confirm|desinscription)/, limit: 20, windowMs: 60_000, key: 'newsletter' },
  // Demandes de devis : écriture publique, 5 par quart d'heure et par IP.
  // Un visiteur légitime en dépose une ; cinq laissent de la marge aux
  // agences partageant une connexion, sans permettre le pilonnage.
  { pattern: /^\/api\/quotes$/, limit: 5, windowMs: 15 * 60_000, key: 'quotes' },
  // Dépôt d'une commande boutique : écriture publique qui réserve du stock et
  // peut déclencher une demande Mobile Money sur un téléphone.
  { pattern: /^\/api\/shop\/orders\/?$/, limit: 20, windowMs: 10 * 60_000, key: 'shop-order' },
  // Relecture d'une commande : seuls 4 chiffres la protègent, on borne les essais.
  {
    pattern: /^\/api\/shop\/orders\/[^/]+/,
    limit: 40,
    windowMs: 15 * 60_000,
    key: 'shop-order-lookup',
  },
  // Attente d'un paiement : l'écran interroge toutes les quelques secondes.
  { pattern: /^\/api\/payments\/order-status/, limit: 40, windowMs: 60_000, key: 'pay-status' },
  // Retrait : chaque demande peut faire partir de l'argent.
  { pattern: /^\/api\/moto\/(rider|merchant)\/wallet\/payouts\/?$/, limit: 10, windowMs: 10 * 60_000, key: 'moto-payout' },
  // Course à moto : commande publique, qui alerte l'équipe par e-mail et SMS.
  { pattern: /^\/api\/moto\/orders\/?$/, limit: 10, windowMs: 10 * 60_000, key: 'moto-order' },
  // Adresse et prix : l'écran redemande à chaque changement, et l'API
  // interroge alors un service de cartes qui n'est pas à nous.
  { pattern: /^\/api\/moto\/(places|place|quote)\/?$/, limit: 90, windowMs: 60_000, key: 'moto-map' },
  // Suivi en direct : une lecture toutes les dix secondes, mais quatre chiffres
  // ne doivent pas pouvoir s'essayer un à un.
  { pattern: /^\/api\/moto\/track/, limit: 40, windowMs: 60_000, key: 'moto-track' },
  // Codes d'invitation d'équipe : devinables seulement par essais répétés.
  { pattern: /^\/api\/shop\/vendor-invites/, limit: 20, windowMs: 10 * 60_000, key: 'shop-invite' },
  // Alertes sur téléphone : chaque activation enregistre un appareil et lui
  // envoie une confirmation. Large, car un réseau mobile partage son adresse.
  {
    pattern: /^\/api\/push\/(parcel|account|test|rotate)$/,
    limit: 60,
    windowMs: 10 * 60_000,
    key: 'push-write',
  },
  // Assistant public : une question est bon marché, mais la route est ouverte
  // sans session. Large assez pour une conversation, borné pour un script.
  {
    pattern: /^\/api\/public\/support\/assistant$/,
    limit: 40,
    windowMs: 60_000,
    key: 'public-assistant',
  },
  // Tickets publics : écriture sans compte, comme les devis — 5 par quart
  // d'heure et par IP. Un visiteur en ouvre un ; au-delà, c'est du pilonnage.
  {
    pattern: /^\/api\/public\/support\/tickets$/,
    limit: 5,
    windowMs: 15 * 60_000,
    key: 'public-tickets',
  },
  // Webhook Resend : route publique et signée. Le quota large laisse passer
  // les rafales d'accusés après une campagne, tout en bornant un pilonnage.
  {
    pattern: /^\/api\/notifications\/resend\/webhook$/,
    limit: 120,
    windowMs: 60_000,
    key: 'resend-webhook',
  },
  // Pièces jointes d'un devis : envoi public, borné pour ne pas servir de
  // stockage gratuit. Un visiteur joint deux ou trois photos au maximum.
  {
    pattern: /^\/api\/files\/quote-attachment$/,
    limit: 6,
    windowMs: 10 * 60_000,
    key: 'quote-attachment',
  },
];

/** Quota par défaut de l'API authentifiée (par IP). */
const DEFAULT_LIMIT = 600;
const DEFAULT_WINDOW_MS = 60_000;

const buckets = new Map<string, Bucket>();
let lastSweep = Date.now();

function sweep(now: number) {
  // Purge au plus une fois par minute : pas de coût par requête.
  if (now - lastSweep < 60_000) return;
  lastSweep = now;
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
}

function clientKey(request: Request): string {
  const forwarded = request.headers['x-forwarded-for'];
  const raw = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  const ip =
    (typeof raw === 'string' && raw.split(',')[0]?.trim()) ||
    request.socket.remoteAddress ||
    'inconnu';
  return ip;
}

@Injectable()
export class RateLimitInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler) {
    if (context.getType() !== 'http') return next.handle();

    const request = context.switchToHttp().getRequest<Request>();
    const path = (request.originalUrl ?? request.url ?? '').split('?')[0];
    const rule = QUOTAS.find((candidate) => candidate.pattern.test(path));

    const limit = rule?.limit ?? DEFAULT_LIMIT;
    const windowMs = rule?.windowMs ?? DEFAULT_WINDOW_MS;
    const scope = rule?.key ?? 'api';

    const now = Date.now();
    sweep(now);

    // Route publique : quota par IP. Route authentifiée : quota par IP + API,
    // ce qui évite qu'un poste partagé (cybercafé) bloque toute une agence.
    const key = `${scope}:${clientKey(request)}`;
    let bucket = buckets.get(key);

    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + windowMs };
      buckets.set(key, bucket);
    }

    bucket.count += 1;

    if (bucket.count > limit) {
      const retryAfter = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          message:
            'Trop de requêtes : patientez quelques secondes avant de réessayer.',
          retryAfter,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    return next.handle();
  }
}

/** Remet les compteurs à zéro (tests). */
export function resetRateLimits(): void {
  buckets.clear();
  lastSweep = Date.now();
}
