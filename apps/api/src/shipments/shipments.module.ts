import { Module } from '@nestjs/common';
import { ShipmentsController } from './shipments.controller.js';
import { ShipmentsService } from './shipments.service.js';
import { TransitController } from './transit.controller.js';
import { TransitService } from './transit.service.js';
import { NotificationsModule } from '../notifications/notifications.module.js';

@Module({
  imports: [NotificationsModule],
  controllers: [ShipmentsController, TransitController],
  providers: [ShipmentsService, TransitService],
  exports: [ShipmentsService, TransitService],
})
export class ShipmentsModule {}
