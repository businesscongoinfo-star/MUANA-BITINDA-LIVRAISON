import { createHash } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { documentStore } from '../common/document-store.js';
import { COLLECTIONS } from '../firebase/firestore.helpers.js';
import { newId } from '../firebase/firestore.utils.js';
import { FirestoreService } from '../firebase/firestore.service.js';
import { ShopService } from '../shop/shop.service.js';
import { ShopVendorService, type VendorRecord } from '../shop/shop-vendor.service.js';
import { MailerService } from '../notifications/mailer.service.js';
import {
  payoutToReviewEmail,
  payoutVendorEmail,
} from '../notifications/notification-templates.js';
import {
  MonerailsService,
  type MobileOperator,
  type PayoutOutcome,
} from './monerails.service.js';
import {
  MIN_PAYOUT,
  type CreatePayoutDto,
  type PayoutMethod,
  type RequestPayoutDto,
} from './payouts.dto.js';

/**
 * `REQUESTED` attend la direction, `SENDING` a été remis à MonéRails sans
 * réponse certaine, `PROCESSING` est en route. Les trois autres sont définitifs.
 */
export type PayoutStatus =
  | 'REQUESTED'
  | 'SENDING'
  | 'PROCESSING'
  | 'PAID'
  | 'FAILED'
  | 'REFUSED';

export type PayoutRecord = {
  id: string;
  kind: 'PAYOUT';
  /** Boutique débitée, ou `null` pour un décaissement de l'entreprise. */
  vendorId: string | null;
  vendorName: string | null;
  recipientName: string;
  /** Absents des premiers décaissements, tous Mobile Money en francs CFA. */
  currency?: string;
  method?: PayoutMethod;
  bankName?: string | null;
  accountNumber?: string | null;
  /** Référence du virement, saisie par la direction. */
  bankReference?: string | null;
  phone: string;
  operator: MobileOperator;
  operatorCode: string | null;
  /** Unités entières de `currency`, reçues en totalité par le bénéficiaire. */
  amount: number;
  /** Frais MonéRails, à la charge de l'entreprise. */
  fee: number | null;
  reason: string;
  status: PayoutStatus;
  /** Numéro d'envoi : chaque nouvel essai après un refus a sa référence. */
  attempt: number;
  gatewayId: string | null;
  /** Dernier refus, échec ou motif, montré à l'écran. */
  note: string | null;
  requestedBy: string;
  reviewedBy: string | null;
  createdAt: Date;
  updatedAt: Date;
};

/** Un solde à retirer, et la personne à prévenir de chaque étape. */
export type PayoutAccount = { id: string; name: string; reason: string };
export type PayoutNews = Parameters<typeof payoutVendorEmail>[0];

/**
 * Autre origine de soldes que les ventes d'une boutique (les livraisons à
 * moto). Ses comptes se reconnaissent au préfixe de leur identifiant.
 */
export type PayoutSource = {
  prefix: string;
  earnings: (accountId: string) => Promise<Record<string, { available: number; pending: number }>>;
  notify: (accountId: string, news: PayoutNews) => Promise<void>;
};

/** Total réservé ou versé par boutique : le verrou qui empêche un double retrait. */
type LedgerRecord = { id: string; kind: 'LEDGER'; reserved: number };

const currencyOf = (record: { currency?: string }) => record.currency ?? 'XAF';
/** Un verrou par boutique et par devise ; celui du franc CFA garde son nom d'origine. */
const ledgerId = (vendorId: string, currency: string) =>
  currency === 'XAF' ? `ledger-${vendorId}` : `ledger-${vendorId}-${currency}`;
const referenceOf = (record: PayoutRecord) => `payout-${record.id}-${record.attempt}`;
const isOpen = (record: PayoutRecord) =>
  record.status === 'SENDING' || record.status === 'PROCESSING';

@Injectable()
export class PayoutsService {
  private readonly logger = new Logger('Payouts');
  private readonly checks = new Map<string, number>();
  private readonly sources: PayoutSource[] = [];

  constructor(
    private readonly firestore: FirestoreService,
    private readonly monerails: MonerailsService,
    private readonly shop: ShopService,
    @Optional() private readonly vendors?: ShopVendorService,
    @Optional() private readonly mailer?: MailerService,
  ) {}

  /** Branche une autre origine de soldes sur les mêmes retraits. */
  addSource(source: PayoutSource): void {
    this.sources.push(source);
  }

  private sourceOf(accountId: string): PayoutSource | undefined {
    return this.sources.find((source) => accountId.startsWith(source.prefix));
  }

  private earningsOf(accountId: string) {
    return this.sourceOf(accountId)?.earnings(accountId) ?? this.shop.vendorEarnings(accountId);
  }

  private get store() {
    return documentStore<PayoutRecord | LedgerRecord>(
      COLLECTIONS.shopPayouts,
      this.firestore.ready,
      () => this.firestore.client,
    );
  }

  private async records(): Promise<PayoutRecord[]> {
    const rows = await this.store.list();
    return rows
      .filter((row): row is PayoutRecord => row.kind === 'PAYOUT')
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  // ------------------------------------------------------------- vendeur

  async wallet(vendorId: string) {
    const mine = (await this.records()).filter((row) => row.vendorId === vendorId);
    const items = await this.refreshOpen(mine);
    const earnings = await this.earningsOf(vendorId);
    const currencies = [
      ...new Set([...Object.keys(earnings), ...items.map(currencyOf)]),
    ].sort((a, b) => Number(b === 'XAF') - Number(a === 'XAF') || a.localeCompare(b));
    const balances = (currencies.length > 0 ? currencies : ['XAF']).map((currency) => {
      const sum = (statuses: PayoutStatus[]) =>
        items
          .filter((row) => currencyOf(row) === currency && statuses.includes(row.status))
          .reduce((total, row) => total + row.amount, 0);
      const { available, pending } = earnings[currency] ?? { available: 0, pending: 0 };
      const inProgress = sum(['REQUESTED', 'SENDING', 'PROCESSING']);
      const paid = sum(['PAID']);
      return {
        currency,
        available: Math.max(0, available - inProgress - paid),
        pending,
        inProgress,
        paid,
      };
    });
    return {
      configured: this.monerails.configured,
      minimum: MIN_PAYOUT,
      balances,
      // Le vendeur ne voit ni les frais de l'entreprise, ni qui a traité.
      items: items.slice(0, 50).map((row) => ({
        id: row.id,
        amount: row.amount,
        currency: currencyOf(row),
        method: row.method ?? 'MOBILE',
        bankName: row.bankName ?? null,
        accountNumber: row.accountNumber ?? null,
        bankReference: row.bankReference ?? null,
        phone: row.phone,
        operator: row.operator,
        status: row.status,
        note: row.status === 'REFUSED' || row.status === 'FAILED' ? row.note : null,
        createdAt: row.createdAt,
      })),
    };
  }

  async request(vendor: VendorRecord, actor: string, dto: RequestPayoutDto) {
    if (vendor.status !== 'ACTIVE') {
      throw new BadRequestException('Votre boutique doit être active pour demander un retrait.');
    }
    return this.requestFor({ id: vendor.id, name: vendor.name, reason: `Ventes de ${vendor.name}` }, actor, dto);
  }

  /** Retrait demandé par le titulaire d'un solde, quelle que soit son origine. */
  requestFor(account: PayoutAccount, actor: string, dto: RequestPayoutDto) {
    return this.create(dto, {
      vendorId: account.id,
      vendorName: account.name,
      reason: account.reason,
      actor,
    });
  }

  /** Déjà retiré ou en cours de retrait, dans cette devise. */
  async reserved(accountId: string, currency: string): Promise<number> {
    return reservedOf(await this.store.get(ledgerId(accountId, currency)));
  }

  /** Mobile Money parti ou en route depuis cet instant, pour le plafond du jour. */
  async mobileSince(accountId: string, since: Date): Promise<number> {
    return (await this.records())
      .filter(
        (row) =>
          row.vendorId === accountId &&
          row.method !== 'BANK' &&
          ['SENDING', 'PROCESSING', 'PAID'].includes(row.status) &&
          new Date(row.createdAt) >= since,
      )
      .reduce((total, row) => total + row.amount, 0);
  }

  // ----------------------------------------------------------- direction

  async list() {
    const [records, balance] = await Promise.all([this.records(), this.monerails.balance()]);
    return {
      configured: this.monerails.configured,
      live: this.monerails.key.startsWith('mr_live_'),
      balance,
      minimum: MIN_PAYOUT,
      items: (await this.refreshOpen(records)).slice(0, 200),
    };
  }

  createDirect(actor: string, dto: CreatePayoutDto) {
    return this.create(dto, {
      vendorId: null,
      vendorName: null,
      reason: dto.reason.trim(),
      actor,
    });
  }

  private async create(
    dto: RequestPayoutDto,
    context: { vendorId: string | null; vendorName: string | null; reason: string; actor: string },
  ): Promise<{ id: string }> {
    const method = dto.method ?? 'MOBILE';
    const currency = (dto.currency ?? 'XAF').toUpperCase();
    const phone = method === 'MOBILE' ? this.mobileTarget(dto, currency) : '';
    const id = createHash('sha256')
      .update(`${context.vendorId ?? 'direct'}:${dto.clientKey}`)
      .digest('hex')
      .slice(0, 24);
    const now = new Date();
    const record: Omit<PayoutRecord, 'id'> = {
      kind: 'PAYOUT',
      vendorId: context.vendorId,
      vendorName: context.vendorName,
      recipientName: dto.recipientName.trim(),
      currency,
      method,
      bankName: method === 'BANK' ? dto.bankName!.trim() : null,
      accountNumber: method === 'BANK' ? dto.accountNumber!.trim() : null,
      bankReference: null,
      phone,
      operator: dto.operator ?? this.monerails.hintOf(phone),
      operatorCode: null,
      amount: dto.amount,
      fee: null,
      reason: context.reason,
      status: 'REQUESTED',
      attempt: 0,
      gatewayId: null,
      note: null,
      requestedBy: context.actor,
      reviewedBy: null,
      createdAt: now,
      updatedAt: now,
    };
    const vendorId = context.vendorId;
    const ledger = vendorId ? ledgerId(vendorId, currency) : null;
    const earned = vendorId
      ? ((await this.earningsOf(vendorId))[currency]?.available ?? 0)
      : 0;
    const isNew = await this.store.transact(ledger ? [id, ledger] : [id], (docs) => {
      const writes = new Map<string, Record<string, unknown>>();
      if (docs.has(id)) return { writes, result: false };
      if (ledger) {
        const reserved = reservedOf(docs.get(ledger));
        if (reserved + dto.amount > earned) {
          throw new BadRequestException('Ce montant dépasse votre solde disponible.');
        }
        writes.set(ledger, { kind: 'LEDGER', reserved: reserved + dto.amount });
      }
      writes.set(id, record);
      return { writes, result: true };
    });
    if (isNew) void this.notify({ ...record, id });
    return { id };
  }

  /** Mobile Money : Congo, francs CFA, par MonéRails. Rend le numéro vérifié. */
  private mobileTarget(dto: RequestPayoutDto, currency: string): string {
    if (currency !== 'XAF') {
      throw new BadRequestException(
        'Le Mobile Money ne verse que des francs CFA : choisissez le virement bancaire.',
      );
    }
    if (!this.monerails.configured) {
      throw new BadRequestException('Les retraits Mobile Money ne sont pas encore activés.');
    }
    if (dto.amount < MIN_PAYOUT || dto.amount > 10_000_000) {
      throw new BadRequestException(
        `Un envoi Mobile Money va de ${MIN_PAYOUT} à 10 000 000 francs CFA.`,
      );
    }
    const phone = this.monerails.congoPhone(dto.phone);
    if (!phone) {
      throw new BadRequestException(
        'Numéro Mobile Money incomplet : indiquez un numéro du Congo, par exemple 06 123 45 67.',
      );
    }
    return phone;
  }

  /** Refuse de payer une boutique dont une commande a été annulée depuis. */
  private async assertCovered(record: PayoutRecord): Promise<void> {
    if (!record.vendorId) return;
    const currency = currencyOf(record);
    const [earnings, ledger] = await Promise.all([
      this.earningsOf(record.vendorId),
      this.store.get(ledgerId(record.vendorId, currency)),
    ]);
    if (reservedOf(ledger) > (earnings[currency]?.available ?? 0)) {
      throw new ConflictException(
        'Ce solde ne couvre plus les retraits demandés : une opération a été annulée. Refusez cette demande.',
      );
    }
  }

  /** Enregistre un virement déjà fait par la banque, avec sa référence. */
  async settle(id: string, actor: string, reference: string): Promise<PayoutRecord> {
    const record = await this.get(id);
    if (record.method !== 'BANK') {
      throw new BadRequestException('Seul un virement bancaire s’enregistre à la main.');
    }
    await this.assertCovered(record);
    await this.close(record, ['REQUESTED'], {
      status: 'PAID',
      bankReference: reference.trim(),
      reviewedBy: actor,
      fee: 0,
    });
    void this.trace('payout.settle', record, actor);
    return this.get(id);
  }

  /**
   * Remet le décaissement à MonéRails.
   *
   * Le passage à `SENDING` est exclusif : deux clics, ou deux responsables, ne
   * produisent qu'un envoi.
   */
  async send(id: string, actor: string): Promise<PayoutRecord> {
    const current = await this.get(id);
    if (current.method === 'BANK') {
      throw new BadRequestException('Ce versement se fait par virement, pas par MonéRails.');
    }
    if (!this.monerails.configured) {
      throw new BadRequestException('Aucune clé MonéRails configurée sur le serveur.');
    }
    await this.assertCovered(current);
    const operatorCode = await this.monerails.operatorCode(current.operator);
    const claimed = await this.store.transact([id], (docs) => {
      const row = docs.get(id) as PayoutRecord | undefined;
      if (row?.status !== 'REQUESTED') {
        throw new ConflictException('Ce décaissement a déjà été traité.');
      }
      const patch = {
        status: 'SENDING' as const,
        attempt: row.attempt + 1,
        operatorCode,
        reviewedBy: actor,
        note: null,
        updatedAt: new Date(),
      };
      return { writes: new Map([[id, patch]]), result: { ...row, ...patch } };
    });
    void this.trace('payout.send', claimed, actor);
    await this.submit(claimed);
    return this.get(id);
  }

  /** Relit l'état auprès de MonéRails, ou reprend un envoi resté sans réponse. */
  async check(id: string): Promise<PayoutRecord> {
    const record = await this.get(id);
    if (!isOpen(record)) return record;
    try {
      await this.refresh(record, true);
    } catch (error) {
      this.logger.warn(`Décaissement ${id} illisible : ${messageOf(error)}`);
      throw new ConflictException('MonéRails ne répond pas. Réessayez dans quelques minutes.');
    }
    return this.get(id);
  }

  async refuse(id: string, actor: string, note: string): Promise<PayoutRecord> {
    const record = await this.get(id);
    await this.close(record, ['REQUESTED'], {
      status: 'REFUSED',
      note: note.trim(),
      reviewedBy: actor,
    });
    void this.trace('payout.refuse', record, actor);
    return this.get(id);
  }

  /** Événement `payout.*` : seul l'identifiant sert, l'état est relu à la source. */
  async applyWebhook(gatewayId: string): Promise<void> {
    const payout = await this.monerails.getPayout(gatewayId);
    const id = /^payout-([0-9a-f]+)-\d+$/.exec(payout.clientReference ?? '')?.[1];
    const record = id ? await this.store.get(id) : null;
    // Un décaissement fait depuis le tableau de bord MonéRails n'est pas à nous.
    if (record?.kind === 'PAYOUT') await this.apply(record, payout);
  }

  // ------------------------------------------------------------- moteur

  private async get(id: string): Promise<PayoutRecord> {
    const record = await this.store.get(id);
    if (record?.kind !== 'PAYOUT') throw new NotFoundException('Décaissement introuvable.');
    return record;
  }

  /** Ligne d'historique, sans jamais faire échouer l'opération. */
  private async trace(action: string, record: PayoutRecord, actor: string): Promise<void> {
    if (!this.firestore.ready) return;
    const id = newId();
    await this.firestore.client
      .collection(COLLECTIONS.audit)
      .doc(id)
      .set({
        id,
        action,
        target: record.vendorName ?? record.recipientName,
        fields: [],
        detail: `${record.amount} ${currencyOf(record)}, ${record.phone || record.accountNumber}`,
        actorId: null,
        actorName: actor,
        actorRole: null,
        createdAt: new Date(),
      })
      .catch(() => undefined);
  }

  private async submit(record: PayoutRecord): Promise<void> {
    const attempt = await this.monerails.createPayout({
      amount: record.amount,
      phone: record.phone,
      operatorCode: record.operatorCode ?? record.operator,
      recipientName: record.recipientName,
      description: record.reason,
      reference: referenceOf(record),
    });
    if (attempt.kind === 'accepted') return this.apply(record, attempt.payout);
    // Refus certain : rien n'est parti, la demande revient à valider. Réponse
    // perdue : elle reste `SENDING`, et « Vérifier » la retrouve sans la doubler.
    await this.store.transact([record.id], (docs) => {
      const row = docs.get(record.id) as PayoutRecord | undefined;
      const same = row?.status === 'SENDING' && row.attempt === record.attempt && !row.gatewayId;
      return {
        writes: new Map<string, Record<string, unknown>>(
          same
            ? [
                [
                  record.id,
                  {
                    ...(attempt.kind === 'refused' ? { status: 'REQUESTED' } : {}),
                    note: attempt.message.slice(0, 300),
                    updatedAt: new Date(),
                  },
                ],
              ]
            : [],
        ),
        result: null,
      };
    });
  }

  private async refresh(record: PayoutRecord, resend: boolean): Promise<void> {
    const payout = record.gatewayId
      ? await this.monerails.getPayout(record.gatewayId)
      : await this.monerails.findPayout(referenceOf(record));
    if (payout) await this.apply(record, payout);
    // Introuvable là-bas : même référence et même contenu, donc jamais de double envoi.
    else if (resend) await this.submit(record);
  }

  /** Relit les envois en cours (webhook perdu), au plus une fois toutes les 15 s. */
  private async refreshOpen(records: PayoutRecord[]): Promise<PayoutRecord[]> {
    if (!this.monerails.configured) return records;
    const due = records
      .filter((row) => isOpen(row) && Date.now() - (this.checks.get(row.id) ?? 0) > 15_000)
      .slice(0, 5);
    if (due.length === 0) return records;
    const fresh = new Map<string, PayoutRecord>();
    await Promise.all(
      due.map(async (row) => {
        this.checks.set(row.id, Date.now());
        try {
          await this.refresh(row, false);
          fresh.set(row.id, await this.get(row.id));
        } catch (error) {
          this.logger.warn(`Relecture du décaissement ${row.id} : ${messageOf(error)}`);
        }
      }),
    );
    return records.map((row) => fresh.get(row.id) ?? row);
  }

  private async apply(record: PayoutRecord, payout: PayoutOutcome): Promise<void> {
    // Un ancien essai refusé ne doit pas trancher le sort du suivant.
    if (payout.clientReference !== referenceOf(record)) return;
    const status: PayoutStatus =
      payout.status === 'succeeded' ? 'PAID' : payout.status === 'failed' ? 'FAILED' : 'PROCESSING';
    await this.close(record, ['SENDING', 'PROCESSING'], {
      status,
      gatewayId: payout.id,
      fee: status === 'FAILED' ? 0 : payout.fee,
      note: payout.failure,
    }).catch((error: unknown) => {
      // Déjà soldé par le webhook ou une relecture concurrente.
      if (!(error instanceof ConflictException)) throw error;
    });
  }

  /** Change l'état et, si l'argent n'est pas parti, le rend au solde — d'un bloc. */
  private async close(
    record: PayoutRecord,
    from: PayoutStatus[],
    patch: Partial<PayoutRecord>,
  ): Promise<void> {
    const ledger = record.vendorId ? ledgerId(record.vendorId, currencyOf(record)) : null;
    await this.store.transact(ledger ? [record.id, ledger] : [record.id], (docs) => {
      const row = docs.get(record.id) as PayoutRecord | undefined;
      if (!row || !from.includes(row.status) || row.attempt !== record.attempt) {
        throw new ConflictException('Ce décaissement a déjà été traité.');
      }
      const writes = new Map<string, Record<string, unknown>>([
        [record.id, { ...patch, updatedAt: new Date() }],
      ]);
      if (ledger && (patch.status === 'FAILED' || patch.status === 'REFUSED')) {
        writes.set(ledger, { reserved: Math.max(0, reservedOf(docs.get(ledger)) - row.amount) });
      }
      return { writes, result: null };
    });
    if (patch.status !== 'PROCESSING') void this.notify({ ...record, ...patch });
  }

  /** Boutique prévenue à chaque étape, équipe prévenue d'une demande à traiter. */
  private async notify(record: PayoutRecord): Promise<void> {
    const { status, vendorId } = record;
    // Un décaissement de l'entreprise ne regarde aucune boutique.
    if (!vendorId || status === 'SENDING' || status === 'PROCESSING') return;
    const source = this.sourceOf(vendorId);
    try {
      const target =
        record.method === 'BANK'
          ? `${record.bankName ?? 'Banque'}, compte finissant par ${(record.accountNumber ?? '').slice(-4)}`
          : `${record.operator === 'AIRTEL' ? 'Airtel Money' : 'MTN MoMo'}, ${record.phone}`;
      const content = { amount: record.amount, currency: currencyOf(record), target };
      if (status === 'REQUESTED') {
        void this.mailer?.sendToTeam(
          payoutToReviewEmail({ ...content, vendorName: record.vendorName ?? 'Boutique' }),
        );
      }
      const news: PayoutNews = {
        ...content,
        status,
        reference: record.bankReference,
        note: status === 'REFUSED' || status === 'FAILED' ? record.note : null,
      };
      if (source) await source.notify(vendorId, news);
      else if (this.vendors) {
        this.vendors.sendToOwner(await this.vendors.get(vendorId), payoutVendorEmail(news), 'payout');
      }
    } catch (error) {
      this.logger.warn(`E-mail du décaissement ${record.id} : ${messageOf(error)}`);
    }
  }
}

function reservedOf(row: PayoutRecord | LedgerRecord | null | undefined): number {
  return row?.kind === 'LEDGER' ? row.reserved : 0;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
