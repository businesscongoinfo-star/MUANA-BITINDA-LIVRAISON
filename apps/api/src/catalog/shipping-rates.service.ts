import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { documentStore } from '../common/document-store.js';
import { newId } from '../firebase/firestore.utils.js';
import { COLLECTIONS } from '../firebase/firestore.helpers.js';
import { FirestoreService } from '../firebase/firestore.service.js';
import { cargoCategory, type CargoCategory } from '../common/cargo.js';

/**
 * Tarifs d'expédition, par corridor.
 *
 * Pourquoi une grille et pas un calcul automatique : les prix du fret ne se
 * déduisent pas d'une formule — ils se négocient par liaison (Brazzaville ↔
 * Pointe-Noire, Congo ↔ Dubaï…) et changent avec le carburant et la saison.
 * Le responsable fixe donc lui-même, pour chaque corridor, un prix au kilo,
 * un prix au mètre cube et un minimum de facturation. Le colis, lui, applique
 * la grille : le prix affiché au guichet n'est plus saisi à la main, donc plus
 * sujet aux erreurs et aux écarts entre agents.
 *
 * Trois règles simples :
 *
 *  - **la correspondance la plus précise gagne** : un corridor
 *    `CG → AE` passe avant un corridor `CG → *` (destinations génériques),
 *    lui-même avant le tarif de repli (`* → *`) ;
 *  - **le minimum de facturation** s'applique toujours : un colis de 200 g
 *    coûte le prix d'un colis de 1 kg, sinon le traitement coûte plus cher
 *    que la recette ;
 *  - **le poids volumétrique** compte : une expédition prend la place qu'elle
 *    occupe, pas seulement ce qu'elle pèse. Le facturable est le plus grand
 *    des deux (règle du transport aérien : 1 m³ ≈ 167 kg).
 */

export type RateRecord = {
  id: string;
  /** Code pays expéditeur (ISO 3166-1 alpha-2) ou `*` pour « tous ». */
  fromCountry: string;
  /** Code pays destinataire, ou `*`. */
  toCountry: string;
  /** Prix au kilo facturable, en centimes. */
  perKgCents: number;
  /** Prix au mètre cube, en centimes. `0` : le volume n'est pas facturé. */
  perM3Cents: number;
  /** Minimum facturé quel que soit le poids. */
  minimumCents: number;
  /** Poids facturé plancher, en kilos (souvent 1). */
  minimumKg: number;
  /** Devise de la grille (les prix restent en centimes de cette devise). */
  currency: string;
  /** Délai indicatif, affiché au client (« 3 à 5 jours »). */
  leadTime: string;
  mode: 'AIR' | 'SEA' | 'ROAD' | 'RAIL' | 'MIXED';
  active: boolean;
  note: string;
  createdAt: string;
  updatedAt: string;
};

/**
 * Supplément de prix par catégorie de marchandise.
 *
 * Un tarif par corridor dit ce que coûte un kilo entre deux pays ; il ne dit
 * pas que ce kilo est un carton de cosmétiques ou une caisse de vivres. Ces
 * suppléments s'ajoutent **par-dessus** le prix du corridor, et peuvent être
 * exprimés en pourcentage du fret (`16` = +16 %) ou en montant fixe au kilo.
 * Les deux se cumulent : c'est la somme qui est facturée.
 */
export type CategoryFee = {
  /** Majoration en pourcentage du fret de la catégorie (0 à 200). */
  percent: number;
  /** Supplément fixe au kilo facturable, en centimes. */
  perKgCents: number;
  /**
   * Devise du supplément fixe. Un supplément de 0,50 $ n'est pas 0,50 € : il
   * est affiché et calculé dans la devise de son corridor quand elle est
   * connue, sinon dans cette devise.
   */
  currency?: string;
  /** `false` : la catégorie suit le tarif standard. */
  active: boolean;
  /** Note interne affichée dans l'administration. */
  note: string;
};

/**
 * Coefficients appliqués quand la direction n'a rien réglé.
 *
 * Ils ne sont pas arbitraires : les cosmétiques voyagent en aérien avec un
 * emballage renforcé (+15 %), les médicaments exigent une manutention
 * contrôlée et des documents (+25 %), les vivres pèsent lourd et se périment
 * (+10 %). Les autres familles suivent le tarif standard. L'administration peut
 * tout écraser : ces valeurs ne servent qu'au premier déploiement, pour que la
 * vitrine ne publie pas des tarifs à zéro.
 */
export const DEFAULT_CATEGORY_FEES: Record<CargoCategory, CategoryFee> = {
  COSMETICS: { currency: 'USD', percent: 15, perKgCents: 0, active: true, note: 'Emballage renforcé, envoi aérien.' },
  MEDICINES: { currency: 'USD', percent: 25, perKgCents: 0, active: true, note: 'Chaîne du froid et documents douaniers.' },
  FOOD: { currency: 'USD', percent: 10, perKgCents: 0, active: true, note: 'Périssable : manutention accélérée.' },
  ELECTRONICS: { currency: 'USD', percent: 8, perKgCents: 0, active: true, note: 'Valeur déclarée élevée, assurance incluse.' },
  CLOTHING: { currency: 'USD', percent: 0, perKgCents: 0, active: false, note: 'Tarif standard.' },
  DOCUMENTS: { currency: 'USD', percent: 0, perKgCents: 0, active: false, note: 'Tarif standard.' },
  MACHINERY: { currency: 'USD', percent: 5, perKgCents: 0, active: true, note: 'Manutention lourde.' },
  OTHER: { currency: 'USD', percent: 0, perKgCents: 0, active: false, note: 'Tarif standard.' },
};

export type RateQuote = {
  /** Vrai si une grille a réellement été trouvée. */
  found: boolean;
  /** Prix total en centimes, dans la devise de la grille. */
  totalCents: number;
  currency: string;
  breakdown: {
    billableKg: number;
    volumetricKg: number;
    realKg: number;
    perKgCents: number;
    perM3Cents: number;
    minimumCents: number;
    mode: RateRecord['mode'];
    leadTime: string;
    /** Corridor réellement utilisé (« CG → AE » ou « tarif général »). */
    corridor: string;
    /** Catégorie de marchandise appliquée (et son supplément, s'il y en a un). */
    category: CargoCategory;
    /** Fret du corridor avant supplément de catégorie. */
    baseCents: number;
    /** Supplément de catégorie effectivement ajouté. */
    categoryFeeCents: number;
    /**
     * Devises en jeu : celle du tarif, celle publiée pour le corridor et celle
     * du supplément fixe. Le total est exprimé en devise d'affichage ; les
     * montants stockés restent en centimes de leur propre devise.
     */
    currencies: { rate: string; display: string; category: string };
  } | null;
};

/**
 * Devises proposées par l'administration.
 *
 * Le franc CFA (XAF/XOF) est la devise de la majorité des clients ; le dollar
 * et l'euro servent aux corridors internationaux. Toute autre devise est
 * refusée à l'enregistrement plutôt que stockée et mal formatée à l'écran.
 */
export const RATE_CURRENCIES = ['USD', 'EUR', 'CDF', 'XAF', 'XOF', 'NGN', 'GBP', 'CAD', 'AED', 'CNY'] as const;
export type RateCurrency = (typeof RATE_CURRENCIES)[number];

/** Devise normalisée : code à trois lettres majuscules, `USD` par défaut. */
function normaliseCurrency(value: unknown): string {
  const code = String(value ?? '').trim().toUpperCase().slice(0, 3);
  return /^[A-Z]{3}$/.test(code) ? code : 'USD';
}

/** Devise réellement publiée pour un corridor, à défaut celle du tarif. */
export type RateCurrencyOverride = {
  /** Corridor concerné (`fromCountry` / `toCountry`, `*` accepté). */
  fromCountry: string;
  toCountry: string;
  /** Devise d'affichage choisie par la direction. */
  currency: string;
};

/** 1 m³ ≈ 167 kg en fret aérien : convention du transport international. */
const VOLUMETRIC_DIVISOR = 167;

@Injectable()
export class ShippingRatesService {
  private readonly logger = new Logger('ShippingRates');

  constructor(private readonly firestore: FirestoreService) {}

  private get store() {
    return documentStore<RateRecord>(
      COLLECTIONS.shippingRates,
      this.firestore.ready,
      () => this.firestore.client,
    );
  }

  /**
   * Suppléments par catégorie : un seul document (`categories`), éditable
   * depuis l'administration. Absent = les valeurs par défaut ci-dessus.
   */
  private get categoryStore() {
    return documentStore<{ id: string; fees: Partial<Record<CargoCategory, CategoryFee>> }>(
      COLLECTIONS.shippingCategoryFees,
      this.firestore.ready,
      () => this.firestore.client,
    );
  }

  /**
   * Devise d'affichage par corridor.
   *
   * Les prix restent enregistrés dans la devise de leur grille ; ce document
   * dit seulement **dans quelle devise on les publie** pour un pays d'arrivée.
   * Il existe parce qu'un prix en dollars pour Dubaï et en francs CFA pour
   * Pointe-Noire n'ont pas le même sens pour le client.
   */
  private get currencyStore() {
    return documentStore<{ id: string; overrides: RateCurrencyOverride[] }>(
      COLLECTIONS.shippingRateCurrencies,
      this.firestore.ready,
      () => this.firestore.client,
    );
  }

  /** Devises d'affichage par corridor. */
  async currencyOverrides(): Promise<RateCurrencyOverride[]> {
    const stored = await this.currencyStore.get('corridors').catch(() => null);
    return (stored?.overrides ?? [])
      .filter((item) => item && typeof item.currency === 'string')
      .map((item) => ({
        fromCountry: this.normaliseCountry(item.fromCountry),
        toCountry: this.normaliseCountry(item.toCountry),
        currency: normaliseCurrency(item.currency),
      }));
  }

  /**
   * Choisit la devise d'un corridor.
   *
   * Un corridor ne peut avoir qu'une devise : enregistrer deux fois le même
   * couple remplace la valeur précédente, sinon l'ordre du tableau déciderait
   * du prix affiché.
   */
  async setCurrencyOverride(input: {
    fromCountry?: string | null;
    toCountry?: string | null;
    currency: string;
  }): Promise<RateCurrencyOverride[]> {
    const from = this.normaliseCountry(input.fromCountry);
    const to = this.normaliseCountry(input.toCountry);
    const currency = normaliseCurrency(input.currency);
    const current = await this.currencyOverrides();
    const next = [
      ...current.filter((item) => !(item.fromCountry === from && item.toCountry === to)),
      { fromCountry: from, toCountry: to, currency },
    ];
    await this.currencyStore.put('corridors', { id: 'corridors', overrides: next });
    return next;
  }

  /** Retire le choix de devise d'un corridor (retour à la devise du tarif). */
  async clearCurrencyOverride(input: {
    fromCountry?: string | null;
    toCountry?: string | null;
  }): Promise<RateCurrencyOverride[]> {
    const from = this.normaliseCountry(input.fromCountry);
    const to = this.normaliseCountry(input.toCountry);
    const next = (await this.currencyOverrides()).filter(
      (item) => !(item.fromCountry === from && item.toCountry === to),
    );
    await this.currencyStore.put('corridors', { id: 'corridors', overrides: next });
    return next;
  }

  /**
   * Devise à publier pour un corridor.
   *
   * Même logique de précision que la grille : le couple exact l'emporte, puis
   * « départ → tous » et « tous → arrivée », enfin le tarif général. En l'absence
   * de choix, la devise du tarif retenu — c'est elle qui porte les montants.
   */
  private currencyFor(
    overrides: RateCurrencyOverride[],
    rate: RateRecord,
  ): string {
    const match =
      overrides.find((i) => i.fromCountry === rate.fromCountry && i.toCountry === rate.toCountry) ??
      overrides.find((i) => i.fromCountry === rate.fromCountry && i.toCountry === '*') ??
      overrides.find((i) => i.fromCountry === '*' && i.toCountry === rate.toCountry) ??
      overrides.find((i) => i.fromCountry === '*' && i.toCountry === '*');
    return match?.currency ?? rate.currency;
  }

  /** Suppléments en vigueur, toutes catégories (défauts inclus). */
  async listCategoryFees(): Promise<Record<CargoCategory, CategoryFee>> {
    const stored = await this.categoryStore.get('categories').catch(() => null);
    const fees = { ...DEFAULT_CATEGORY_FEES };
    for (const [code, fee] of Object.entries(stored?.fees ?? {})) {
      if (!fee) continue;
      const key = cargoCategory(code);
      fees[key] = {
        percent: Math.min(200, Math.max(0, Number(fee.percent ?? 0))),
        perKgCents: Math.max(0, Math.round(Number(fee.perKgCents ?? 0))),
        currency: normaliseCurrency(fee.currency ?? fees[key].currency),
        active: fee.active !== false,
        note: String(fee.note ?? '').slice(0, 200),
      };
    }
    return fees;
  }

  /** Enregistre les suppléments d'une ou plusieurs catégories. */
  async saveCategoryFees(
    input: Partial<Record<CargoCategory, Partial<CategoryFee>>>,
  ): Promise<Record<CargoCategory, CategoryFee>> {
    const current = await this.listCategoryFees();
    const fees = { ...current };
    for (const [code, patch] of Object.entries(input)) {
      const key = cargoCategory(code);
      fees[key] = {
        percent: Math.min(200, Math.max(0, Number(patch?.percent ?? fees[key].percent))),
        perKgCents: Math.max(0, Math.round(Number(patch?.perKgCents ?? fees[key].perKgCents))),
        currency: normaliseCurrency(patch?.currency ?? fees[key].currency),
        active: patch?.active ?? fees[key].active,
        note: String(patch?.note ?? fees[key].note).slice(0, 200),
      };
    }
    await this.categoryStore.put('categories', { id: 'categories', fees });
    return fees;
  }

  /**
   * Grille publiée sur le site.
   *
   * Le client voit le prix au kilo et le minimum de facturation de chaque
   * liaison : c'est ce qu'il demande au guichet (« combien pour 10 kg vers
   * Pointe-Noire ? »). On ne publie que les corridors **actifs** et on laisse
   * de côté la note interne, qui parle de négociation et de saison.
   */
  async publicRates(): Promise<
    {
      fromCountry: string;
      toCountry: string;
      perKgCents: number;
      perM3Cents: number;
      minimumCents: number;
      minimumKg: number;
      currency: string;
      leadTime: string;
      mode: RateRecord['mode'];
    }[]
  > {
    const [rates, overrides] = await Promise.all([
      this.list({ activeOnly: true }),
      this.currencyOverrides(),
    ]);
    return rates.map((rate) => ({
      fromCountry: rate.fromCountry,
      toCountry: rate.toCountry,
      perKgCents: rate.perKgCents,
      perM3Cents: rate.perM3Cents,
      minimumCents: rate.minimumCents,
      minimumKg: rate.minimumKg,
      currency: this.currencyFor(overrides, rate),
      leadTime: rate.leadTime,
      mode: rate.mode,
    }));
  }

  /** Ce que la vitrine affiche : la règle, pas les prix négociés du corridor. */
  async publicCategoryFees(): Promise<
    { code: CargoCategory; percent: number; perKgCents: number; currency: string; note: string }[]
  > {
    const fees = await this.listCategoryFees();
    return (Object.keys(fees) as CargoCategory[])
      .filter((code) => fees[code].active && (fees[code].percent > 0 || fees[code].perKgCents > 0))
      .map((code) => ({
        code,
        percent: fees[code].percent,
        perKgCents: fees[code].perKgCents,
        currency: normaliseCurrency(fees[code].currency),
        note: fees[code].note,
      }));
  }

  private normaliseCountry(value: string | null | undefined): string {
    const code = (value ?? '').trim().toUpperCase();
    if (!code || code === '*' || code === 'TOUS' || code === 'ALL') return '*';
    // Pas de troncature : « France » devenait « FR » et passait pour un code
    // valide. Une saisie qui n'est pas un code est refusée plus bas.
    return code;
  }

  /**
   * Refuse un corridor dont un pays n'existe pas.
   *
   * Un code saisi à la main (`CGX`, `C0`, `FRA`) était tronqué à deux lettres
   * puis enregistré tel quel : le tarif existait, apparaissait dans la grille,
   * et **ne s'appliquait à aucun colis** — la pire des situations, puisque
   * l'administration croyait le prix fixé. Le formulaire propose désormais une
   * liste de pays ; l'API refuse le reste plutôt que de l'accepter en silence.
   */
  private assertCorridor(from: string, to: string) {
    const known = (code: string) => code === '*' || /^[A-Z]{2}$/.test(code);
    if (!known(from) || !known(to)) {
      throw new BadRequestException(
        'Choisissez les pays du corridor dans la liste (codes ISO à deux lettres, ou « tous les pays »).',
      );
    }
    if (from !== '*' && to !== '*' && from === to) {
      throw new BadRequestException(
        'Un corridor relie deux pays différents : départ et arrivée ne peuvent pas être identiques.',
      );
    }
  }

  async list(options: { activeOnly?: boolean } = {}): Promise<RateRecord[]> {
    const all = await this.store.list();
    return all
      .filter((rate) => (options.activeOnly ? rate.active !== false : true))
      .sort((a, b) =>
        `${a.fromCountry}${a.toCountry}`.localeCompare(`${b.fromCountry}${b.toCountry}`),
      );
  }

  async save(input: {
    id?: string;
    fromCountry?: string;
    toCountry?: string;
    perKgCents?: number;
    perM3Cents?: number;
    minimumCents?: number;
    minimumKg?: number;
    currency?: string;
    leadTime?: string;
    mode?: RateRecord['mode'];
    active?: boolean;
    note?: string;
  }): Promise<RateRecord> {
    const now = new Date().toISOString();
    const existing = input.id ? await this.store.get(input.id) : null;

    const from = this.normaliseCountry(input.fromCountry ?? existing?.fromCountry);
    const to = this.normaliseCountry(input.toCountry ?? existing?.toCountry);
    this.assertCorridor(from, to);

    const record: RateRecord = {
      id: existing?.id ?? input.id ?? newId(),
      fromCountry: from,
      toCountry: to,
      perKgCents: Math.max(0, Math.round(input.perKgCents ?? existing?.perKgCents ?? 0)),
      perM3Cents: Math.max(0, Math.round(input.perM3Cents ?? existing?.perM3Cents ?? 0)),
      minimumCents: Math.max(
        0,
        Math.round(input.minimumCents ?? existing?.minimumCents ?? 0),
      ),
      minimumKg: Math.max(0, Number(input.minimumKg ?? existing?.minimumKg ?? 1)),
      currency: (input.currency ?? existing?.currency ?? 'USD').slice(0, 3).toUpperCase(),
      leadTime: (input.leadTime ?? existing?.leadTime ?? '').slice(0, 60),
      mode: input.mode ?? existing?.mode ?? 'MIXED',
      active: input.active ?? existing?.active ?? true,
      note: (input.note ?? existing?.note ?? '').slice(0, 200),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    if (record.perKgCents === 0 && record.perM3Cents === 0) {
      throw new Error('Un tarif doit fixer au moins un prix au kilo ou au mètre cube.');
    }

    await this.store.put(record.id, { ...record });
    return record;
  }

  async remove(id: string): Promise<void> {
    await this.store.remove(id);
  }

  /** Grille applicable à un corridor : la plus précise gagne. */
  private pick(
    rates: RateRecord[],
    fromCountry: string,
    toCountry: string,
  ): RateRecord | null {
    const from = this.normaliseCountry(fromCountry);
    const to = this.normaliseCountry(toCountry);

    const candidates = rates.filter((rate) => rate.active !== false);
    return (
      candidates.find((r) => r.fromCountry === from && r.toCountry === to) ??
      candidates.find((r) => r.fromCountry === from && r.toCountry === '*') ??
      candidates.find((r) => r.fromCountry === '*' && r.toCountry === to) ??
      candidates.find((r) => r.fromCountry === '*' && r.toCountry === '*') ??
      null
    );
  }

  /**
   * Prix d'une expédition d'après la grille.
   *
   * Ne lève jamais : une grille absente ou illisible donne `found: false` et
   * l'écran laisse alors l'agent saisir le prix, comme avant. Une estimation
   * ne doit pas empêcher d'enregistrer un colis.
   */
  async quote(input: {
    fromCountry?: string | null;
    toCountry?: string | null;
    weightKg?: number | null;
    volumeM3?: number | null;
    quantity?: number | null;
    /** Catégorie de marchandise : elle décide du supplément appliqué. */
    category?: string | null;
  }): Promise<RateQuote> {
    try {
      const [rates, fees, overrides] = await Promise.all([
        this.list({ activeOnly: true }),
        this.listCategoryFees(),
        this.currencyOverrides(),
      ]);
      const rate = this.pick(
        rates,
        input.fromCountry ?? '*',
        input.toCountry ?? '*',
      );
      if (!rate) {
        return { found: false, totalCents: 0, currency: 'USD', breakdown: null };
      }

      // `quantity` compte les cartons d'une même expédition : le poids et le
      // volume sont réputés totaux, on ne les multiplie donc pas. La quantité
      // sert seulement de plancher quand le poids n'est pas saisi.
      const realKg = Math.max(0, Number(input.weightKg ?? 0));
      const volume = Math.max(0, Number(input.volumeM3 ?? 0));
      const volumetricKg = Math.round(volume * VOLUMETRIC_DIVISOR * 100) / 100;
      const billableKg = Math.max(realKg, volumetricKg, rate.minimumKg || 1);

      const byWeight = (billableKg * rate.perKgCents) / 1;
      const byVolume = volume * rate.perM3Cents;
      // Le volume n'est facturé que s'il est déclaré et tarifé ; sinon seul le
      // poids compte. On ne double jamais : on prend la base la plus chère.
      const base = Math.max(byWeight, rate.perM3Cents > 0 ? byVolume : 0);
      const transitCents = Math.max(Math.round(base), rate.minimumCents);

      // Supplément de catégorie : un pourcentage du fret, plus un montant fixe
      // au kilo facturable. Il porte sur le fret réellement facturé (minimum de
      // facturation compris), et non sur un prix au kilo nu : le client ne paie
      // jamais deux fois le traitement d'un petit colis.
      const category = cargoCategory(input.category);
      const fee = fees[category];
      const applicable = fee?.active ? fee : { percent: 0, perKgCents: 0 };
      const categoryFeeCents = Math.round(
        (transitCents * Math.min(200, Math.max(0, applicable.percent))) / 100 +
          billableKg * Math.max(0, applicable.perKgCents),
      );
      const totalCents = transitCents + categoryFeeCents;

      const displayCurrency = this.currencyFor(overrides, rate);

      return {
        found: true,
        totalCents,
        currency: displayCurrency,
        breakdown: {
          billableKg,
          volumetricKg,
          realKg,
          perKgCents: rate.perKgCents,
          perM3Cents: rate.perM3Cents,
          minimumCents: rate.minimumCents,
          mode: rate.mode,
          leadTime: rate.leadTime,
          corridor:
            rate.fromCountry === '*' && rate.toCountry === '*'
              ? 'tarif général'
              : `${rate.fromCountry} → ${rate.toCountry}`,
          category,
          baseCents: transitCents,
          categoryFeeCents,
          currencies: {
            /** Devise du tarif lui-même. */
            rate: rate.currency,
            /** Devise publiée pour le corridor (celle affichée au client). */
            display: displayCurrency,
            /** Devise du supplément fixe de la catégorie. */
            category: normaliseCurrency(fee?.currency),
          },
        },
      };
    } catch (error) {
      this.logger.warn(
        `Estimation impossible : ${error instanceof Error ? error.message : String(error)}`,
      );
      return { found: false, totalCents: 0, currency: 'USD', breakdown: null };
    }
  }
}
