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
import { withoutPhoneEndings } from './public-tracking.js';
import { ShipmentsService } from './shipments.service.js';
import {
  CreateShipmentDto,
  ListShipmentsQueryDto,
  UpdateShipmentDto,
  UpdateShipmentStatusDto,
} from './shipment.dto.js';
import { FirebaseAuthGuard, ManagerGuard, StaffOnlyGuard, type AuthenticatedRequest } from '../firebase/auth.guard.js';
import { shipmentActorOf as actorOf } from './actor.js';

@Controller('shipments')
export class ShipmentsController {
  constructor(private readonly shipments: ShipmentsService) {}

  /** Créer une expédition — gestion. */
  @Post()
  @UseGuards(FirebaseAuthGuard, ManagerGuard('shipments.create'))
  create(
    @Body() dto: CreateShipmentDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.shipments.create(dto, actorOf(request));
  }

  /** Liste des expéditions — session requise. */
  @Get()
  @UseGuards(FirebaseAuthGuard, StaffOnlyGuard)
  findAll(
    @Query() query: ListShipmentsQueryDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.shipments.findAll(query, actorOf(request));
  }

  /** Indicateurs du tableau de bord — session requise. */
  @Get('stats')
  @UseGuards(FirebaseAuthGuard, StaffOnlyGuard)
  stats(@Req() request: AuthenticatedRequest) {
    return this.shipments.stats(actorOf(request));
  }

  /**
   * Synthèse financière (journalier, mensuel, par agence, historique) —
   * réservée à `finance.manage`.
   *
   * Déclarée avant `GET :id` : Nest résout les routes dans l'ordre, sinon
   * « finance » serait lu comme un identifiant de colis.
   */
  @Get('finance')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('finance.manage'))
  finance(
    @Query() query: { from?: string; to?: string; agencyId?: string; currency?: string },
    @Req() request: AuthenticatedRequest,
  ) {
    return this.shipments.finance(query, actorOf(request));
  }

  /** Livreurs disponibles dans le service de l'appelant — session requise. */
  @Get('couriers')
  @UseGuards(FirebaseAuthGuard, StaffOnlyGuard)
  couriers(@Req() request: AuthenticatedRequest) {
    return this.shipments.couriers(actorOf(request));
  }

  /** Colis scanné par le personnel : fiche courte et étapes possibles. */
  @Get('scan/:trackingNumber')
  @UseGuards(FirebaseAuthGuard, StaffOnlyGuard)
  scan(
    @Param('trackingNumber') trackingNumber: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.shipments.scan(trackingNumber, actorOf(request));
  }

  /** Suivi public par numéro de suivi — volontairement ouvert. */
  @Get('track/:trackingNumber')
  async track(@Param('trackingNumber') trackingNumber: string) {
    return withoutPhoneEndings(await this.shipments.track(trackingNumber));
  }

  @Get(':id')
  @UseGuards(FirebaseAuthGuard, StaffOnlyGuard)
  findOne(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.shipments.findOne(id, actorOf(request));
  }

  @Patch(':id')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('shipments.update'))
  update(
    @Param('id') id: string,
    @Body() dto: UpdateShipmentDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.shipments.update(id, dto, actorOf(request));
  }

  /** Faire avancer une expédition — agents et livreurs autorisés. */
  @Patch(':id/status')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('shipments.status'))
  updateStatus(
    @Param('id') id: string,
    @Body() dto: UpdateShipmentStatusDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.shipments.updateStatus(id, dto, actorOf(request));
  }
}
