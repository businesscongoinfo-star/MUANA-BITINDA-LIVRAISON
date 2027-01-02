import { ConflictException, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { MailerService } from '../notifications/mailer.service.js';
import { payoutVendorEmail } from '../notifications/notification-templates.js';
import type { RequestPayoutDto } from '../payments/payouts.dto.js';
import { PayoutsService } from '../payments/payouts.service.js';
import { MotoPeopleService } from './moto-people.service.js';
import { MotoSettingsService } from './moto-settings.service.js';
import { MotoStore } from './moto.store.js';
import type { Merchant, Rider, Settlement } from './moto.types.js';
import { localDay, money } from './pricing.js';

const PREFIX = 'moto-';
const accountOf = (personId: string) => `${PREFIX}${personId}`;

/**
 * Portefeuille d'un motard ou d'un e-commerçant.
 *
 * L'équipe y vire l'argent des livraisons à la clôture ; le titulaire le retire
 * seul. Le solde n'est écrit nulle part : il se recalcule des virements, moins
 * les retraits, que `PayoutsService` verrouille comme ceux des boutiques.
 */
@Injectable()
export class MotoWalletService implements OnModuleInit {
  private readonly logger = new Logger('MotoWallet');

  constructor(
    private readonly store: MotoStore,
    private readonly people: MotoPeopleService,
    private readonly settings: MotoSettingsService,
    private readonly payouts: PayoutsService,
    private readonly mailer: MailerService,
  ) {}

  onModuleInit(): void {
    this.payouts.addSource({
      prefix: PREFIX,
      earnings: (account) => this.earnings(account.slice(PREFIX.length)),
      notify: async (account, news) => {
        const person = await this.owner(account.slice(PREFIX.length));
        if (!person) return;
        const path = 'contactName' in person ? '/partenaire/portefeuille' : '/motard/portefeuille';
        void this.mailer.send({ to: person.email, ...payoutVendorEmail({ ...news, path }), category: 'payout' });
      },
    });
  }

  /** Solde, retraits et derniers virements reçus. */
  async of(personId: string) {
    const [wallet, credits, settings] = await Promise.all([
      this.payouts.wallet(accountOf(personId)),
      this.credits(personId),
      this.settings.read(),
    ]);
    return {
      configured: wallet.configured,
      minimum: wallet.minimum,
      instantLimit: settings.instantPayouts ? settings.instantLimit : 0,
      balances: wallet.balances.map(({ pending: _pending, ...balance }) => balance),
      payouts: wallet.items,
      credits: credits.slice(0, 50).map((row) => ({
        id: row.id,
        number: row.number,
        amount: row.walletCredit,
        currency: row.currency,
        rides: row.rides.length,
        label: row.adjustmentLabel,
        createdAt: row.createdAt,
      })),
    };
  }

  /**
   * Retrait. L'équipe a déjà validé cet argent en le virant : un envoi Mobile
   * Money part donc tout seul, dans la limite du jour. Au-delà, ou pour un
   * virement bancaire, la demande attend la direction.
   */
  async withdraw(person: Rider | Merchant, actor: string, dto: RequestPayoutDto) {
    const account = { id: accountOf(person.id), name: person.name, reason: `Livraisons de ${person.name}` };
    const { id } = await this.payouts.requestFor(account, actor, dto);
    const { instantPayouts, instantLimit } = await this.settings.read();
    if (dto.method !== 'BANK' && instantPayouts) {
      const today = new Date(`${localDay()}T00:00:00+01:00`);
      const sent = await this.payouts.mobileSince(account.id, today);
      if (sent + dto.amount <= instantLimit) {
        // Refus de l'opérateur ou solde insuffisant : la demande reste à traiter.
        await this.payouts.send(id, 'Retrait automatique').catch((error: unknown) => {
          this.logger.warn(`Retrait ${id} laissé à l'équipe : ${error instanceof Error ? error.message : 'erreur'}`);
        });
      }
    }
    return this.of(person.id);
  }

  /** Un virement ne s'annule que si l'argent est encore là. */
  async assertRecoverable(settlement: Settlement): Promise<void> {
    if (!settlement.walletCredit) return;
    const left = await this.left(settlement.partyId, settlement.currency);
    if (left < settlement.walletCredit) {
      throw new ConflictException('Cet argent a déjà été retiré du portefeuille : ce virement ne peut plus être annulé.');
    }
  }

  /** Supprimer une fiche ne doit pas faire disparaître l'argent de quelqu'un. */
  async assertEmpty(personId: string): Promise<void> {
    for (const currency of Object.keys(await this.earnings(personId))) {
      if ((await this.left(personId, currency)) > 0) {
        throw new ConflictException('Il reste de l’argent sur ce portefeuille. Attendez le retrait, ou bloquez l’accès.');
      }
    }
  }

  /** Argent encore sur le portefeuille, retraits en cours déduits. */
  async left(personId: string, currency: string): Promise<number> {
    const [earnings, reserved] = await Promise.all([
      this.earnings(personId),
      this.payouts.reserved(accountOf(personId), currency),
    ]);
    return (earnings[currency]?.available ?? 0) - reserved;
  }

  private async credits(personId: string): Promise<Settlement[]> {
    return (await this.store.settlements.where('walletParty', ['==', personId]))
      .filter((row) => !row.cancelledAt)
      .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
  }

  private async earnings(personId: string): Promise<Record<string, { available: number; pending: number }>> {
    const totals: Record<string, { available: number; pending: number }> = {};
    for (const row of await this.credits(personId)) {
      const before = totals[row.currency]?.available ?? 0;
      totals[row.currency] = { available: money(before + row.walletCredit, row.currency), pending: 0 };
    }
    return totals;
  }

  private async owner(personId: string): Promise<Rider | Merchant | null> {
    return (await this.store.riders.get(personId)) ?? (await this.store.merchants.get(personId));
  }
}
