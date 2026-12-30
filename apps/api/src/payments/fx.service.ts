import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { documentStore } from '../common/document-store.js';
import { COLLECTIONS } from '../firebase/firestore.helpers.js';
import { newId } from '../firebase/firestore.utils.js';
import { FirestoreService } from '../firebase/firestore.service.js';
import type { CountryFeeDto, UpdateFxDto } from './fx.dto.js';
import { GATEWAY_COUNTRIES } from './gateway-countries.js';

/** Règle d'un pays payeur, telle que la direction l'a fixée. */
export type CountryFee = CountryFeeDto & { currency: string };

export type FxSettings = {
  countries: CountryFee[];
  /** Unités de chaque devise pour 1 dollar US. */
  rates: Record<string, number>;
  ratesAt: Date | null;
  autoRates: boolean;
};

/** Ce que paiera réellement le client, figé sur la commande. */
export type PaymentQuote = {
  country: string;
  currency: string;
  /** Unités de la devise du payeur pour 1 unité de la devise de l'article. */
  rate: number;
  /** Prix converti, puis frais, puis total : unités entières. */
  base: number;
  fee: number;
  amount: number;
};

type StoredFx = Partial<Omit<FxSettings, 'countries'>> & {
  id: string;
  countries?: CountryFeeDto[];
};

const DOC = 'international';
const RATES_URL = 'https://open.er-api.com/v6/latest/USD';
const HOUR = 3_600_000;
/** Taux automatiques : relus deux fois par jour, refusés après trois jours. */
const REFRESH_AFTER = 12 * HOUR;
const STALE_AFTER = 72 * HOUR;

/** Devises des articles et des payeurs : celles dont il faut un taux. */
export const FX_CURRENCIES = [
  ...new Set(['USD', 'EUR', 'XAF', 'XOF', 'CDF', 'NGN', ...Object.values(GATEWAY_COUNTRIES)]),
];

/**
 * Tant que la direction n'a rien réglé, seul le Congo est ouvert, sans frais :
 * exactement le comportement d'avant le paiement international.
 */
const DEFAULT_FEES = { active: false, feeBps: 0, feeFixed: 0, conversionBps: 0 };

/**
 * Taux de change et frais par pays.
 *
 * Le client paie dans **sa** devise, le vendeur est crédité dans la sienne. La
 * différence (frais, marge) reste à l'entreprise. Aucun taux n'est inventé :
 * sans taux, le paiement converti est refusé avec un message clair.
 */
@Injectable()
export class FxService {
  private readonly logger = new Logger('Fx');
  private lastAttempt = 0;

  constructor(private readonly firestore: FirestoreService) {}

  private get store() {
    return documentStore<StoredFx>(
      COLLECTIONS.shopSettings,
      this.firestore.ready,
      () => this.firestore.client,
    );
  }

  async read(): Promise<FxSettings> {
    const settings = this.shape(await this.store.get(DOC));
    if (settings.autoRates && ageOf(settings.ratesAt) > REFRESH_AFTER) {
      // Une source en panne ne doit pas ralentir chaque visiteur.
      if (Date.now() - this.lastAttempt < 10 * 60_000) return settings;
      const fresh = await this.refreshRates().catch((error: unknown) => {
        this.logger.warn(`Taux du jour indisponibles : ${messageOf(error)}`);
        return null;
      });
      if (fresh) return fresh;
    }
    return settings;
  }

  private shape(stored: StoredFx | null): FxSettings {
    const saved = new Map((stored?.countries ?? []).map((item) => [item.code, item]));
    return {
      countries: Object.entries(GATEWAY_COUNTRIES).map(([code, currency]) => ({
        ...DEFAULT_FEES,
        active: code === 'CG',
        ...saved.get(code),
        code,
        currency,
      })),
      rates: { ...stored?.rates, USD: 1 },
      ratesAt: stored?.ratesAt ? new Date(stored.ratesAt) : null,
      autoRates: stored?.autoRates ?? false,
    };
  }

  async update(dto: UpdateFxDto, actor: string): Promise<FxSettings> {
    const current = this.shape(await this.store.get(DOC));
    const patch: Record<string, unknown> = { updatedAt: new Date() };
    if (dto.countries) {
      const next = new Map(dto.countries.map((item) => [item.code, item]));
      patch.countries = current.countries.map(({ currency: _currency, ...item }) => ({
        ...item,
        ...next.get(item.code),
      }));
    }
    if (dto.rates) {
      patch.rates = cleanRates(dto.rates, current.rates);
      patch.ratesAt = new Date();
    }
    if (dto.autoRates !== undefined) patch.autoRates = dto.autoRates;
    await this.store.put(DOC, patch, { merge: true });
    await this.trace(actor, Object.keys(patch).filter((key) => key !== 'updatedAt'));
    this.lastAttempt = 0;
    return this.read();
  }

  /** Enregistre les taux du marché du jour (source publique, sans clé). */
  async refreshRates(): Promise<FxSettings> {
    this.lastAttempt = Date.now();
    const response = await fetch(RATES_URL, { signal: AbortSignal.timeout(8_000) }).catch(
      () => null,
    );
    const body = (await response?.json().catch(() => null)) as {
      result?: string;
      rates?: Record<string, number>;
    } | null;
    if (!response?.ok || body?.result !== 'success' || !body.rates) {
      throw new BadRequestException(
        'Les taux du jour sont indisponibles. Réessayez plus tard ou saisissez-les.',
      );
    }
    const wanted = Object.fromEntries(
      FX_CURRENCIES.filter((code) => Number(body.rates![code]) > 0).map((code) => [
        code,
        body.rates![code],
      ]),
    );
    const current = this.shape(await this.store.get(DOC));
    await this.store.put(
      DOC,
      { rates: cleanRates(wanted, current.rates), ratesAt: new Date(), updatedAt: new Date() },
      { merge: true },
    );
    return this.shape(await this.store.get(DOC));
  }

  /** Pays proposés au client, et devises que l'on sait convertir aujourd'hui. */
  async offer(): Promise<{
    countries: { code: string; currency: string }[];
    convertible: string[];
  }> {
    const settings = await this.read();
    return {
      countries: settings.countries
        .filter((item) => item.active)
        .map(({ code, currency }) => ({ code, currency })),
      convertible: usable(settings)
        ? FX_CURRENCIES.filter((code) => settings.rates[code] > 0)
        : [],
    };
  }

  /** Montant à payer depuis `country` pour `cents` centièmes de `currency`. */
  async quote(cents: number, currency: string, country: string): Promise<PaymentQuote> {
    const settings = await this.read();
    const rule = settings.countries.find((item) => item.code === country.toUpperCase());
    if (!rule?.active) {
      throw new BadRequestException('Le paiement en ligne n’est pas ouvert depuis ce pays.');
    }
    const source = currency.toUpperCase();
    let rate = 1;
    if (source !== rule.currency) {
      const from = settings.rates[source];
      const to = settings.rates[rule.currency];
      if (!from || !to || !usable(settings)) {
        throw new BadRequestException(
          `La conversion ${source} vers ${rule.currency} n’est pas disponible pour le moment.`,
        );
      }
      rate = (to / from) * (1 + rule.conversionBps / 10_000);
    }
    const exact = (cents / 100) * rate;
    const base = roundUp(exact);
    const amount = roundUp(exact * (1 + rule.feeBps / 10_000) + rule.feeFixed);
    return { country: rule.code, currency: rule.currency, rate, base, fee: amount - base, amount };
  }

  private async trace(actor: string, fields: string[]): Promise<void> {
    if (!this.firestore.ready) return;
    const id = newId();
    await this.firestore.client
      .collection(COLLECTIONS.audit)
      .doc(id)
      .set({
        id,
        action: 'fx.update',
        target: 'Paiement international',
        fields,
        detail: null,
        actorId: null,
        actorName: actor,
        actorRole: null,
        createdAt: new Date(),
      })
      .catch(() => undefined);
  }
}

/** Unité entière supérieure ; la tolérance absorbe l'imprécision des flottants. */
function roundUp(value: number): number {
  return Math.ceil(Number((value - 1e-6).toFixed(6)));
}

function cleanRates(
  input: Record<string, number>,
  current: Record<string, number>,
): Record<string, number> {
  const next = { ...current };
  for (const code of FX_CURRENCIES) {
    if (code === 'USD' || input[code] === undefined) continue;
    const value = Number(input[code]);
    if (!Number.isFinite(value) || value <= 0 || value > 1e7) {
      throw new BadRequestException(`Taux invalide pour ${code}.`);
    }
    next[code] = value;
  }
  return { ...next, USD: 1 };
}

/** Des taux automatiques trop vieux ne servent plus à rien facturer. */
function usable(settings: FxSettings): boolean {
  return !settings.autoRates || ageOf(settings.ratesAt) <= STALE_AFTER;
}

function ageOf(date: Date | null): number {
  return date ? Date.now() - date.getTime() : Infinity;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
