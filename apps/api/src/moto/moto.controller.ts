import { BadRequestException, Body, Controller, Delete, Get, HttpCode, NotFoundException, Param, Patch, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { FeatureGate } from '../common/features.js';
import { bearerToken, FirebaseAuthGuard, ManagerGuard, StaffOnlyGuard, type AuthenticatedRequest } from '../firebase/auth.guard.js';
import { FirebaseAuthService } from '../firebase/auth.service.js';
import { FirestoreService } from '../firebase/firestore.service.js';
import { canManageStaff, SuperAdminGuard } from '../firebase/super-admin.js';
import { RequestPayoutDto } from '../payments/payouts.dto.js';
import { PushService } from '../notifications/push.service.js';
import { MapService } from './map.service.js';
import { MotoCashService } from './moto-cash.service.js';
import { MotoLiveService } from './moto-live.service.js';
import { followTag, trackingPath } from './moto-notifier.service.js';
import { MotoManagersService, type Scope } from './moto-managers.service.js';
import { MotoPeopleService } from './moto-people.service.js';
import { MotoRidesService, type Actor } from './moto-rides.service.js';
import { MotoSettingsService } from './moto-settings.service.js';
import { MotoStockService } from './moto-stock.service.js';
import { MotoWalletService } from './moto-wallet.service.js';
import {
  AssignDto, AvailableDto, CallDto, CancelDto, FollowRideDto, ManagerAreasDto, ManagerDto, MerchantDto, MerchantEditDto, MotoSettingsDto, MoveDto,
  MovementDto, OrderRideDto, PositionDto, ProductDto, QuoteDto, RideDraftDto, RideEditDto, RiderDto, RiderEditDto, SettlementDto,
  TeamRideDto, TrackDto, TransferDto, ZoneDto,
} from './moto.dto.js';
import { customerRide, fleetRider, merchantProfile, merchantRide, productView, riderProfile, riderRide, teamRide } from './moto.views.js';
import { localDay, percentFor } from './pricing.js';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Période demandée, aujourd'hui par défaut ; un an au plus. */
function period(from?: string, to?: string) {
  const end = to && DAY.test(to) ? to : localDay();
  const start = from && DAY.test(from) ? from : end;
  if (start > end) throw new BadRequestException('La date de début est après la date de fin.');
  if (Date.parse(end) - Date.parse(start) > 370 * 86_400_000) throw new BadRequestException('Choisissez une période d’un an au plus.');
  return { from: start, to: end };
}

/** Une personne sans ville n'est visible que de la direction. */
const within = (scope: Scope, person: { zoneId: string | null }) => !scope || scope.has(person.zoneId ?? '');

/** Routes ouvertes : commander et suivre une course, sans compte. */
@Controller('moto')
export class MotoPublicController {
  constructor(
    private readonly rides: MotoRidesService,
    private readonly settings: MotoSettingsService,
    private readonly map: MapService,
    private readonly people: MotoPeopleService,
    private readonly push: PushService,
    private readonly auth: FirebaseAuthService,
  ) {}

  @Get('zones')
  zones() {
    return this.settings.openZones();
  }

  /** Pays du service, avec leurs villes ouvertes et leur numéro. */
  @Get('coverage')
  coverage() {
    return this.settings.coverage();
  }

  @Get('places')
  async places(
    @Query('zone') zoneId?: string,
    @Query('q') text?: string,
    @Query('lang') locale = 'fr',
    @Query('lat') lat?: string,
    @Query('lng') lng?: string,
  ) {
    const zone = await this.settings.zone(zoneId);
    const query = text?.trim().slice(0, 120) ?? '';
    // Ville pas encore créée : on cherche autour du point que montre la carte.
    const near = zone ? { ...zone.depot, km: zone.radiusKm, country: zone.country } : lat && lng ? { lat: Number(lat), lng: Number(lng), km: 60 } : null;
    if (!near || query.length < 3 || !(Math.abs(near.lat) <= 90 && Math.abs(near.lng) <= 180)) return { places: [], available: true };
    const places = await this.map.search(query, near, near.km, locale, 'country' in near ? near.country : null);
    return { places: places ?? [], available: places !== null };
  }

  @Get('place')
  async place(@Query('lat') lat?: string, @Query('lng') lng?: string, @Query('lang') locale = 'fr') {
    const point = { lat: Number(lat), lng: Number(lng) };
    if (!lat || !lng || !Number.isFinite(point.lat) || !Number.isFinite(point.lng) || Math.abs(point.lat) > 90 || Math.abs(point.lng) > 180) {
      throw new BadRequestException('Position invalide.');
    }
    return { place: await this.map.nameOf(point, locale) };
  }

  @Post('quote')
  @HttpCode(200)
  @UseGuards(FeatureGate('moto'))
  quote(@Body() dto: QuoteDto) {
    return this.rides.quote(dto);
  }

  @Post('orders')
  @UseGuards(FeatureGate('moto'))
  async order(@Body() dto: OrderRideDto, @Req() request: AuthenticatedRequest) {
    const ride = await this.rides.order(dto, await this.caller(request));
    return { reference: ride.reference, trackingPath: trackingPath(ride), price: ride.price, currency: ride.currency };
  }

  @Post('track')
  @HttpCode(200)
  async track(@Body() dto: TrackDto) {
    const { ride, live } = await this.rides.follow(await this.rides.track(dto.reference, dto.key));
    return customerRide(ride, live, (await this.settings.read()).requireCode);
  }

  @Post('track/cancel')
  @HttpCode(200)
  async cancel(@Body() dto: CancelDto) {
    await this.rides.cancelByCustomer(dto.reference, dto.key, dto.reason);
    return this.track(dto);
  }

  /** Alertes sur ce téléphone pour une course, sans compte. */
  @Post('track/follow')
  @HttpCode(200)
  async followRide(@Body() dto: FollowRideDto) {
    const ride = await this.rides.track(dto.reference, dto.key);
    return this.push.follow(dto.subscription, dto.locale, followTag(ride.reference), {
      text: {
        fr: { title: `Course ${ride.reference}`, body: 'Ce téléphone sera prévenu à chaque étape.' },
        en: { title: `Ride ${ride.reference}`, body: 'This phone will be alerted at every step.' },
        pt: { title: `Pedido ${ride.reference}`, body: 'Este telemóvel será avisado em cada etapa.' },
      },
      url: trackingPath(ride),
      tag: `moto-${ride.reference}`,
    });
  }

  /** Espaces ouverts au compte connecté : motard, e-commerçant, ou aucun. */
  @Get('me')
  @UseGuards(FirebaseAuthGuard)
  async me(@Req() request: AuthenticatedRequest) {
    const { rider, merchant } = await this.people.spacesOf(request.user!.uid);
    return {
      rider: rider ? { name: rider.name, active: rider.active } : null,
      merchant: merchant ? { name: merchant.name, active: merchant.active } : null,
    };
  }

  @Get('mine')
  @UseGuards(FirebaseAuthGuard)
  async mine(@Req() request: AuthenticatedRequest) {
    return (await this.rides.mine(request.user!.uid)).map((ride) => ({
      reference: ride.reference,
      status: ride.status,
      to: ride.dropoff.address,
      price: ride.price,
      currency: ride.currency,
      createdAt: ride.createdAt,
      trackingPath: trackingPath(ride),
    }));
  }

  /** Client connecté : sa course rejoint son espace. Un jeton périmé n'empêche rien. */
  private async caller(request: AuthenticatedRequest): Promise<string | null> {
    const token = bearerToken(request);
    if (!token) return null;
    return this.auth.verifyIdToken(token).then((decoded) => decoded.uid ?? null, () => null);
  }
}

/**
 * Écrans de l'équipe.
 *
 * Chaque route passe par le périmètre de l'appelant : un responsable nommé à
 * Kinshasa ne lit ni ne modifie rien d'une autre ville, même en devinant une
 * adresse. Hors périmètre, une fiche est « introuvable ».
 */
@Controller('moto/team')
@UseGuards(FirebaseAuthGuard, StaffOnlyGuard, ManagerGuard('moto.manage'))
export class MotoTeamController {
  constructor(
    private readonly rides: MotoRidesService,
    private readonly settings: MotoSettingsService,
    private readonly people: MotoPeopleService,
    private readonly stock: MotoStockService,
    private readonly cash: MotoCashService,
    private readonly live: MotoLiveService,
    private readonly wallet: MotoWalletService,
    private readonly managers: MotoManagersService,
    private readonly firestore: FirestoreService,
  ) {}

  private async actor(request: AuthenticatedRequest): Promise<Actor> {
    const user = request.user!;
    const [superAdmin, scope] = await Promise.all([canManageStaff(user, this.firestore), this.managers.scope(user)]);
    return { name: user.fullName ?? user.email ?? null, superAdmin, scope };
  }

  private scope(request: AuthenticatedRequest, country?: string): Promise<Scope> {
    return this.managers.scope(request.user!, /^[A-Z]{2}$/.test(country ?? '') ? country : undefined);
  }

  private async rideOf(id: string, request: AuthenticatedRequest) {
    const [ride, scope] = await Promise.all([this.rides.get(id), this.scope(request)]);
    if (scope && !scope.has(ride.zoneId)) throw new NotFoundException('Cette course n’existe pas dans votre secteur.');
    return ride;
  }

  private async merchantIn(id: string, request: AuthenticatedRequest) {
    const [merchant, scope] = await Promise.all([this.people.merchant(id), this.scope(request)]);
    if (!within(scope, merchant)) throw new NotFoundException('Cet e-commerçant n’existe pas dans votre secteur.');
    return merchant;
  }

  private async productIn(id: string, request: AuthenticatedRequest) {
    await this.merchantIn((await this.stock.product(id)).merchantId, request);
  }

  /** Motards et e-commerçants du secteur ; `null` : tout le monde. */
  private async parties(scope: Scope): Promise<Set<string> | null> {
    if (!scope) return null;
    const [riders, merchants] = await Promise.all([this.people.riders(), this.people.merchants()]);
    return new Set([...riders, ...merchants].filter((person) => within(scope, person)).map((person) => person.id));
  }

  private async assertParty(id: string, request: AuthenticatedRequest) {
    const parties = await this.parties(await this.scope(request));
    if (parties && !parties.has(id)) throw new NotFoundException('Cette personne ne travaille pas dans votre secteur.');
  }

  @Get('overview')
  async overview(
    @Req() request: AuthenticatedRequest,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('rider') riderId?: string,
    @Query('merchant') merchantId?: string,
    @Query('country') country?: string,
  ) {
    return this.cash.overview({ ...period(from, to), riderId, merchantId, scope: await this.scope(request, country) });
  }

  // Courses
  @Get('rides')
  async list(
    @Req() request: AuthenticatedRequest,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('open') open?: string,
    @Query('rider') riderId?: string,
    @Query('merchant') merchantId?: string,
    @Query('country') country?: string,
  ) {
    const rides = await this.rides.list({ ...period(from, to), open: open === '1', riderId, merchantId, scope: await this.scope(request, country) });
    // Une liste n'a pas besoin des tracés : ils pèsent plus que tout le reste.
    return rides.map((ride) => ({ ...teamRide(ride), path: [], trail: [] }));
  }

  @Post('quote')
  @HttpCode(200)
  async quote(@Body() dto: RideDraftDto, @Req() request: AuthenticatedRequest) {
    if (dto.merchantId) await this.merchantIn(dto.merchantId, request);
    return this.rides.draft(dto, undefined, await this.scope(request));
  }

  @Post('rides')
  async add(@Body() dto: TeamRideDto, @Req() request: AuthenticatedRequest) {
    if (dto.merchantId) await this.merchantIn(dto.merchantId, request);
    return teamRide(await this.rides.add(dto, await this.actor(request)));
  }

  @Get('rides/:id')
  async one(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    const { ride, live } = await this.rides.follow(await this.rideOf(id, request));
    return teamRide(ride, live);
  }

  @Patch('rides/:id')
  async edit(@Param('id') id: string, @Body() dto: RideEditDto, @Req() request: AuthenticatedRequest) {
    await this.rideOf(id, request);
    return teamRide(await this.rides.edit(id, dto, await this.actor(request)));
  }

  @Post('rides/:id/assign')
  @HttpCode(200)
  async assign(@Param('id') id: string, @Body() dto: AssignDto, @Req() request: AuthenticatedRequest) {
    await this.rideOf(id, request);
    return teamRide(await this.rides.assign(id, dto.riderId ?? null, await this.actor(request)));
  }

  @Post('rides/:id/call')
  @HttpCode(200)
  async call(@Param('id') id: string, @Body() dto: CallDto, @Req() request: AuthenticatedRequest) {
    await this.rideOf(id, request);
    return teamRide(await this.rides.call(id, dto, await this.actor(request)));
  }

  @Post('rides/:id/status')
  @HttpCode(200)
  async move(@Param('id') id: string, @Body() dto: MoveDto, @Req() request: AuthenticatedRequest) {
    await this.rideOf(id, request);
    return teamRide(await this.rides.move(id, dto, await this.actor(request)));
  }

  // Motards
  @Get('riders')
  async riders(@Req() request: AuthenticatedRequest, @Query('country') country?: string) {
    const [settings, scope] = await Promise.all([this.settings.read(), this.scope(request, country)]);
    return (await this.people.riders()).filter((rider) => within(scope, rider)).map((rider) => ({
      ...rider,
      effectivePercent: percentFor(settings, rider),
      position: this.live.positionOf(rider),
    }));
  }

  /** Carte en direct : qui roule, qui attend, et où. */
  @Get('fleet')
  async fleet(@Req() request: AuthenticatedRequest, @Query('country') country?: string) {
    const [settings, scope, fleet] = await Promise.all([this.settings.read(), this.scope(request, country), this.live.fleet()]);
    return fleet
      .filter(({ rider }) => within(scope, rider))
      .map((row) => fleetRider(row, settings.zones.find((zone) => zone.id === row.rider.zoneId)?.name ?? null));
  }

  @Post('riders')
  @UseGuards(SuperAdminGuard)
  addRider(@Body() dto: RiderDto) {
    return this.people.addRider(dto);
  }

  @Patch('riders/:id')
  @UseGuards(SuperAdminGuard)
  editRider(@Param('id') id: string, @Body() dto: RiderEditDto) {
    return this.people.editRider(id, dto);
  }

  @Post('riders/:id/access')
  @HttpCode(200)
  @UseGuards(SuperAdminGuard)
  renewRider(@Param('id') id: string) {
    return this.people.renew('rider', id);
  }

  @Delete('riders/:id')
  @UseGuards(SuperAdminGuard)
  async removeRider(@Param('id') id: string) {
    await this.wallet.assertEmpty(id);
    return this.people.remove('rider', id);
  }

  // E-commerçants et stock
  @Get('merchants')
  async merchants(@Req() request: AuthenticatedRequest, @Query('country') country?: string) {
    const scope = await this.scope(request, country);
    return (await this.people.merchants()).filter((merchant) => within(scope, merchant));
  }

  @Post('merchants')
  @UseGuards(SuperAdminGuard)
  addMerchant(@Body() dto: MerchantDto) {
    return this.people.addMerchant(dto);
  }

  @Get('merchants/:id')
  merchant(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.merchantIn(id, request);
  }

  @Patch('merchants/:id')
  @UseGuards(SuperAdminGuard)
  editMerchant(@Param('id') id: string, @Body() dto: MerchantEditDto) {
    return this.people.editMerchant(id, dto);
  }

  @Post('merchants/:id/access')
  @HttpCode(200)
  @UseGuards(SuperAdminGuard)
  renewMerchant(@Param('id') id: string) {
    return this.people.renew('merchant', id);
  }

  @Delete('merchants/:id')
  @UseGuards(SuperAdminGuard)
  async removeMerchant(@Param('id') id: string) {
    await this.wallet.assertEmpty(id);
    return this.people.remove('merchant', id);
  }

  @Get('merchants/:id/products')
  async products(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    await this.merchantIn(id, request);
    return this.stock.products(id);
  }

  @Post('merchants/:id/products')
  async addProduct(@Param('id') id: string, @Body() dto: ProductDto, @Req() request: AuthenticatedRequest) {
    await this.merchantIn(id, request);
    return this.stock.addProduct(id, dto, (await this.actor(request)).name);
  }

  @Get('merchants/:id/movements')
  async movements(@Param('id') id: string, @Req() request: AuthenticatedRequest, @Query('from') from?: string, @Query('to') to?: string) {
    await this.merchantIn(id, request);
    const range = period(from, to);
    return this.stock.movements(id, range.from, range.to);
  }

  @Patch('products/:id')
  async editProduct(@Param('id') id: string, @Body() dto: ProductDto, @Req() request: AuthenticatedRequest) {
    await this.productIn(id, request);
    return this.stock.editProduct(id, dto);
  }

  @Post('products/:id/movements')
  async moveStock(@Param('id') id: string, @Body() dto: MovementDto, @Req() request: AuthenticatedRequest) {
    await this.productIn(id, request);
    return this.stock.move(id, dto, (await this.actor(request)).name);
  }

  // Caisse
  @Get('due')
  async due(@Req() request: AuthenticatedRequest, @Query('country') country?: string) {
    const parties = await this.parties(await this.scope(request, country));
    const [riders, merchants] = await Promise.all([this.cash.due('RIDER', undefined, parties), this.cash.due('MERCHANT', undefined, parties)]);
    return { riders, merchants };
  }

  @Get('settlements')
  async settlements(
    @Req() request: AuthenticatedRequest,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('party') partyId?: string,
    @Query('country') country?: string,
  ) {
    const parties = await this.parties(await this.scope(request, country));
    return (await this.cash.settlements({ ...period(from, to), partyId })).filter((row) => !parties || parties.has(row.partyId));
  }

  @Get('settlements/:id')
  async settlement(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    const settlement = await this.cash.settlement(id);
    await this.assertParty(settlement.partyId, request);
    return settlement;
  }

  @Post('settlements')
  async settle(@Body() dto: SettlementDto, @Req() request: AuthenticatedRequest) {
    await this.assertParty(dto.partyId, request);
    return this.cash.settle(dto, await this.actor(request));
  }

  @Post('settlements/:id/cancel')
  @HttpCode(200)
  @UseGuards(SuperAdminGuard)
  async cancelSettlement(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.cash.cancel(id, await this.actor(request));
  }

  /** Prime, avance ou correction : créée de rien, elle revient à la direction. */
  @Post('transfers')
  @UseGuards(SuperAdminGuard)
  async transfer(@Body() dto: TransferDto, @Req() request: AuthenticatedRequest) {
    return this.cash.transfer(dto, await this.actor(request));
  }

  @Get('wallets/:id')
  async walletOf(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    await this.assertParty(id, request);
    return this.wallet.of(id);
  }

  // Réglages
  @Get('settings')
  async readSettings(@Req() request: AuthenticatedRequest) {
    const [settings, scope] = await Promise.all([this.settings.read(), this.scope(request)]);
    return scope ? { ...settings, notifyEmails: [], notifyPhones: [], zones: settings.zones.filter((zone) => scope.has(zone.id)) } : settings;
  }

  // Pays et responsables
  @Get('network')
  async network(@Req() request: AuthenticatedRequest) {
    return this.managers.network(await this.scope(request));
  }

  @Get('managers/candidates')
  @UseGuards(SuperAdminGuard)
  candidates() {
    return this.managers.candidates();
  }

  @Post('managers')
  @UseGuards(SuperAdminGuard)
  appoint(@Body() dto: ManagerDto) {
    return this.managers.appoint(dto);
  }

  @Patch('managers/:id')
  @UseGuards(SuperAdminGuard)
  changeManager(@Param('id') id: string, @Body() dto: ManagerAreasDto) {
    return this.managers.change(id, dto);
  }

  @Post('managers/:id/access')
  @HttpCode(200)
  @UseGuards(SuperAdminGuard)
  renewManager(@Param('id') id: string) {
    return this.managers.renew(id);
  }

  @Delete('managers/:id')
  @UseGuards(SuperAdminGuard)
  withdrawManager(@Param('id') id: string) {
    return this.managers.withdraw(id);
  }

  @Patch('settings')
  @UseGuards(SuperAdminGuard)
  updateSettings(@Body() dto: MotoSettingsDto) {
    return this.settings.update(dto);
  }

  @Post('zones')
  @UseGuards(SuperAdminGuard)
  addZone(@Body() dto: ZoneDto) {
    return this.settings.saveZone(null, dto);
  }

  @Put('zones/:id')
  @UseGuards(SuperAdminGuard)
  saveZone(@Param('id') id: string, @Body() dto: ZoneDto) {
    return this.settings.saveZone(id, dto);
  }

  @Delete('zones/:id')
  @UseGuards(SuperAdminGuard)
  removeZone(@Param('id') id: string) {
    return this.settings.removeZone(id);
  }
}

/** Espace du motard : ses courses, et elles seules. */
@Controller('moto/rider')
@UseGuards(FirebaseAuthGuard)
export class MotoRiderController {
  constructor(
    private readonly people: MotoPeopleService,
    private readonly rides: MotoRidesService,
    private readonly cash: MotoCashService,
    private readonly live: MotoLiveService,
    private readonly settings: MotoSettingsService,
    private readonly wallet: MotoWalletService,
  ) {}

  private rider(request: AuthenticatedRequest) {
    return this.people.riderOf(request.user!.uid);
  }

  @Get()
  async home(@Req() request: AuthenticatedRequest) {
    const rider = await this.rider(request);
    const settings = await this.settings.read();
    const today = localDay();
    const [inHand, rides, due] = await Promise.all([
      this.rides.inHandOf(rider.id),
      this.rides.list({ from: today, to: today, riderId: rider.id }),
      this.cash.due('RIDER', rider.id),
    ]);
    return {
      rider: riderProfile(rider, percentFor(settings, rider)),
      requireCode: settings.requireCode,
      inHand: inHand.map(riderRide),
      done: rides.filter((ride) => !ride.open).map(riderRide),
      due: due.map(({ rides: lines, ...group }) => ({ ...group, count: lines.length })),
    };
  }

  @Get('rides')
  async history(@Req() request: AuthenticatedRequest, @Query('from') from?: string, @Query('to') to?: string) {
    const rider = await this.rider(request);
    return (await this.rides.list({ ...period(from, to), riderId: rider.id })).map((ride) => ({ ...riderRide(ride), path: [] }));
  }

  @Get('settlements')
  async settlements(@Req() request: AuthenticatedRequest, @Query('from') from?: string, @Query('to') to?: string) {
    const rider = await this.rider(request);
    return (await this.cash.settlements({ ...period(from, to), partyId: rider.id })).filter((row) => !row.cancelledAt);
  }

  @Get('rides/:id')
  async one(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    const rider = await this.rider(request);
    const ride = await this.rides.ownedBy(id, 'riderId', rider.id);
    return { ...riderRide(ride), requireCode: (await this.settings.read()).requireCode };
  }

  @Post('rides/:id/status')
  @HttpCode(200)
  async move(@Param('id') id: string, @Body() dto: MoveDto, @Req() request: AuthenticatedRequest) {
    const rider = await this.rider(request);
    // Un motard avance ou rend sa course ; annuler ou rouvrir revient à l'équipe.
    if (dto.status === 'CANCELLED' || dto.status === 'REOPENED') {
      throw new BadRequestException('Appelez le service pour annuler cette course.');
    }
    return riderRide(await this.rides.move(id, dto, { name: rider.name, rider }));
  }

  @Get('wallet')
  async myWallet(@Req() request: AuthenticatedRequest) {
    return this.wallet.of((await this.rider(request)).id);
  }

  @Post('wallet/payouts')
  @HttpCode(200)
  async withdraw(@Body() dto: RequestPayoutDto, @Req() request: AuthenticatedRequest) {
    const { user } = request;
    return this.wallet.withdraw(await this.rider(request), user!.email ?? user!.uid, dto);
  }

  @Post('position')
  @HttpCode(200)
  async position(@Body() dto: PositionDto, @Req() request: AuthenticatedRequest) {
    await this.live.report(await this.rider(request), { lat: dto.lat, lng: dto.lng });
    return { ok: true };
  }

  @Post('available')
  @HttpCode(200)
  async available(@Body() dto: AvailableDto, @Req() request: AuthenticatedRequest) {
    const rider = await this.rider(request);
    await this.people.setAvailable(rider.id, dto.available);
    this.live.changed(rider.id);
    return { available: dto.available };
  }
}

/** Espace de l'e-commerçant : son stock, ses livraisons, ses recettes. */
@Controller('moto/merchant')
@UseGuards(FirebaseAuthGuard)
export class MotoMerchantController {
  constructor(
    private readonly people: MotoPeopleService,
    private readonly rides: MotoRidesService,
    private readonly stock: MotoStockService,
    private readonly cash: MotoCashService,
    private readonly live: MotoLiveService,
    private readonly wallet: MotoWalletService,
  ) {}

  private merchant(request: AuthenticatedRequest) {
    return this.people.merchantOf(request.user!.uid);
  }

  @Get()
  async home(@Req() request: AuthenticatedRequest, @Query('from') from?: string, @Query('to') to?: string) {
    const merchant = await this.merchant(request);
    const range = period(from, to);
    const [rides, products, due, overview] = await Promise.all([
      this.rides.list({ ...range, merchantId: merchant.id, open: true }),
      this.stock.products(merchant.id),
      this.cash.due('MERCHANT', merchant.id),
      this.cash.overview({ ...range, merchantId: merchant.id }),
    ]);
    return {
      merchant: merchantProfile(merchant),
      counts: {
        toConfirm: rides.filter((ride) => ride.status === 'TO_CONFIRM').length,
        waiting: rides.filter((ride) => ['NEW', 'ACCEPTED', 'ASSIGNED'].includes(ride.status)).length,
        pickedUp: rides.filter((ride) => ride.status === 'PICKED_UP').length,
        delivered: overview.counts.delivered,
        failed: overview.counts.failed,
        cancelled: overview.counts.cancelled,
      },
      days: overview.days,
      money: overview.money.map(({ currency, goods }) => ({ currency, goods })),
      due: due.map(({ rides: lines, earnings: _earnings, cash: _cash, ...group }) => ({ ...group, count: lines.length })),
      open: rides.filter((ride) => ride.open).map((ride) => ({ ...merchantRide(ride), path: [] })),
      products: products.map(productView),
    };
  }

  /** Motards qui portent ses colis, et seulement pour ses colis. */
  @Get('fleet')
  async fleet(@Req() request: AuthenticatedRequest) {
    const merchant = await this.merchant(request);
    return (await this.live.fleet())
      .map((row) => ({ ...row, inHand: row.inHand.filter((ride) => ride.merchantId === merchant.id) }))
      .filter((row) => row.inHand.length > 0)
      .map((row) => fleetRider(row, null));
  }

  @Get('rides')
  async list(@Req() request: AuthenticatedRequest, @Query('from') from?: string, @Query('to') to?: string, @Query('open') open?: string) {
    const merchant = await this.merchant(request);
    const rides = await this.rides.list({ ...period(from, to), merchantId: merchant.id, open: open === '1' });
    return rides.map((ride) => ({ ...merchantRide(ride), path: [] }));
  }

  /** Prix et part de l'e-commerçant, pendant qu'il remplit sa demande. */
  @Post('quote')
  @HttpCode(200)
  async quote(@Body() dto: RideDraftDto, @Req() request: AuthenticatedRequest) {
    return this.rides.draft({ ...dto, manualKm: null }, await this.merchant(request));
  }

  /** L'e-commerçant dépose une commande à livrer ; l'équipe la traite. */
  @Post('rides')
  async add(@Body() dto: TeamRideDto, @Req() request: AuthenticatedRequest) {
    const merchant = await this.merchant(request);
    const { price: _price, manualKm: _km, merchantId: _id, ...order } = dto;
    return merchantRide(await this.rides.add(order, { name: merchant.name }, merchant));
  }

  @Get('products')
  async products(@Req() request: AuthenticatedRequest) {
    return (await this.stock.products((await this.merchant(request)).id)).map(productView);
  }

  @Get('movements')
  async movements(@Req() request: AuthenticatedRequest, @Query('from') from?: string, @Query('to') to?: string) {
    const merchant = await this.merchant(request);
    const range = period(from, to);
    return (await this.stock.movements(merchant.id, range.from, range.to)).map(({ by: _by, ...movement }) => movement);
  }

  @Get('settlements')
  async settlements(@Req() request: AuthenticatedRequest, @Query('from') from?: string, @Query('to') to?: string) {
    const merchant = await this.merchant(request);
    const rows = await this.cash.settlements({ ...period(from, to), partyId: merchant.id });
    return rows
      .filter((row) => !row.cancelledAt)
      .map(({ cash: _cash, earnings: _earnings, rides, by: _by, ...row }) => ({
        ...row,
        rides: rides.map(({ cash: _c, earning: _e, ...line }) => line),
      }));
  }

  @Get('wallet')
  async myWallet(@Req() request: AuthenticatedRequest) {
    return this.wallet.of((await this.merchant(request)).id);
  }

  @Post('wallet/payouts')
  @HttpCode(200)
  async withdraw(@Body() dto: RequestPayoutDto, @Req() request: AuthenticatedRequest) {
    const { user } = request;
    return this.wallet.withdraw(await this.merchant(request), user!.email ?? user!.uid, dto);
  }
}
