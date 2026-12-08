import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  FirebaseAuthGuard,
  ManagerGuard,
  type AuthenticatedRequest,
} from '../firebase/auth.guard.js';
import { TransitService } from './transit.service.js';
import { ShipmentsService, type ShipmentActor } from './shipments.service.js';
import {
  AttachShipmentsDto,
  ConfirmPickupDto,
  CreateContainerDto,
  CreateIncidentDto,
  ListIncidentsQueryDto,
  MarkDepartedDto,
  MarkInboxReadDto,
  OfficeBoardQueryDto,
  ReceiveShipmentDto,
  TransferShipmentDto,
  UpdateContainerDto,
  UpdateIncidentDto,
} from './interoffice.dto.js';

/** L'acteur vient du jeton vérifié, jamais d'un paramètre de requête. */
const actorOf = (request: AuthenticatedRequest): ShipmentActor => {
  const user = request.user;
  return {
    role: user?.role ?? null,
    memberId: user?.memberId ?? null,
    agencyId: user?.agencyId ?? null,
    countries: user?.countries ?? [],
    adminCountry: user?.adminCountry ?? null,
    fullName: user?.fullName ?? user?.name ?? null,
  };
};

/**
 * Module inter-bureaux : transmission, réception, transferts, incidents et
 * conteneurs.
 *
 * Toutes les routes exigent une session. Les décisions de périmètre restent
 * dans le service : le contrôleur ne fait que transmettre l'identité vérifiée.
 */
@Controller()
export class TransitController {
  constructor(
    private readonly transit: TransitService,
    private readonly shipments: ShipmentsService,
  ) {}

  // --- Tableau de bord d'un bureau -----------------------------------------

  /** Les 9 rubriques du bureau, avec compteurs et filtres. */
  @Get('offices/board')
  @UseGuards(FirebaseAuthGuard)
  board(@Query() query: OfficeBoardQueryDto, @Req() request: AuthenticatedRequest) {
    return this.transit.officeBoard(query, actorOf(request));
  }

  /** Messages internes du bureau + compteur de nouveautés. */
  @Get('offices/inbox')
  @UseGuards(FirebaseAuthGuard)
  inbox(@Req() request: AuthenticatedRequest) {
    return this.transit.inbox(actorOf(request));
  }

  @Post('offices/inbox/read')
  @UseGuards(FirebaseAuthGuard)
  markRead(@Body() dto: MarkInboxReadDto, @Req() request: AuthenticatedRequest) {
    return this.transit.markInboxRead(dto, actorOf(request));
  }

  // --- Réception physique ---------------------------------------------------

  /**
   * Réception physique d'un colis (scan du QR / du numéro de suivi).
   *
   * Distincte de la transmission informatique : sans cet appel, le colis reste
   * « annoncé » dans le bureau, jamais « reçu ».
   */
  @Post('shipments/:id/receive')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('shipments.status'))
  receive(
    @Param('id') id: string,
    @Body() dto: ReceiveShipmentDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.transit.receive(id, dto, actorOf(request));
  }

  /** Départ physique du colis du bureau courant. */
  @Post('shipments/:id/depart')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('shipments.status'))
  depart(
    @Param('id') id: string,
    @Body() dto: MarkDepartedDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.transit.depart(id, dto, actorOf(request));
  }

  /** Transfert vers le bureau suivant (l'arrivée reste à confirmer). */
  @Post('shipments/:id/transfer')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('shipments.status'))
  transfer(
    @Param('id') id: string,
    @Body() dto: TransferShipmentDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.transit.transfer(id, dto, actorOf(request));
  }

  /** Colis disponible au retrait au guichet. */
  @Post('shipments/:id/available')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('shipments.status'))
  available(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.transit.markAvailable(id, actorOf(request));
  }

  /** Retrait effectif du colis (clôture du dossier). */
  @Post('shipments/:id/pickup')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('shipments.status'))
  pickup(
    @Param('id') id: string,
    @Body() dto: ConfirmPickupDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.transit.confirmPickup(id, dto, actorOf(request));
  }

  /** Chronologie unique (événements + étapes), en lecture seule. */
  @Get('shipments/:id/timeline')
  @UseGuards(FirebaseAuthGuard)
  async timeline(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    // Le périmètre est vérifié par le service d'expédition (même règle 404).
    await this.shipments.findOne(id, actorOf(request));
    return this.transit.timeline(id, actorOf(request));
  }

  // --- Incidents ------------------------------------------------------------

  @Post('incidents')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('shipments.status'))
  createIncident(
    @Body() dto: CreateIncidentDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.transit.createIncident(dto, actorOf(request));
  }

  @Get('incidents')
  @UseGuards(FirebaseAuthGuard)
  incidents(
    @Query() query: ListIncidentsQueryDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.transit.incidents(query, actorOf(request));
  }

  @Patch('incidents/:id')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('support.manage'))
  updateIncident(
    @Param('id') id: string,
    @Body() dto: UpdateIncidentDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.transit.updateIncident(id, dto, actorOf(request));
  }

  // --- Conteneurs -----------------------------------------------------------

  @Get('containers')
  @UseGuards(FirebaseAuthGuard)
  containers(@Req() request: AuthenticatedRequest) {
    return this.transit.containers(actorOf(request));
  }

  @Post('containers')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('containers.manage'))
  createContainer(
    @Body() dto: CreateContainerDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.transit.createContainer(dto, actorOf(request));
  }

  @Patch('containers/:id')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('containers.manage'))
  updateContainer(@Param('id') id: string, @Body() dto: UpdateContainerDto) {
    return this.transit.updateContainer(id, dto);
  }

  @Post('containers/:id/shipments')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('containers.manage'))
  attach(
    @Param('id') id: string,
    @Body() dto: AttachShipmentsDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.transit.attachShipments(id, dto, actorOf(request));
  }

  /** Manifeste du groupage (le client ne voit que ses colis). */
  @Get('containers/:id/manifest')
  @UseGuards(FirebaseAuthGuard)
  manifest(@Param('id') id: string) {
    return this.transit.containerManifest(id);
  }
}
