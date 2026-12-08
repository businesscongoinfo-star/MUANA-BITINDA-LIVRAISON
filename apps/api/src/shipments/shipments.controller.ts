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
import { ShipmentsService } from './shipments.service.js';
import {
  CreateShipmentDto,
  ListShipmentsQueryDto,
  UpdateShipmentDto,
  UpdateShipmentStatusDto,
} from './shipment.dto.js';
import {
  FirebaseAuthGuard,
  ManagerGuard,
  type AuthenticatedRequest,
  type RequestUser,
} from '../firebase/auth.guard.js';
import type { ShipmentActor } from './shipments.service.js';

/** L'acteur vient du jeton vérifié, jamais d'un paramètre de requête. */
const actorOf = (request: AuthenticatedRequest): ShipmentActor => {
  const user: RequestUser | undefined = request.user;
  return {
    role: user?.role ?? null,
    memberId: user?.memberId ?? null,
    agencyId: user?.agencyId ?? null,
    countries: user?.countries ?? [],
    adminCountry: user?.adminCountry ?? null,
    fullName: user?.fullName ?? user?.name ?? null,
  };
};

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
  @UseGuards(FirebaseAuthGuard)
  findAll(
    @Query() query: ListShipmentsQueryDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.shipments.findAll(query, actorOf(request));
  }

  /** Indicateurs du tableau de bord — session requise. */
  @Get('stats')
  @UseGuards(FirebaseAuthGuard)
  stats(@Req() request: AuthenticatedRequest) {
    return this.shipments.stats(actorOf(request));
  }

  /** Livreurs disponibles — session requise. */
  @Get('couriers')
  @UseGuards(FirebaseAuthGuard)
  couriers() {
    return this.shipments.couriers();
  }

  /** Suivi public par numéro de suivi — volontairement ouvert. */
  @Get('track/:trackingNumber')
  track(@Param('trackingNumber') trackingNumber: string) {
    return this.shipments.track(trackingNumber);
  }

  @Get(':id')
  @UseGuards(FirebaseAuthGuard)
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
