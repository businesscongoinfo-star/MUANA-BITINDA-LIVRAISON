import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ShipmentsService } from './shipments.service.js';
import {
  CreateShipmentDto,
  ListShipmentsQueryDto,
  UpdateShipmentDto,
  UpdateShipmentStatusDto,
} from './shipment.dto.js';

@Controller('shipments')
export class ShipmentsController {
  constructor(private readonly shipments: ShipmentsService) {}

  @Post()
  create(@Body() dto: CreateShipmentDto) {
    return this.shipments.create(dto);
  }

  @Get()
  findAll(@Query() query: ListShipmentsQueryDto) {
    return this.shipments.findAll(query);
  }

  /** Indicateurs du tableau de bord d'administration. */
  @Get('stats')
  stats() {
    return this.shipments.stats();
  }

  /** Livreurs disponibles. */
  @Get('couriers')
  couriers() {
    return this.shipments.couriers();
  }

  /** Suivi public par numéro de suivi. */
  @Get('track/:trackingNumber')
  track(@Param('trackingNumber') trackingNumber: string) {
    return this.shipments.track(trackingNumber);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.shipments.findOne(id);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateShipmentDto) {
    return this.shipments.update(id, dto);
  }

  @Patch(':id/status')
  updateStatus(@Param('id') id: string, @Body() dto: UpdateShipmentStatusDto) {
    return this.shipments.updateStatus(id, dto);
  }
}
