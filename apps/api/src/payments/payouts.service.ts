import { createHash } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { documentStore } from '../common/document-store.js';
import { COLLECTIONS } from '../firebase/firestore.helpers.js';
import { newId } from '../firebase/firestore.utils.js';
import { FirestoreService } from '../firebase/firestore.service.js';
import { ShopService } from '../shop/shop.service.js';
import type { VendorRecord } from '../shop/shop-vendor.service.js';
import {
  MonerailsService,
  type MobileOperator,
  type PayoutOutcome,
} from './monerails.service.js';
import { MIN_PAYOUT, type CreatePayoutDto, type RequestPayoutDto } from './payouts.dto.js';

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
  phone: string;
  operator: MobileOperator;
  operatorCode: string | null;
  /** Francs CFA entiers, reçus en totalité par le bénéficiaire. */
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

/** Total réservé ou versé par boutique : le verrou qui empêche un double retrait. */
type LedgerRecord = { id: string; kind: 'LEDGER'; reserved: number };

const ledgerId = (vendorId: string) => `ledger-${vendorId}`;
const referenceOf = (record: PayoutRecord) => `payout-${record.id}-${record.attempt}`;
const isOpen = (record: PayoutRecord) =>
  record.status === 'SENDING' || record.status === 'PROCESSING';

@Injectable()
export class PayoutsService {
  private readonly logger = new Logger('Payouts');
  private readonly checks = new Map<string, number>();

  constructor(
    private readonly firestore: FirestoreService,
    private readonly monerails: MonerailsService,
    private readonly shop: ShopService,
  ) {}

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
    const { available, pending } = await this.shop.vendorEarnings(vendorId);
    const sum = (statuses: PayoutStatus[]) =>
      items
        .filter((row) => statuses.includes(row.status))
        .reduce((total, row) => total + row.amount, 0);
    const inProgress = sum(['REQUESTED', 'SENDING', 'PROCESSING']);
    const paid = sum(['PAID']);
    return {
      configured: this.monerails.configured,
      minimum: MIN_PAYOUT,
      available: Math.max(0, available - inProgress - paid),
      pending,
      inProgress,
      paid,
      // Le vendeur ne voit ni les frais de l'entreprise, ni qui a traité.
      items: items.slice(0, 50).map((row) => ({
        id: row.id,
        amount: row.amount,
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
    return this.create(dto, {
      vendorId: vendor.id,
      vendorName: vendor.name,
      reason: `Ventes de ${vendor.name}`,
      actor,
    });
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
    if (!this.monerails.configured) {
      throw new BadRequestException('Les retraits Mobile Money ne sont pas encore activés.');
    }
    const phone = this.monerails.congoPhone(dto.phone);
    if (!phone) {
      throw new BadRequestException(
        'Numéro Mobile Money incomplet : indiquez un numéro du Congo, par exemple 06 123 45 67.',
      );
    }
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
    const earned = vendorId ? (await this.shop.vendorEarnings(vendorId)).available : 0;
    await this.store.transact(vendorId ? [id, ledgerId(vendorId)] : [id], (docs) => {
      const writes = new Map<string, Record<string, unknown>>();
      if (docs.has(id)) return { writes, result: null };
      if (vendorId) {
        const reserved = reservedOf(docs.get(ledgerId(vendorId)));
        if (reserved + dto.amount > earned) {
          throw new BadRequestException('Ce montant dépasse votre solde disponible.');
        }
        writes.set(ledgerId(vendorId), { kind: 'LEDGER', reserved: reserved + dto.amount });
      }
      writes.set(id, record);
      return { writes, result: null };
    });
    return { id };
  }

  /**
   * Remet le décaissement à MonéRails.
   *
   * Le passage à `SENDING` est exclusif : deux clics, ou deux responsables, ne
   * produisent qu'un envoi.
   */
  async send(id: string, actor: string): Promise<PayoutRecord> {
    const current = await this.get(id);
    if (!this.monerails.configured) {
      throw new BadRequestException('Aucune clé MonéRails configurée sur le serveur.');
    }
    if (current.vendorId) {
      // Une commande a pu être annulée depuis la demande.
      const { available } = await this.shop.vendorEarnings(current.vendorId);
      const ledger = await this.store.get(ledgerId(current.vendorId));
      if (reservedOf(ledger) > available) {
        throw new ConflictException(
          'Le solde de cette boutique ne couvre plus ses retraits : une commande a été annulée. Refusez cette demande.',
        );
      }
    }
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
        detail: `${record.amount} XAF, ${record.phone}`,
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
    const ledger = record.vendorId ? ledgerId(record.vendorId) : null;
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
  }
}

function reservedOf(row: PayoutRecord | LedgerRecord | null | undefined): number {
  return row?.kind === 'LEDGER' ? row.reserved : 0;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
