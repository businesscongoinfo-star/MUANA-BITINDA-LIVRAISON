import { createHmac, timingSafeEqual } from 'node:crypto';
import { BadRequestException, Injectable, Logger } from '@nestjs/common';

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

/** Statut MonéRails → statut de commande ; `null` tant que rien n'est joué. */
export function settledStatus(status: string): 'PAID' | 'FAILED' | 'EXPIRED' | null {
  if (status === 'succeeded') return 'PAID';
  if (status === 'failed') return 'FAILED';
  if (status === 'expired') return 'EXPIRED';
  return null;
}

type OperatorInfo = { code: string; name: string };

/**
 * Passerelle MonéRails : collections Mobile Money (MTN MoMo, Airtel Money)
 * au Congo-Brazzaville en XAF.
 *
 * Les clés vivent dans l'environnement (`MONERAIL_KEY`, test `mr_test_…` ou
 * live `mr_live_`, et `MONERAIL_WEBHOOK_SECRET` pour les webhooks signés) —
 * jamais dans le code ni dans le chat. Sans clé, la passerelle répond
 * « non configurée » : le paiement au retrait reste disponible.
 */
@Injectable()
export class MonerailsService {
  private readonly logger = new Logger('Monerails');
  /** Cache des opérateurs ouverts (l'API recommande 10 minutes max). */
  private operatorsCache: { at: number; data: OperatorInfo[] } | null = null;

  get key(): string {
    return process.env.MONERAIL_KEY ?? '';
  }

  get webhookSecret(): string {
    return process.env.MONERAIL_WEBHOOK_SECRET ?? '';
  }

  get configured(): boolean {
    return this.key.startsWith('mr_test_') || this.key.startsWith('mr_live_');
  }

  /** Ce que le front affiche pour proposer (ou masquer) le paiement en ligne. */
  methods(): { configured: boolean; currency: string; country: string } {
    return { configured: this.configured, currency: 'XAF', country: 'CG' };
  }

  private headers(idempotencyKey?: string): Record<string, string> {
    return {
      authorization: `Bearer ${this.key}`,
      'content-type': 'application/json',
      ...(idempotencyKey ? { 'idempotency-key': idempotencyKey } : {}),
    };
  }

  /** Numéro → indice opérateur : +242 06… = MTN, +242 05… = Airtel. */
  private hintOf(phone: string): 'MTN' | 'AIRTEL' {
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
  private async operatorCode(hint: 'MTN' | 'AIRTEL'): Promise<string> {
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
        'Paiement Mobile Money indisponible : aucune clé API configurée sur le serveur.',
      );
    }
    const operator = await this.operatorCode(this.hintOf(input.phone));
    const res = await fetch(`${BASE}/collections`, {
      method: 'POST',
      headers: this.headers(input.idempotencyKey ?? input.clientReference),
      body: JSON.stringify({
        amount: Math.round(input.amountMinor),
        currency: input.currency,
        phone: this.normalisePhone(input.phone),
        operator,
        customer: {
          name: input.customerName.slice(0, 80),
          country: 'CG',
        },
        ...(input.description ? { description: input.description.slice(0, 500) } : {}),
        ...(input.clientReference
          ? { client_reference: input.clientReference.slice(0, 64) }
          : {}),
        ...(input.metadata ? { metadata: input.metadata } : {}),
      }),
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

  /**
   * Vérifie la signature `Monerail-Signature: t=…,v1=…` (HMAC-SHA256 de
   * `t.corpsBrut`). Sans secret configuré, renvoie false — l'appelant décide
   * (le statut est de toute façon relu via l'API).
   */
  verifySignature(rawBody: Buffer | string, header: string | undefined): boolean {
    const secret = this.webhookSecret;
    if (!secret || !header) return false;
    const parts: Record<string, string> = {};
    for (const item of header.split(',')) {
      const i = item.indexOf('=');
      if (i > 0) parts[item.slice(0, i).trim()] = item.slice(i + 1).trim();
    }
    const t = Number(parts.t);
    if (!Number.isInteger(t) || !parts.v1) return false;
    if (Math.abs(Math.floor(Date.now() / 1000) - t) > SIGNATURE_TOLERANCE) return false;
    const expected = createHmac('sha256', secret)
      .update(`${parts.t}.`)
      .update(rawBody)
      .digest();
    const received = Buffer.from(parts.v1, 'hex');
    return received.length === expected.length && timingSafeEqual(received, expected);
  }
}
