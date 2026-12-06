import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ShipmentsService } from './shipments.service.js';
import {
  CreateShipmentDto,
  ListShipmentsQueryDto,
  UpdateShipmentDto,
  UpdateShipmentStatusDto,
} from './shipment.dto.js';
import { FirebaseAuthGuard, ManagerGuard } from '../firebase/auth.guard.js';

@Controller('shipments')
export class ShipmentsController {
  constructor(private readonly shipments: ShipmentsService) {}

  /** Créer une expédition — gestion. */
  @Post()
  @UseGuards(FirebaseAuthGuard, ManagerGuard('shipments.create'))
  create(@Body() dto: CreateShipmentDto) {
    return this.shipments.create(dto);
  }

  /** Liste des expéditions — session requise. */
  @Get()
  @UseGuards(FirebaseAuthGuard)
  findAll(@Query() query: ListShipmentsQueryDto) {
    return this.shipments.findAll(query);
  }

  /** Indicateurs du tableau de bord — session requise. */
  @Get('stats')
  @UseGuards(FirebaseAuthGuard)
  stats() {
    return this.shipments.stats();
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
  findOne(@Param('id') id: string) {
    return this.shipments.findOne(id);
  }

  @Patch(':id')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('shipments.update'))
  update(@Param('id') id: string, @Body() dto: UpdateShipmentDto) {
    return this.shipments.update(id, dto);
  }

  /** Faire avancer une expédition — agents et livreurs autorisés. */
  @Patch(':id/status')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('shipments.status'))
  updateStatus(@Param('id') id: string, @Body() dto: UpdateShipmentStatusDto) {
    return this.shipments.updateStatus(id, dto);
  }
}
