import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomInt, timingSafeEqual } from 'node:crypto';
import { newId } from '../firebase/firestore.utils.js';
import { MapService, straightKm, type Route } from './map.service.js';
import { MotoLiveService } from './moto-live.service.js';
import { MotoNotifier } from './moto-notifier.service.js';
import { MotoPeopleService } from './moto-people.service.js';
import { MotoSettingsService } from './moto-settings.service.js';
import { MotoStockService } from './moto-stock.service.js';
import type { CallDto, MoveDto, OrderRideDto, QuoteDto, RideDraftDto, RideEditDto, StopDto, TeamRideDto } from './moto.dto.js';
import { MotoStore } from './moto.store.js';
import { CLOSED_STATUSES, type Merchant, type Point, type Ride, type Rider, type RideStatus, type Stop, type Zone } from './moto.types.js';
import { hasRates, localDay, percentFor, priceRide, splitRide } from './pricing.js';

/** Qui agit : un nom pour l'historique, et ce qu'il a le droit de faire. */
export type Actor = {
  name: string | null;
  superAdmin?: boolean;
  rider?: Rider;
  /** Villes confiées à ce membre ; absent ou `null` : toutes. */
  scope?: Set<string> | null;
};

/** Sans 0/O ni 1/I : la référence se dicte au téléphone. */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const random = (length: number) => Array.from({ length }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
const digits = (value: string) => value.replace(/\D/g, '');

/** D'où l'on peut passer à quoi. */
const MOVES: Record<MoveDto['status'], RideStatus[]> = {
  ACCEPTED: ['NEW', 'ASSIGNED'],
  PICKED_UP: ['ASSIGNED'],
  DELIVERED: ['PICKED_UP'],
  FAILED: ['PICKED_UP'],
  CANCELLED: ['TO_CONFIRM', 'NEW', 'ACCEPTED', 'ASSIGNED'],
  REOPENED: ['FAILED', 'CANCELLED'],
};

const stopOf = (dto: StopDto): Stop => ({
  address: dto.address.trim(),
  details: dto.details?.trim() || null,
  lat: dto.lat ?? null,
  lng: dto.lng ?? null,
  contactName: dto.contactName.trim(),
  contactPhone: dto.contactPhone.trim(),
});
const pointOf = (stop: Stop): Point | null =>
  stop.lat === null || stop.lng === null ? null : { lat: stop.lat, lng: stop.lng };

@Injectable()
export class MotoRidesService {
  constructor(
    private readonly store: MotoStore,
    private readonly settings: MotoSettingsService,
    private readonly map: MapService,
    private readonly people: MotoPeopleService,
    private readonly stock: MotoStockService,
    private readonly live: MotoLiveService,
    private readonly notifier: MotoNotifier,
  ) {}

  // --- Prix -----------------------------------------------------------------

  async quote(dto: QuoteDto) {
    const { zone, route } = await this.measure(dto.pickup, dto.dropoff, dto.zoneId);
    const { price, breakdown } = priceRide(zone, { km: route.km, size: dto.size, express: dto.express });
    return {
      zoneId: zone.id,
      zoneName: zone.name,
      currency: zone.currency,
      distanceKm: route.km,
      durationMin: route.minutes,
      distanceSource: route.source,
      path: route.path,
      price,
      breakdown,
    };
  }

  /**
   * Prix pendant la saisie, avec les mêmes règles qu'à l'enregistrement : prix
   * fixe de l'e-commerçant, sinon grille. `price` est nul sans destination.
   */
  async draft(dto: RideDraftDto, from?: Merchant, scope?: Actor['scope']) {
    const merchant = from ?? (dto.merchantId ? await this.people.merchant(dto.merchantId) : null);
    const zone = await this.zoneFor(dto.zoneId, merchant, dto.pickup ?? null, scope);
    if (from) inReach(zone, dto.pickup ?? null, dto.dropoff ?? null);
    const { route, price, breakdown } = await this.pricing({
      zone,
      merchant,
      pickup: dto.pickup ?? (merchant ? zone.depot : null),
      dropoff: dto.dropoff ?? null,
      size: dto.size,
      express: dto.express,
      manualKm: dto.manualKm ?? null,
    });
    return {
      zoneId: zone.id,
      zoneName: zone.name,
      currency: zone.currency,
      distanceKm: route?.km ?? null,
      durationMin: route?.minutes ?? null,
      distanceSource: route?.source ?? null,
      path: route?.path ?? [],
      price,
      breakdown,
      closingFee: merchant?.closing ? merchant.closingFee : 0,
    };
  }

  /** Ville choisie, sinon celle de l'e-commerçant, du départ, ou la seule ouverte. */
  private async zoneFor(zoneId: string | null | undefined, merchant: Merchant | null, point: Point | null, scope?: Actor['scope']): Promise<Zone> {
    const { zones } = await this.settings.read();
    const zone =
      zones.find((item) => item.id === (zoneId ?? merchant?.zoneId)) ??
      (point ? await this.settings.zoneAt(point) : null) ??
      (zones.filter(hasRates).length === 1 ? zones.find(hasRates) : null);
    if (!zone) throw new BadRequestException('Choisissez la ville de livraison.');
    if (scope && !scope.has(zone.id)) throw new ForbiddenException(`La livraison à ${zone.name} est confiée à un autre responsable.`);
    return zone;
  }

  private async measure(pickup: Point, dropoff: Point, zoneId?: string | null): Promise<{ zone: Zone; route: Route }> {
    const open = (await this.settings.read()).zones.filter(hasRates);
    const zone = zoneId ? open.find((item) => item.id === zoneId) : await this.settings.zoneAt(pickup);
    if (!zone || straightKm(zone.depot, pickup) > zone.radiusKm) {
      throw new BadRequestException('Cette adresse de récupération est hors de nos zones de livraison.');
    }
    if (straightKm(zone.depot, dropoff) > zone.radiusKm) {
      throw new BadRequestException(`L’adresse de livraison est trop loin : nous livrons dans un rayon de ${zone.radiusKm} km à ${zone.name}.`);
    }
    // Brazzaville et Kinshasa se font face : le rayon de l'une couvre l'autre, pas ses motards.
    const abroad = open.filter((item) => item.country && zone.country && item.country !== zone.country);
    for (const point of [pickup, dropoff]) {
      const other = abroad.find((item) => straightKm(item.depot, point) < straightKm(zone.depot, point) / 2);
      if (other) throw new BadRequestException(`Une des adresses est à ${other.name} : nos motards de ${zone.name} ne passent pas la frontière.`);
    }
    if (straightKm(pickup, dropoff) < 0.03) {
      throw new BadRequestException('Les deux adresses sont au même endroit.');
    }
    return { zone, route: await this.map.route(pickup, dropoff) };
  }

  // --- Création -------------------------------------------------------------

  /** Commande d'un visiteur : le prix est recalculé, jamais repris de l'écran. */
  async order(dto: OrderRideDto, uid: string | null): Promise<Ride> {
    const pickup = stopOf(dto.pickup);
    const dropoff = stopOf(dto.dropoff);
    const from = pointOf(pickup);
    const to = pointOf(dropoff);
    if (!from || !to) throw new BadRequestException('Placez les deux adresses sur la carte pour calculer le prix.');
    const { zone, route } = await this.measure(from, to, dto.zoneId);
    const { price, breakdown } = priceRide(zone, { km: route.km, size: dto.size, express: dto.express });
    if (price > dto.expectedPrice) {
      throw new ConflictException('Le prix vient de changer. Vérifiez-le puis commandez à nouveau.');
    }
    const ride = await this.create({
      source: 'PUBLIC',
      status: 'NEW',
      locale: dto.locale ?? 'fr',
      zone,
      customer: { name: dto.name.trim(), phone: dto.phone.trim(), email: dto.email?.trim().toLowerCase() || null },
      uid,
      pickup,
      dropoff,
      dto,
      route,
      price,
      breakdown,
      payer: dto.payer,
      by: null,
    });
    this.notifier.newRide(ride);
    this.notifier.step(ride, 'NEW');
    return ride;
  }

  /** Course saisie par l'équipe, ou demandée depuis l'espace d'un e-commerçant. */
  async add(dto: TeamRideDto, actor: Actor, from?: Merchant): Promise<Ride> {
    const merchant = from ?? (dto.merchantId ? await this.people.merchant(dto.merchantId) : null);
    const zone = await this.zoneFor(dto.zoneId, merchant, dto.pickup ? pointOf(stopOf(dto.pickup)) : null, actor.scope);
    if (!dto.pickup && !merchant) throw new BadRequestException('Indiquez l’adresse de récupération.');

    const pickup = dto.pickup
      ? stopOf(dto.pickup)
      : { ...zone.depot, details: null, contactName: merchant!.name, contactPhone: merchant!.phone };
    const addressMissing = Boolean(merchant && dto.addressMissing);
    const dropoff = addressMissing
      ? { ...stopOf(dto.dropoff), address: ADDRESS_MISSING, lat: null, lng: null }
      : stopOf(dto.dropoff);
    if (from) inReach(zone, pointOf(pickup), pointOf(dropoff));
    if (dto.pickup && dto.items?.length) {
      throw new BadRequestException('Les articles en stock partent de notre dépôt. Choisissez le départ du dépôt, ou retirez-les.');
    }
    const items = merchant ? await this.itemsOf(merchant, dto) : [];
    const pricing = await this.pricing({ zone, merchant, pickup: pointOf(pickup), dropoff: pointOf(dropoff), size: dto.size, express: dto.express, manualKm: dto.manualKm ?? null });
    const imposed = !from && typeof dto.price === 'number';
    if (imposed && !actor.superAdmin) {
      throw new ForbiddenException('Seul un super administrateur peut imposer un prix.');
    }

    const ride = await this.create({
      source: from ? 'MERCHANT' : 'TEAM',
      status: merchant?.closing ? 'TO_CONFIRM' : from ? 'NEW' : 'ACCEPTED',
      locale: 'fr',
      zone,
      customer: merchant
        ? { name: dropoff.contactName, phone: dropoff.contactPhone, email: dto.email?.trim().toLowerCase() || null }
        : {
            name: dto.name?.trim() || pickup.contactName,
            phone: dto.phone?.trim() || pickup.contactPhone,
            email: dto.email?.trim().toLowerCase() || null,
          },
      uid: null,
      pickup,
      dropoff,
      addressMissing,
      dto,
      route: pricing.route,
      price: imposed ? dto.price! : pricing.price,
      breakdown: imposed ? [{ kind: 'FLAT', amount: dto.price! }] : pricing.breakdown,
      payer: merchant ? (dto.payer === 'RECIPIENT' || dto.payer === 'MERCHANT' ? dto.payer : merchant.feePayer) : dto.payer === 'RECIPIENT' ? 'RECIPIENT' : 'SENDER',
      by: actor.name,
      merchant,
      items,
      goodsAmount: merchant ? (dto.goodsAmount ?? 0) : 0,
    });
    if (from) this.notifier.newRide(ride);
    return ride;
  }

  private async itemsOf(merchant: Merchant, dto: TeamRideDto): Promise<Ride['items']> {
    const wanted = dto.items ?? [];
    if (wanted.length === 0) return [];
    const products = new Map((await this.stock.products(merchant.id)).map((product) => [product.id, product]));
    return wanted.map(({ productId, quantity }) => {
      const product = products.get(productId);
      if (!product) throw new BadRequestException('Un article ne fait pas partie du stock de cet e-commerçant.');
      return { productId, name: product.name, quantity };
    });
  }

  /** Prix fixe de l'e-commerçant, sinon grille ; `null` si la distance manque. */
  private async pricing(input: {
    zone: Zone;
    merchant: Merchant | null;
    pickup: Point | null;
    dropoff: Point | null;
    size: Ride['size'];
    express: boolean;
    manualKm: number | null;
  }): Promise<Pick<Ride, 'price' | 'breakdown'> & { route: (Omit<Route, 'source'> & { source: Ride['distanceSource'] }) | null }> {
    const { pickup, dropoff } = input;
    const measured = pickup && dropoff ? await this.map.route(pickup, dropoff) : null;
    const route =
      input.manualKm !== null
        ? { km: input.manualKm, minutes: Math.max(1, Math.round(input.manualKm * 2.5)), path: measured?.path ?? [], source: 'MANUAL' as const }
        : measured;
    const flat = input.merchant?.flatFee;
    if (typeof flat === 'number') return { route, price: flat, breakdown: [{ kind: 'FLAT', amount: flat }] };
    if (!route || input.zone.tiers.length === 0) return { route, price: null, breakdown: [] };
    return { route, ...priceRide(input.zone, { km: route.km, size: input.size, express: input.express }) };
  }

  private async create(input: {
    source: Ride['source'];
    status: RideStatus;
    locale: string;
    zone: Zone;
    customer: Ride['customer'];
    uid: string | null;
    pickup: Stop;
    dropoff: Stop;
    addressMissing?: boolean;
    dto: Pick<TeamRideDto, 'description' | 'size' | 'express' | 'note' | 'wantedAt'>;
    route: (Omit<Route, 'source'> & { source: Ride['distanceSource'] }) | null;
    price: number | null;
    breakdown: Ride['breakdown'];
    payer: Ride['payer'];
    by: string | null;
    merchant?: Merchant | null;
    items?: Ride['items'];
    goodsAmount?: number;
  }): Promise<Ride> {
    const now = new Date();
    const { riderPercent } = await this.settings.read();
    const day = localDay(now);
    const merchant = input.merchant ?? null;
    const ride: Ride = {
      id: newId(),
      reference: `MT-${random(6)}`,
      key: random(24),
      code: String(randomInt(1000, 10_000)),
      source: input.source,
      status: input.status,
      locale: input.locale,
      zoneId: input.zone.id,
      zoneName: input.zone.name,
      currency: input.zone.currency,
      customer: input.customer,
      uid: input.uid,
      pickup: input.pickup,
      dropoff: input.dropoff,
      addressMissing: Boolean(input.addressMissing),
      description: input.dto.description.trim(),
      size: input.dto.size,
      express: input.dto.express,
      note: input.dto.note?.trim() || null,
      wantedAt: input.dto.wantedAt ? new Date(input.dto.wantedAt) : null,
      distanceKm: input.route?.km ?? null,
      durationMin: input.route?.minutes ?? null,
      distanceSource: input.route?.source ?? null,
      path: input.route?.path ?? [],
      price: input.price,
      breakdown: input.breakdown,
      payer: input.payer,
      goodsAmount: input.goodsAmount ?? 0,
      closingFee: merchant?.closing ? merchant.closingFee : 0,
      merchantId: merchant?.id ?? null,
      merchantName: merchant?.name ?? null,
      items: input.items ?? [],
      stockOut: false,
      riderId: null,
      riderName: null,
      riderPhone: null,
      riderPercent,
      riderEarning: 0,
      serviceEarning: 0,
      cashCollected: 0,
      goodsCollected: 0,
      receivedBy: null,
      reason: null,
      trail: [],
      calls: [],
      timeline: [{ status: input.status, at: now, by: input.by }],
      createdAt: now,
      updatedAt: now,
      closedAt: null,
      day,
      open: true,
      riderDay: null,
      merchantDay: merchant ? `${merchant.id}_${day}` : null,
      riderOpen: null,
      riderDue: null,
      merchantDue: null,
      riderSettlementId: null,
      merchantSettlementId: null,
    };
    await this.store.rides.put(ride.id, pack(ride));
    return ride;
  }

  // --- Lecture --------------------------------------------------------------

  async get(id: string): Promise<Ride> {
    const ride = await this.store.rides.get(id);
    if (!ride) throw new NotFoundException('Cette course n’existe plus.');
    return unpack(ride);
  }

  /** Courses d'une période, plus celles encore ouvertes si on les demande. */
  async list(filter: { from: string; to: string; open?: boolean; riderId?: string; merchantId?: string; scope?: Actor['scope'] }): Promise<Ride[]> {
    const { between, rides } = this.store;
    const period = filter.riderId
      ? rides.where('riderDay', ...between(`${filter.riderId}_${filter.from}`, `${filter.riderId}_${filter.to}`))
      : filter.merchantId
        ? rides.where('merchantDay', ...between(`${filter.merchantId}_${filter.from}`, `${filter.merchantId}_${filter.to}`))
        : rides.where('day', ...between(filter.from, filter.to));
    const open = filter.open ? rides.where('open', ['==', true]) : Promise.resolve([]);
    const found = new Map<string, Ride>();
    for (const ride of (await Promise.all([period, open])).flat()) {
      if (filter.scope && !filter.scope.has(ride.zoneId)) continue;
      if (filter.riderId && ride.riderId !== filter.riderId) continue;
      if (filter.merchantId && ride.merchantId !== filter.merchantId) continue;
      found.set(ride.id, unpack(ride));
    }
    return [...found.values()].sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
  }

  /** Courses entre les mains d'un motard, la plus ancienne d'abord. */
  async inHandOf(riderId: string): Promise<Ride[]> {
    return (await this.store.rides.where('riderOpen', ['==', riderId]))
      .map(unpack)
      .sort((a, b) => +new Date(a.createdAt) - +new Date(b.createdAt));
  }

  /** Course de ce motard ou de cet e-commerçant ; introuvable sinon. */
  async ownedBy(id: string, field: 'riderId' | 'merchantId', owner: string): Promise<Ride> {
    const ride = await this.get(id);
    if (ride[field] !== owner) throw new NotFoundException('Cette course n’est pas la vôtre.');
    return ride;
  }

  async mine(uid: string): Promise<Ride[]> {
    return (await this.store.rides.where('uid', ['==', uid]))
      .map(unpack)
      .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))
      .slice(0, 50);
  }

  /** Suivi public : la clé du lien, ou les 4 derniers chiffres du téléphone. */
  async track(reference: string, key: string): Promise<Ride> {
    const wanted = reference.trim().toUpperCase();
    const ride = (await this.store.rides.where('reference', ['==', wanted]))[0];
    const given = key.trim();
    const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
    const opens =
      ride &&
      (same(given, ride.key) ||
        (/^\d{4}$/.test(given) &&
          [ride.customer.phone, ride.dropoff.contactPhone].some((phone) => digits(phone).slice(-4) === given)));
    if (!opens) throw new NotFoundException('Aucune course ne correspond. Vérifiez la référence et les 4 derniers chiffres du téléphone.');
    return unpack(ride);
  }

  // --- Vie de la course -----------------------------------------------------

  /** Appel de confirmation au client final. */
  async call(id: string, dto: CallDto, actor: Actor): Promise<Ride> {
    const now = new Date();
    const ride = await this.change(id, (found) => {
      if (found.status !== 'TO_CONFIRM') throw new ConflictException('Cette commande n’attend plus de confirmation.');
      const calls = [...found.calls, { at: now, by: actor.name ?? '', outcome: dto.outcome, note: dto.note?.trim() || null }];
      if (dto.outcome === 'CONFIRMED') return { calls, ...enter(found, 'ACCEPTED', actor, now) };
      if (dto.outcome === 'REFUSED') {
        return { calls, reason: dto.note?.trim() || null, ...enter(found, 'CANCELLED', actor, now) };
      }
      return { calls };
    });
    return ride;
  }

  /** Confie la course à un motard, ou la lui retire (`null`). */
  async assign(id: string, riderId: string | null, actor: Actor): Promise<Ride> {
    if (!riderId) return this.move(id, { status: 'ACCEPTED' }, actor);
    const [rider, settings] = await Promise.all([this.people.rider(riderId), this.settings.read()]);
    if (actor.scope && !actor.scope.has(rider.zoneId ?? '')) throw new ForbiddenException('Ce motard travaille dans une autre ville.');
    if (!rider.active) throw new BadRequestException('Ce motard est bloqué : débloquez-le ou choisissez-en un autre.');
    const now = new Date();
    let previous: string | null = null;
    let first = false;
    const ride = await this.change(id, (found) => {
      if (!['NEW', 'ACCEPTED', 'ASSIGNED', 'PICKED_UP'].includes(found.status)) {
        throw new ConflictException('Cette course ne peut pas être confiée maintenant.');
      }
      if (found.addressMissing) throw new BadRequestException('Mettez d’abord la destination : le motard ne saurait pas où livrer.');
      if (found.price === null) throw new BadRequestException('Fixez d’abord la distance ou le prix de la course.');
      previous = found.riderId;
      first = found.status === 'NEW';
      return {
        riderId: rider.id,
        riderName: rider.name,
        riderPhone: rider.phone,
        riderPercent: percentFor(settings, rider),
        // Un relais en chemin : le colis change de mains, pas d'étape.
        ...(found.status === 'PICKED_UP' ? {} : enter(found, 'ASSIGNED', actor, now)),
        riderOpen: rider.id,
        riderDay: `${rider.id}_${found.day}`,
      };
    });
    this.live.changed(previous);
    this.live.changed(rider.id);
    if (first) this.notifier.step(ride, 'ACCEPTED');
    if (previous !== rider.id) this.notifier.assigned(ride, rider);
    return ride;
  }

  async move(id: string, dto: MoveDto, actor: Actor): Promise<Ride> {
    const now = new Date();
    const before = await this.get(id);
    if (actor.rider && before.riderId !== actor.rider.id) throw new NotFoundException('Cette course n’est plus la vôtre.');
    const settings = await this.settings.read();
    if (dto.status === 'PICKED_UP' && !before.stockOut) await this.stock.assertAvailable(before);
    if (dto.status === 'DELIVERED' && actor.rider && settings.requireCode && dto.code?.trim() !== before.code) {
      throw new BadRequestException('Ce code n’est pas celui du client. Demandez-le-lui à nouveau.');
    }
    if ((dto.status === 'FAILED' || (dto.status === 'CANCELLED' && !before.reason)) && !dto.reason?.trim()) {
      throw new BadRequestException('Indiquez la raison.');
    }
    const trail = CLOSED_STATUSES.includes(dto.status as RideStatus) ? this.live.finish(id) : null;

    let stock: 'DELIVERY' | 'RETURN' | null = null;
    const ride = await this.change(id, (found) => {
      if (!MOVES[dto.status].includes(found.status)) {
        throw new ConflictException('Cette course a déjà changé d’étape. Rechargez la page.');
      }
      if (actor.rider && found.riderId !== actor.rider.id) throw new ConflictException('Cette course n’est plus la vôtre.');
      if (dto.status === 'REOPENED') {
        return { reason: null, closedAt: null, ...drop, ...enter(found, 'ACCEPTED', actor, now) };
      }
      const next = enter(found, dto.status, actor, now);
      const reason = dto.reason?.trim() || null;
      switch (dto.status) {
        case 'ACCEPTED':
          return { ...next, ...drop };
        case 'PICKED_UP':
          stock = found.items.length > 0 && !found.stockOut ? 'DELIVERY' : null;
          return { ...next, ...(stock ? { stockOut: true } : {}) };
        case 'DELIVERED': {
          const split = splitRide(found, dto.goodsCollected ?? found.goodsAmount);
          return {
            ...next,
            ...split,
            receivedBy: dto.receivedBy?.trim() || found.dropoff.contactName,
            reason,
            trail: trail!.trail,
            riderOpen: null,
            riderDue: found.riderId,
            merchantDue: found.merchantId,
          };
        }
        default:
          stock = found.stockOut ? 'RETURN' : null;
          return { ...next, reason, trail: trail!.trail, riderOpen: null, ...(stock ? { stockOut: false } : {}) };
      }
    });

    this.live.changed(ride.riderId ?? before.riderId);
    if (stock) await this.stock.forRide(ride, stock, actor.name);
    if (dto.status === 'ACCEPTED' ? before.status === 'NEW' : dto.status !== 'REOPENED') {
      this.notifier.step(ride, dto.status as 'ACCEPTED' | 'PICKED_UP' | 'DELIVERED' | 'FAILED' | 'CANCELLED');
    }
    if (ride.merchantId && (ride.status === 'DELIVERED' || ride.status === 'FAILED')) {
      const merchant = await this.store.merchants.get(ride.merchantId);
      if (merchant) this.notifier.merchantResult(ride, merchant);
    }
    return ride;
  }

  /** Annulation par le client, tant qu'aucun motard n'est en chemin. */
  async cancelByCustomer(reference: string, key: string, reason?: string): Promise<Ride> {
    const ride = await this.track(reference, key);
    if (ride.merchantId || !['NEW', 'ACCEPTED'].includes(ride.status)) {
      throw new ConflictException('La course est déjà confiée à un motard : appelez-nous pour l’annuler.');
    }
    return this.move(ride.id, { status: 'CANCELLED', reason: reason?.trim() || 'Annulée par le client' }, { name: ride.customer.name });
  }

  /** Corrections de l'équipe ; prix et commission réservés au super administrateur. */
  async edit(id: string, dto: RideEditDto, actor: Actor): Promise<Ride> {
    const before = await this.get(id);
    if (before.riderSettlementId || before.merchantSettlementId) {
      throw new ConflictException('Cette course est déjà réglée : annulez d’abord la clôture qui la contient.');
    }
    if ((dto.price !== undefined || dto.riderPercent !== undefined) && !actor.superAdmin) {
      throw new ForbiddenException('Seul un super administrateur peut changer le prix ou la commission.');
    }
    const pickup = dto.pickup ? stopOf(dto.pickup) : before.pickup;
    const dropoff = dto.dropoff ? stopOf(dto.dropoff) : before.dropoff;
    const moved = [pickup, dropoff].some((stop, index) => {
      const old = index === 0 ? before.pickup : before.dropoff;
      return stop.lat !== old.lat || stop.lng !== old.lng;
    });
    let measured: Partial<Ride> = {};
    if (moved || dto.manualKm !== undefined) {
      const zone = await this.settings.zone(before.zoneId);
      if (!zone) throw new BadRequestException('La ville de cette course n’existe plus dans les réglages.');
      const pricing = await this.pricing({
        zone,
        merchant: before.merchantId ? await this.store.merchants.get(before.merchantId) : null,
        pickup: pointOf(pickup),
        dropoff: pointOf(dropoff),
        size: before.size,
        express: before.express,
        manualKm: dto.manualKm ?? null,
      });
      measured = {
        distanceKm: pricing.route?.km ?? null,
        durationMin: pricing.route?.minutes ?? null,
        distanceSource: pricing.route?.source ?? null,
        path: pricing.route?.path ?? [],
        price: pricing.price,
        breakdown: pricing.breakdown,
      };
    }
    const ride = await this.change(id, (found) => {
      const next = {
        ...measured,
        pickup,
        dropoff,
        ...(dto.dropoff ? { addressMissing: false } : {}),
        ...(dto.note !== undefined ? { note: dto.note?.trim() || null } : {}),
        ...(dto.goodsAmount !== undefined ? { goodsAmount: dto.goodsAmount } : {}),
        ...(dto.payer ? { payer: dto.payer } : {}),
        ...(dto.price !== undefined ? { price: dto.price, breakdown: [{ kind: 'FLAT' as const, amount: dto.price }] } : {}),
        ...(dto.riderPercent !== undefined ? { riderPercent: dto.riderPercent } : {}),
      };
      // Livrée mais pas encore réglée : les parts suivent la correction.
      return found.status === 'DELIVERED'
        ? { ...next, ...splitRide({ ...found, ...next }, dto.goodsAmount ?? found.goodsCollected) }
        : next;
    });
    // Sa demande attendait une destination : il apprend le prix et sa part.
    if (ride.merchantId && before.price === null && ride.price !== null && ride.open) {
      const merchant = await this.store.merchants.get(ride.merchantId);
      if (merchant) this.notifier.merchantPriced(ride, merchant);
    }
    return ride;
  }

  async follow(ride: Ride) {
    return { ride, live: await this.live.of(ride) };
  }

  private async change(id: string, apply: (ride: Ride) => Partial<Ride>): Promise<Ride> {
    return this.store.rides.transact([id], (docs) => {
      const found = docs.get(id);
      if (!found) throw new NotFoundException('Cette course n’existe plus.');
      const ride = unpack(found);
      const patch = { ...apply(ride), updatedAt: new Date() };
      const next = { ...ride, ...patch };
      return { writes: new Map([[id, pack(patch)]]), result: next };
    });
  }
}

/** Écrit à la place d'une destination que l'équipe doit encore demander. */
const ADDRESS_MISSING = 'Destination à demander au client';

/** Un e-commerçant saisit seul : on lui dit tout de suite ce qu'on ne dessert pas. */
function inReach(zone: Zone, pickup: Point | null, dropoff: Point | null): void {
  for (const [point, label] of [[pickup, 'de récupération'], [dropoff, 'de livraison']] as const) {
    if (point && straightKm(zone.depot, point) > zone.radiusKm) {
      throw new BadRequestException(`L’adresse ${label} est trop loin : nous livrons dans un rayon de ${zone.radiusKm} km à ${zone.name}.`);
    }
  }
}

const drop = { riderId: null, riderName: null, riderPhone: null, riderOpen: null, riderDay: null };

/** Entrée dans une étape : historique, et jour de clôture pour les rapports. */
function enter(ride: Ride, status: RideStatus, actor: Actor, at: Date): Partial<Ride> {
  const closed = CLOSED_STATUSES.includes(status);
  const day = closed ? localDay(at) : ride.day;
  return {
    status,
    timeline: [...ride.timeline, { status, at, by: actor.name }],
    open: !closed,
    closedAt: closed ? at : null,
    day,
    merchantDay: ride.merchantId ? `${ride.merchantId}_${day}` : null,
    ...(ride.riderId ? { riderDay: `${ride.riderId}_${day}` } : {}),
  };
}

/** Firestore refuse un tableau de tableaux : un trajet s'y écrit à plat. */
function pack(ride: Partial<Ride>): Record<string, unknown> {
  const flat = { ...ride } as Record<string, unknown>;
  for (const key of ['path', 'trail'] as const) if (ride[key]) flat[key] = ride[key].flat();
  return flat;
}
function unpack(ride: Ride): Ride {
  const pairs = (value: unknown): Ride['path'] => {
    const list = (Array.isArray(value) ? value : []) as (number | [number, number])[];
    if (Array.isArray(list[0])) return list as Ride['path'];
    return Array.from({ length: Math.floor(list.length / 2) }, (_, index) => [list[index * 2] as number, list[index * 2 + 1] as number]);
  };
  return { ...ride, path: pairs(ride.path), trail: pairs(ride.trail) };
}
