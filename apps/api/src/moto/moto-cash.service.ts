import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { newId } from '../firebase/firestore.utils.js';
import { MotoLiveService } from './moto-live.service.js';
import { MotoNotifier } from './moto-notifier.service.js';
import { MotoPeopleService } from './moto-people.service.js';
import { MotoRidesService, type Actor } from './moto-rides.service.js';
import type { SettlementDto, TransferDto } from './moto.dto.js';
import { MotoWalletService } from './moto-wallet.service.js';
import { MotoStore } from './moto.store.js';
import type { Ride, Settlement } from './moto.types.js';
import { localDay, money } from './pricing.js';

type Kind = Settlement['kind'];
const sum = <T>(rows: T[], of: (row: T) => number) => rows.reduce((total, row) => total + of(row), 0);

/** Ce que pèse un lot de courses livrées, pour un motard ou un e-commerçant. */
export function totalsOf(kind: Kind, rides: Ride[], currency: string) {
  const cash = money(sum(rides, (ride) => ride.cashCollected), currency);
  const goods = money(sum(rides, (ride) => ride.goodsCollected), currency);
  const earnings = money(sum(rides, (ride) => ride.riderEarning), currency);
  // L'e-commerçant ne doit la course que s'il a choisi de la payer.
  const fees = money(sum(rides, (ride) => (ride.payer === 'MERCHANT' ? (ride.price ?? 0) : 0)), currency);
  const closingFees = money(sum(rides, (ride) => ride.closingFee), currency);
  return {
    cash,
    goods,
    earnings,
    fees,
    closingFees,
    /** Le motard garde sa commission ; l'e-commerçant reçoit sa marchandise moins nos frais. */
    expected: kind === 'RIDER' ? money(cash - earnings, currency) : money(goods - fees - closingFees, currency),
  };
}

/**
 * Clôtures de caisse.
 *
 * Une livraison terminée reste « due » des deux côtés : le motard doit remettre
 * l'argent qu'il a encaissé, et nous devons sa recette à l'e-commerçant. Une
 * clôture solde exactement les courses que l'équipe avait sous les yeux.
 */
@Injectable()
export class MotoCashService {
  constructor(
    private readonly store: MotoStore,
    private readonly people: MotoPeopleService,
    private readonly rides: MotoRidesService,
    private readonly live: MotoLiveService,
    private readonly notifier: MotoNotifier,
    private readonly wallet: MotoWalletService,
  ) {}

  /** Tout ce qui attend une clôture, par personne et par devise. */
  async due(kind: Kind, partyId?: string, parties?: Set<string> | null) {
    const field = kind === 'RIDER' ? 'riderDue' : 'merchantDue';
    const open = await this.store.rides.where(field, partyId ? ['==', partyId] : ['>', '']);
    const groups = new Map<string, Ride[]>();
    for (const ride of open) {
      if (parties && !parties.has(ride[field]!)) continue;
      const key = `${ride[field]}|${ride.currency}`;
      groups.set(key, [...(groups.get(key) ?? []), ride]);
    }
    return [...groups]
      .map(([key, rides]) => {
        const [id, currency] = key.split('|');
        const ordered = rides.sort((a, b) => a.day.localeCompare(b.day));
        return {
          kind,
          partyId: id,
          partyName: (kind === 'RIDER' ? ordered[0].riderName : ordered[0].merchantName) ?? '',
          currency,
          since: ordered[0].day,
          ...totalsOf(kind, ordered, currency),
          rides: ordered.map(lineOf),
        };
      })
      .sort((a, b) => b.expected - a.expected);
  }

  async settle(dto: SettlementDto, actor: Actor): Promise<Settlement> {
    const isRider = dto.kind === 'RIDER';
    const person = isRider ? await this.people.rider(dto.partyId) : await this.people.merchant(dto.partyId);
    const field = isRider ? 'riderDue' : 'merchantDue';
    const mark = isRider ? 'riderSettlementId' : 'merchantSettlementId';
    const id = newId();
    const now = new Date();
    const day = localDay(now);
    const adjustment = money(dto.adjustment ?? 0, dto.currency);
    // Le portefeuille se retire aussitôt : un agent n'y vire que le fruit des livraisons.
    if (dto.toWallet && adjustment > 0 && !actor.superAdmin) {
      throw new ForbiddenException('Seul un super administrateur peut ajouter un montant à un virement.');
    }

    // Courses à la charge de l'e-commerçant : ses frais peuvent se prendre sur ce qu'il a déjà.
    const saved = dto.toWallet && !isRider ? await this.wallet.left(dto.partyId, dto.currency) : 0;

    const rides = await this.store.rides.transact(dto.rideIds, (docs) => {
      const found = [...docs.values()];
      if (found.length !== new Set(dto.rideIds).size || found.some((ride) => ride[field] !== dto.partyId || ride.currency !== dto.currency)) {
        throw new ConflictException('Une de ces livraisons vient d’être réglée ou corrigée. Rechargez la page.');
      }
      const sums = totalsOf(dto.kind, found, dto.currency);
      // Vérifié avant d'écrire : un refus ne doit laisser aucune livraison marquée réglée.
      const credit = (isRider ? sums.earnings : sums.expected) + adjustment;
      if (dto.toWallet && credit < 0) {
        if (credit + saved < 0) {
          throw new BadRequestException('Cette personne doit de l’argent au service, et son portefeuille ne suffit pas : réglez sans passer par son portefeuille.');
        }
        if (adjustment < 0 && !actor.superAdmin) {
          throw new ForbiddenException('Seul un super administrateur peut ajouter une retenue sur un portefeuille.');
        }
      }
      return {
        writes: new Map(found.map((ride) => [ride.id, { [field]: null, [mark]: id, updatedAt: now }])),
        result: found,
      };
    });

    const totals = totalsOf(dto.kind, rides, dto.currency);
    /*
     * Vers le portefeuille, le motard remet tout ce qu'il a encaissé et sa
     * commission lui est virée ; l'e-commerçant reçoit exactement son dû.
     */
    const walletCredit = !dto.toWallet ? 0 : isRider ? money(totals.earnings + adjustment, dto.currency) : money(totals.expected + adjustment, dto.currency);
    const expected = dto.toWallet ? (isRider ? totals.cash : walletCredit) : money(totals.expected + adjustment, dto.currency);
    const paid = dto.toWallet && !isRider ? walletCredit : money(dto.paid, dto.currency);
    const settlement: Settlement = {
      id,
      number: `${isRider ? 'CM' : 'VE'}-${day.replaceAll('-', '')}-${id.slice(0, 4).toUpperCase()}`,
      kind: dto.kind,
      partyId: dto.partyId,
      partyName: person.name,
      currency: dto.currency,
      rides: rides.map(lineOf),
      ...totals,
      adjustment,
      adjustmentLabel: dto.adjustmentLabel?.trim() || null,
      expected,
      paid,
      gap: money(paid - expected, dto.currency),
      method: dto.toWallet ? 'WALLET' : dto.method?.trim() || null,
      reference: dto.reference?.trim() || null,
      note: dto.note?.trim() || null,
      by: actor.name,
      day,
      partyDay: `${dto.partyId}_${day}`,
      walletCredit,
      walletParty: dto.toWallet ? dto.partyId : null,
      cancelledAt: null,
      cancelledBy: null,
      createdAt: now,
    };
    await this.store.settlements.put(id, settlement);
    if (dto.toWallet) this.notifier.credited(settlement, person);
    else if ('contactName' in person) this.notifier.paid(settlement, person);
    return settlement;
  }

  /** Virement sans livraison : une clôture vide, pour qu'il figure au même journal. */
  async transfer(dto: TransferDto, actor: Actor): Promise<Settlement> {
    const person = dto.kind === 'RIDER' ? await this.people.rider(dto.partyId) : await this.people.merchant(dto.partyId);
    const id = newId();
    const now = new Date();
    const day = localDay(now);
    const amount = money(dto.amount, dto.currency);
    const settlement: Settlement = {
      id,
      number: `VP-${day.replaceAll('-', '')}-${id.slice(0, 4).toUpperCase()}`,
      kind: dto.kind,
      partyId: dto.partyId,
      partyName: person.name,
      currency: dto.currency,
      rides: [],
      cash: 0,
      goods: 0,
      earnings: 0,
      fees: 0,
      closingFees: 0,
      adjustment: amount,
      adjustmentLabel: dto.label.trim(),
      expected: amount,
      paid: amount,
      gap: 0,
      method: 'WALLET',
      reference: null,
      note: null,
      by: actor.name,
      day,
      partyDay: `${dto.partyId}_${day}`,
      walletCredit: amount,
      walletParty: dto.partyId,
      cancelledAt: null,
      cancelledBy: null,
      createdAt: now,
    };
    await this.store.settlements.put(id, settlement);
    this.notifier.credited(settlement, person);
    return settlement;
  }

  /** Erreur de saisie : les courses redeviennent à régler, la trace reste. */
  async cancel(id: string, actor: Actor): Promise<Settlement> {
    const settlement = await this.settlement(id);
    if (settlement.cancelledAt) throw new BadRequestException('Cette clôture est déjà annulée.');
    await this.wallet.assertRecoverable(settlement);
    const isRider = settlement.kind === 'RIDER';
    const now = new Date();
    await this.store.settlements.put(id, { cancelledAt: now, cancelledBy: actor.name });
    if (settlement.rides.length === 0) return this.settlement(id);
    await this.store.rides.transact(settlement.rides.map((ride) => ride.id), (docs) => ({
      writes: new Map(
        [...docs.keys()].map((rideId) => [
          rideId,
          isRider
            ? { riderDue: settlement.partyId, riderSettlementId: null }
            : { merchantDue: settlement.partyId, merchantSettlementId: null },
        ]),
      ),
      result: null,
    }));
    return this.settlement(id);
  }

  async settlement(id: string): Promise<Settlement> {
    const found = await this.store.settlements.get(id);
    if (!found) throw new NotFoundException('Cette clôture n’existe pas.');
    return found;
  }

  async settlements(filter: { from: string; to: string; partyId?: string }): Promise<Settlement[]> {
    const { between, settlements } = this.store;
    const rows = filter.partyId
      ? await settlements.where('partyDay', ...between(`${filter.partyId}_${filter.from}`, `${filter.partyId}_${filter.to}`))
      : await settlements.where('day', ...between(filter.from, filter.to));
    return rows.sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
  }

  /** Synthèse d'une période : tableau de bord et rapports. */
  async overview(filter: { from: string; to: string; riderId?: string; merchantId?: string; scope?: Actor['scope'] }) {
    const everyone = !filter.riderId && !filter.merchantId;
    const [rides, riders] = await Promise.all([
      this.rides.list({ ...filter, open: everyone }),
      everyone ? this.people.riders() : Promise.resolve([]),
    ]);
    const inPeriod = rides.filter((ride) => ride.day >= filter.from && ride.day <= filter.to);
    const delivered = inPeriod.filter((ride) => ride.status === 'DELIVERED');
    const count = (status: Ride['status']) => rides.filter((ride) => ride.status === status).length;
    const ended = (status: Ride['status']) => inPeriod.filter((ride) => ride.status === status).length;

    return {
      from: filter.from,
      to: filter.to,
      counts: {
        total: inPeriod.length,
        toConfirm: count('TO_CONFIRM'),
        new: count('NEW'),
        accepted: count('ACCEPTED'),
        assigned: count('ASSIGNED'),
        pickedUp: count('PICKED_UP'),
        delivered: delivered.length,
        failed: ended('FAILED'),
        cancelled: ended('CANCELLED'),
      },
      distanceKm: Math.round(sum(delivered, (ride) => ride.distanceKm ?? 0) * 10) / 10,
      money: [...new Set(delivered.map((ride) => ride.currency))].map((currency) => {
        const rows = delivered.filter((ride) => ride.currency === currency);
        return {
          currency,
          fees: money(sum(rows, (ride) => ride.price ?? 0), currency),
          riders: money(sum(rows, (ride) => ride.riderEarning), currency),
          service: money(sum(rows, (ride) => ride.serviceEarning), currency),
          goods: money(sum(rows, (ride) => ride.goodsCollected), currency),
          cash: money(sum(rows, (ride) => ride.cashCollected), currency),
          closing: money(sum(rows, (ride) => ride.closingFee), currency),
        };
      }),
      days: daysBetween(filter.from, filter.to).map((date) => ({
        date,
        // Courses entrées dans la journée, quelle que soit leur issue.
        created: inPeriod.filter((ride) => localDay(new Date(ride.createdAt)) === date).length,
        delivered: delivered.filter((ride) => ride.day === date).length,
      })),
      riders: rank(delivered, (ride) => ride.riderId, (ride) => ride.riderName, (rows, currency) => ({
        earned: money(sum(rows, (ride) => ride.riderEarning), currency),
      })),
      merchants: rank(delivered, (ride) => ride.merchantId, (ride) => ride.merchantName, (rows, currency) => ({
        earned: money(sum(rows, (ride) => ride.goodsCollected), currency),
      })),
      fleet: riders
        .filter((rider) => rider.active && (!filter.scope || filter.scope.has(rider.zoneId ?? '')))
        .map((rider) => ({
          id: rider.id,
          name: rider.name,
          phone: rider.phone,
          available: rider.available,
          position: this.live.positionOf(rider),
          inHand: rides.filter((ride) => ride.riderOpen === rider.id).length,
        })),
    };
  }
}

const lineOf = (ride: Ride): Settlement['rides'][number] => ({
  id: ride.id,
  reference: ride.reference,
  day: ride.day,
  price: ride.price ?? 0,
  cash: ride.cashCollected,
  goods: ride.goodsCollected,
  earning: ride.riderEarning,
  closingFee: ride.closingFee,
  payer: ride.payer,
});

/** Classement par personne et par devise : deux devises ne s'additionnent pas. */
function rank(
  rides: Ride[],
  idOf: (ride: Ride) => string | null,
  nameOf: (ride: Ride) => string | null,
  extra: (rows: Ride[], currency: string) => { earned: number },
) {
  const groups = new Map<string, Ride[]>();
  for (const ride of rides) {
    const id = idOf(ride);
    if (id) groups.set(`${id}|${ride.currency}`, [...(groups.get(`${id}|${ride.currency}`) ?? []), ride]);
  }
  return [...groups]
    .map(([key, rows]) => {
      const [id, currency] = key.split('|');
      return { id, name: nameOf(rows[0]) ?? '', currency, delivered: rows.length, ...extra(rows, currency) };
    })
    .sort((a, b) => b.delivered - a.delivered)
    .slice(0, 10);
}

/** Tous les jours d'une période, 92 au plus. */
function daysBetween(from: string, to: string): string[] {
  const days: string[] = [];
  const cursor = new Date(`${from}T12:00:00Z`);
  while (days.length < 92) {
    const day = cursor.toISOString().slice(0, 10);
    if (day > to) break;
    days.push(day);
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return days;
}
