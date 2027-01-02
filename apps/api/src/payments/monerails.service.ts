import { createHmac, timingSafeEqual } from 'node:crypto';
import {
  BadRequestException,
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
  Optional,
} from '@nestjs/common';
import { IntegrationsService, type StoredPayment } from '../site/integrations.service.js';

/** Base REST MonéRails (docs : docs.monerails.com). */
const BASE = 'https://api.monerails.com/v1';

/** Tolérance de signature webhook, en secondes (recommandation MonéRails). */
const SIGNATURE_TOLERANCE = 300;

export type CollectionOutcome = {
  id: string;
  status: string;
  clientReference: string | null;
  message: string | null;
  ussdCode: string | null;
};

/** Décaissement tel que le renvoie MonéRails (montants en francs entiers). */
export type PayoutOutcome = {
  id: string;
  status: string;
  fee: number | null;
  clientReference: string | null;
  livemode: boolean;
  failure: string | null;
};

/**
 * Issue d'un envoi d'argent. `unknown` n'est **pas** un échec : l'argent est
 * peut-être parti. On ne recrée alors jamais l'opération sans l'avoir cherchée.
 */
export type PayoutAttempt =
  | { kind: 'accepted'; payout: PayoutOutcome }
  | { kind: 'refused'; message: string }
  | { kind: 'unknown'; message: string };

/** Page de paiement hébergée : le client y choisit son opérateur. */
export type CheckoutOutcome = {
  id: string;
  status: string;
  url: string;
  clientReference: string | null;
};

export type MobileOperator = 'MTN' | 'AIRTEL';

/** Refus certains : la requête n'a rien envoyé. 409, 422, 429 et 5xx n'en sont pas. */
const DEFINITIVE_REFUSALS = new Set([400, 401, 402, 403, 404, 405, 413]);

/** Au-delà, on considère la réponse perdue. */
const TIMEOUT_MS = 20_000;

/** Relecture périodique des réglages de la passerelle. */
const REFRESH_MS = 5 * 60_000;

export const isMonerailsKey = (key: string): boolean =>
  key.startsWith('mr_test_') || key.startsWith('mr_live_');

/** Le stock est réservé pendant ce temps : assez pour payer, pas pour bloquer. */
const CHECKOUT_TTL_MS = 45 * 60_000;

/** Statut MonéRails → statut de commande ; `null` tant que rien n'est joué. */
export function settledStatus(status: string): 'PAID' | 'FAILED' | 'EXPIRED' | null {
  if (status === 'succeeded') return 'PAID';
  if (status === 'failed') return 'FAILED';
  if (status === 'expired') return 'EXPIRED';
  return null;
}

/** Même lecture pour une page de paiement hébergée. */
export function settledCheckout(status: string): 'PAID' | 'EXPIRED' | null {
  if (status === 'complete') return 'PAID';
  return status === 'expired' || status === 'canceled' ? 'EXPIRED' : null;
}

type OperatorInfo = { code: string; name: string };

/**
 * Passerelle MonéRails : collections Mobile Money (MTN MoMo, Airtel Money)
 * au Congo-Brazzaville en XAF.
 *
 * Les clés viennent de l'espace administrateur (`meta/integrations`), sinon de
 * l'environnement (`MONERAIL_KEY`, `MONERAIL_WEBHOOK_SECRET`) — jamais du code.
 * Sans clé, la passerelle répond « non configurée » : le paiement au retrait
 * reste disponible.
 */
@Injectable()
export class MonerailsService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger('Monerails');
  /** Cache des opérateurs ouverts (l'API recommande 10 minutes max). */
  private operatorsCache: { at: number; data: OperatorInfo[] } | null = null;
  /** Réglages de l'administrateur, gardés en mémoire : les paiements les lisent sans attendre. */
  private saved: StoredPayment = {};
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(@Optional() private readonly integrations?: IntegrationsService) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.refresh();
    // Une autre instance a pu changer la clé, ou la base être absente au départ.
    this.timer = setInterval(() => void this.refresh(), REFRESH_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async refresh(): Promise<void> {
    const saved = await this.integrations?.paymentConfig();
    if (!saved) return;
    if (saved.apiKey !== this.saved.apiKey) this.operatorsCache = null;
    this.saved = saved;
  }

  get key(): string {
    return this.saved.apiKey || (process.env.MONERAIL_KEY ?? '');
  }

  get webhookSecret(): string {
    // Le secret du serveur appartient à la clé du serveur : ne pas les mélanger.
    return this.saved.apiKey
      ? (this.saved.webhookSecret ?? '')
      : (process.env.MONERAIL_WEBHOOK_SECRET ?? '');
  }

  /** Une clé existe : les opérations déjà lancées peuvent être suivies. */
  get configured(): boolean {
    return isMonerailsKey(this.key);
  }

  /** De **nouveaux** paiements sont acceptés : une clé, et la passerelle allumée. */
  get accepting(): boolean {
    return this.configured && this.saved.enabled !== false;
  }

  /** État pour l'écran d'administration — aucune clé n'en sort. */
  gatewayStatus() {
    return {
      provider: 'monerails' as const,
      configured: this.configured,
      enabled: this.saved.enabled !== false,
      live: this.key.startsWith('mr_live_'),
      source: this.saved.apiKey ? ('settings' as const) : this.configured ? ('env' as const) : null,
      webhookSecretSet: Boolean(this.webhookSecret),
    };
  }

  /**
   * Essaie une clé sans rien facturer, en lisant le solde.
   * `refused` : MonéRails ne la reconnaît pas ; `unreachable` : pas de réponse.
   */
  async checkKey(key: string): Promise<'ok' | 'refused' | 'unreachable'> {
    try {
      const res = await fetch(`${BASE}/balance`, {
        headers: { authorization: `Bearer ${key}` },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (res.ok) return 'ok';
      return res.status === 401 || res.status === 403 ? 'refused' : 'unreachable';
    } catch {
      return 'unreachable';
    }
  }

  /** Ce que le front affiche pour proposer (ou masquer) le paiement en ligne. */
  methods(): { configured: boolean; currency: string; country: string } {
    return { configured: this.accepting, currency: 'XAF', country: 'CG' };
  }

  /** Numéro congolais complet (24206…, 24205…) ou numéro de test MonéRails. */
  congoPhone(phone: string): string | null {
    const digits = this.normalisePhone(phone);
    return /^2420[4-6]\d{7}$/.test(digits) || /^2420000000[1-3]$/.test(digits) ? digits : null;
  }

  private headers(idempotencyKey?: string): Record<string, string> {
    return {
      authorization: `Bearer ${this.key}`,
      'content-type': 'application/json',
      ...(idempotencyKey ? { 'idempotency-key': idempotencyKey } : {}),
    };
  }

  /** Numéro → indice opérateur : +242 06… = MTN, +242 05… = Airtel. */
  hintOf(phone: string): MobileOperator {
    const digits = phone.replace(/\D/g, '');
    const local = digits.startsWith('242') ? digits.slice(3) : digits;
    return /^0?5/.test(local) ? 'AIRTEL' : 'MTN';
  }

  /**
   * Normalise en format international sans « + » (24206…).
   *
   * Au Congo-Brazzaville, le 0 fait partie du numéro national (+242 06 …) : le
   * retirer envoyait la demande de paiement à un numéro inexistant dès que le
   * client saisissait « 06 … » sans indicatif.
   */
  private normalisePhone(phone: string): string {
    const digits = phone.replace(/\D/g, '').replace(/^00/, '');
    if (digits.startsWith('242')) return digits;
    return `242${digits.length === 8 ? `0${digits}` : digits}`;
  }

  /**
   * Code exact de l'opérateur auprès du partenaire (liste `GET /v1/operators`,
   * pays CG), avec repli sur le nom deviné si la liste est injoignable.
   */
  async operatorCode(hint: MobileOperator): Promise<string> {
    const fallback = hint === 'MTN' ? 'MTN' : 'AIRTEL';
    try {
      if (!this.operatorsCache || Date.now() - this.operatorsCache.at > 600_000) {
        const res = await fetch(`${BASE}/operators?currency=XAF&country=CG`, {
          headers: this.headers(),
        });
        if (res.ok) {
          const body = (await res.json()) as { data?: OperatorInfo[] };
          this.operatorsCache = { at: Date.now(), data: body.data ?? [] };
        }
      }
      const list = this.operatorsCache?.data ?? [];
      const matcher = hint === 'MTN' ? /mtn/i : /airtel/i;
      const match = list.find((op) => matcher.test(op.code) || matcher.test(op.name));
      return match?.code ?? fallback;
    } catch {
      return fallback;
    }
  }

  /**
   * Demande un paiement au téléphone du client (push USSD/PIN).
   *
   * `amountMinor` suit la convention MonéRails : francs entiers pour XAF.
   */
  async createCollection(input: {
    amountMinor: number;
    currency: string;
    phone: string;
    customerName: string;
    description?: string;
    clientReference?: string;
    metadata?: Record<string, string>;
    idempotencyKey?: string;
  }): Promise<CollectionOutcome> {
    if (!this.configured) {
      throw new BadRequestException(
        'Paiement Mobile Money indisponible : la passerelle n’est pas encore branchée.',
      );
    }
    const operator = await this.operatorCode(this.hintOf(input.phone));
    const request = {
      method: 'POST',
      headers: this.headers(input.idempotencyKey ?? input.clientReference),
      body: JSON.stringify({
        amount: Math.round(input.amountMinor),
        currency: input.currency,
        phone: this.normalisePhone(input.phone),
        operator,
        // Au premier niveau : sans lui, MonéRails traite le XAF comme le Cameroun.
        country: 'CG',
        customer: { name: input.customerName.slice(0, 80) },
        ...(input.description ? { description: input.description.slice(0, 500) } : {}),
        ...(input.clientReference
          ? { client_reference: input.clientReference.slice(0, 64) }
          : {}),
        ...(input.metadata ? { metadata: input.metadata } : {}),
      }),
    };
    // Réponse perdue ou erreur de leur côté : la même clé rejoue la même
    // demande, le client n'est donc jamais sollicité ni débité deux fois.
    const post = () =>
      fetch(`${BASE}/collections`, { ...request, signal: AbortSignal.timeout(TIMEOUT_MS) });
    let res = await post().catch(() => null);
    if (!res || res.status >= 500) res = await post().catch(() => null);
    if (!res) {
      throw new BadRequestException(
        'Le service de paiement ne répond pas. Réessayez ou payez au retrait.',
      );
    }
    const body = (await res.json().catch(() => null)) as
      | {
          id?: string;
          status?: string;
          client_reference?: string | null;
          next_action?: { message?: string | null; ussd_code?: string | null };
          error?: { code?: string; message?: string };
        }
      | null;
    if (!res.ok || !body?.id) {
      throw new BadRequestException(
        `Paiement refusé : ${body?.error?.code ?? `HTTP ${res.status}`} — ${
          body?.error?.message ?? 'réessayez ou payez au retrait.'
        }`,
      );
    }
    return {
      id: body.id,
      status: body.status ?? 'pending',
      clientReference: body.client_reference ?? input.clientReference ?? null,
      message: body.next_action?.message ?? null,
      ussdCode: body.next_action?.ussd_code ?? null,
    };
  }

  /** Relit la collection auprès de l'API : la seule source de vérité. */
  async getCollection(id: string): Promise<CollectionOutcome> {
    const res = await fetch(`${BASE}/collections/${encodeURIComponent(id)}`, {
      headers: this.headers(),
    });
    const body = (await res.json().catch(() => null)) as
      | {
          id?: string;
          status?: string;
          client_reference?: string | null;
          next_action?: { message?: string | null; ussd_code?: string | null };
          error?: { code?: string; message?: string };
        }
      | null;
    if (!res.ok || !body?.id) {
      throw new Error(
        `collection illisible : ${body?.error?.code ?? `HTTP ${res.status}`}`,
      );
    }
    return {
      id: body.id,
      status: body.status ?? 'pending',
      clientReference: body.client_reference ?? null,
      message: body.next_action?.message ?? null,
      ussdCode: body.next_action?.ussd_code ?? null,
    };
  }

  // ----------------------------------------------- page de paiement hébergée

  /**
   * Ouvre une page de paiement MonéRails, limitée à un pays.
   *
   * Hors du Congo, l'opérateur ne se devine pas au numéro et certains pays
   * demandent un code par SMS : leur page gère tous ces cas.
   */
  async createCheckout(input: {
    amountMinor: number;
    currency: string;
    country: string;
    title: string;
    clientReference: string;
    returnUrl: string;
    idempotencyKey: string;
  }): Promise<CheckoutOutcome> {
    const request = {
      method: 'POST',
      headers: { ...this.headers(input.idempotencyKey), 'accept-language': 'fr' },
      body: JSON.stringify({
        amount: input.amountMinor,
        currency: input.currency,
        countries: [input.country],
        title: input.title.slice(0, 80),
        success_url: input.returnUrl,
        cancel_url: input.returnUrl,
        client_reference: input.clientReference.slice(0, 64),
        expires_at: new Date(Date.now() + CHECKOUT_TTL_MS).toISOString(),
      }),
    };
    const post = () =>
      fetch(`${BASE}/checkout/sessions`, { ...request, signal: AbortSignal.timeout(TIMEOUT_MS) });
    let res = await post().catch(() => null);
    if (!res || res.status >= 500) res = await post().catch(() => null);
    const body = (await res?.json().catch(() => null)) as RawCheckout | null;
    if (!res?.ok || !body?.id || !body.url) {
      throw new BadRequestException(
        `Paiement en ligne indisponible : ${
          body?.error?.message ?? 'le service ne répond pas. Réessayez ou payez au retrait.'
        }`,
      );
    }
    return checkoutOf(body);
  }

  async getCheckout(id: string): Promise<CheckoutOutcome> {
    const res = await fetch(`${BASE}/checkout/sessions/${encodeURIComponent(id)}`, {
      headers: this.headers(),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const body = (await res.json().catch(() => null)) as RawCheckout | null;
    if (!res.ok || !body?.id) {
      throw new Error(`page de paiement illisible : ${body?.error?.code ?? `HTTP ${res.status}`}`);
    }
    return checkoutOf(body);
  }

  // ------------------------------------------------------- décaissements

  /** Solde disponible en francs CFA, ou `null` s'il est illisible. */
  async balance(): Promise<number | null> {
    if (!this.configured) return null;
    try {
      const res = await fetch(`${BASE}/balance`, {
        headers: this.headers(),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) return null;
      const body = (await res.json()) as { available?: { currency: string; amount: number }[] };
      return body.available?.find((item) => item.currency === 'XAF')?.amount ?? 0;
    } catch {
      return null;
    }
  }

  /**
   * Envoie de l'argent vers un portefeuille Mobile Money congolais.
   *
   * La référence sert aussi de clé d'idempotence : renvoyer la même demande ne
   * paie jamais deux fois. Le bénéficiaire reçoit `amount` en entier, les frais
   * s'ajoutent sur le solde de l'entreprise.
   */
  async createPayout(input: {
    amount: number;
    phone: string;
    operatorCode: string;
    recipientName: string;
    description: string;
    reference: string;
  }): Promise<PayoutAttempt> {
    if (!this.configured) {
      return { kind: 'refused', message: 'La passerelle MonéRails n’est pas encore branchée.' };
    }
    try {
      const res = await fetch(`${BASE}/payouts`, {
        method: 'POST',
        headers: { ...this.headers(input.reference), 'accept-language': 'fr' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
        body: JSON.stringify({
          amount: input.amount,
          currency: 'XAF',
          recipient: {
            type: 'mobile_money',
            name: input.recipientName.slice(0, 80),
            phone: input.phone,
            operator: input.operatorCode,
            country: 'CG',
          },
          description: input.description.slice(0, 500),
          client_reference: input.reference,
        }),
      });
      const body = (await res.json().catch(() => null)) as RawPayout | null;
      if (res.ok && body?.id) return { kind: 'accepted', payout: payoutOf(body) };
      const message = body?.error?.message ?? `réponse HTTP ${res.status}`;
      return { kind: DEFINITIVE_REFUSALS.has(res.status) ? 'refused' : 'unknown', message };
    } catch (error) {
      return { kind: 'unknown', message: error instanceof Error ? error.message : String(error) };
    }
  }

  /** Relit un décaissement auprès de MonéRails. Lève si la réponse est illisible. */
  async getPayout(id: string): Promise<PayoutOutcome> {
    const res = await fetch(`${BASE}/payouts/${encodeURIComponent(id)}`, {
      headers: this.headers(),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const body = (await res.json().catch(() => null)) as RawPayout | null;
    if (!res.ok || !body?.id) {
      throw new Error(`décaissement illisible : ${body?.error?.code ?? `HTTP ${res.status}`}`);
    }
    return payoutOf(body);
  }

  /** Retrouve un décaissement dont la réponse s'est perdue. Lève si illisible. */
  async findPayout(reference: string): Promise<PayoutOutcome | null> {
    const res = await fetch(
      `${BASE}/payouts?client_reference=${encodeURIComponent(reference)}`,
      { headers: this.headers(), signal: AbortSignal.timeout(TIMEOUT_MS) },
    );
    const body = (await res.json().catch(() => null)) as { data?: RawPayout[] } | null;
    if (!res.ok || !Array.isArray(body?.data)) {
      throw new Error(`recherche impossible : HTTP ${res.status}`);
    }
    const found = body.data.find((item) => item.client_reference === reference && item.id);
    return found ? payoutOf(found) : null;
  }

  /**
   * Vérifie la signature `Monerail-Signature: t=…,v1=…` (HMAC-SHA256 de
   * `t.corpsBrut`). Sans secret configuré, renvoie false — l'appelant décide
   * (le statut est de toute façon relu via l'API).
   */
  verifySignature(rawBody: Buffer | string, header: string | undefined): boolean {
    const secret = this.webhookSecret;
    if (!secret || !header) return false;
    let timestamp = '';
    // Deux `v1` se suivent pendant le renouvellement du secret : une suffit.
    const signatures: string[] = [];
    for (const item of header.split(',')) {
      const i = item.indexOf('=');
      if (i <= 0) continue;
      const name = item.slice(0, i).trim();
      const value = item.slice(i + 1).trim();
      if (name === 't') timestamp = value;
      if (name === 'v1') signatures.push(value);
    }
    if (!/^\d+$/.test(timestamp) || signatures.length === 0) return false;
    const t = Number(timestamp);
    if (Math.abs(Math.floor(Date.now() / 1000) - t) > SIGNATURE_TOLERANCE) return false;
    const expected = createHmac('sha256', secret)
      .update(`${timestamp}.`)
      .update(rawBody)
      .digest();
    return signatures.some((signature) => {
      const received = Buffer.from(signature, 'hex');
      return received.length === expected.length && timingSafeEqual(received, expected);
    });
  }
}

type RawPayout = {
  id?: string;
  status?: string;
  fee?: number | null;
  livemode?: boolean;
  client_reference?: string | null;
  failure_code?: string | null;
  failure_message?: string | null;
  error?: { code?: string; message?: string };
};

function payoutOf(body: RawPayout): PayoutOutcome {
  return {
    id: body.id!,
    status: body.status ?? 'pending',
    fee: typeof body.fee === 'number' ? body.fee : null,
    clientReference: body.client_reference ?? null,
    livemode: body.livemode === true,
    failure: body.failure_message ?? body.failure_code ?? null,
  };
}

type RawCheckout = {
  id?: string;
  status?: string;
  url?: string;
  client_reference?: string | null;
  error?: { code?: string; message?: string };
};

function checkoutOf(body: RawCheckout): CheckoutOutcome {
  return {
    id: body.id!,
    status: body.status ?? 'open',
    url: body.url ?? '',
    clientReference: body.client_reference ?? null,
  };
}
