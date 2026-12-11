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
  COSMETICS: { percent: 15, perKgCents: 0, active: true, note: 'Emballage renforcé, envoi aérien.' },
  MEDICINES: { percent: 25, perKgCents: 0, active: true, note: 'Chaîne du froid et documents douaniers.' },
  FOOD: { percent: 10, perKgCents: 0, active: true, note: 'Périssable : manutention accélérée.' },
  ELECTRONICS: { percent: 8, perKgCents: 0, active: true, note: 'Valeur déclarée élevée, assurance incluse.' },
  CLOTHING: { percent: 0, perKgCents: 0, active: false, note: 'Tarif standard.' },
  DOCUMENTS: { percent: 0, perKgCents: 0, active: false, note: 'Tarif standard.' },
  MACHINERY: { percent: 5, perKgCents: 0, active: true, note: 'Manutention lourde.' },
  OTHER: { percent: 0, perKgCents: 0, active: false, note: 'Tarif standard.' },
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
  } | null;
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
      minimumCents: number;
      currency: string;
      leadTime: string;
      mode: RateRecord['mode'];
    }[]
  > {
    const rates = await this.list({ activeOnly: true });
    return rates.map((rate) => ({
      fromCountry: rate.fromCountry,
      toCountry: rate.toCountry,
      perKgCents: rate.perKgCents,
      minimumCents: rate.minimumCents,
      currency: rate.currency,
      leadTime: rate.leadTime,
      mode: rate.mode,
    }));
  }

  /** Ce que la vitrine affiche : la règle, pas les prix négociés du corridor. */
  async publicCategoryFees(): Promise<
    { code: CargoCategory; percent: number; perKgCents: number; note: string }[]
  > {
    const fees = await this.listCategoryFees();
    return (Object.keys(fees) as CargoCategory[])
      .filter((code) => fees[code].active && (fees[code].percent > 0 || fees[code].perKgCents > 0))
      .map((code) => ({
        code,
        percent: fees[code].percent,
        perKgCents: fees[code].perKgCents,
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
      const [rates, fees] = await Promise.all([
        this.list({ activeOnly: true }),
        this.listCategoryFees(),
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

      return {
        found: true,
        totalCents,
        currency: rate.currency,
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
