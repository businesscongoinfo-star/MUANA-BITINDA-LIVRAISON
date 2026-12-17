import { forwardRef, Module } from '@nestjs/common';
import { ShipmentsController } from './shipments.controller.js';
import { ShipmentsService } from './shipments.service.js';
import { AutoStatusService } from './auto-status.service.js';
import { TransitController } from './transit.controller.js';
import { TransitService } from './transit.service.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { WhatsappModule } from '../whatsapp/whatsapp.module.js';

@Module({
  // WhatsApp est importé ici parce que les étapes de transit préviennent le
  // client par ce canal ; l'injection reste facultative dans les services.
  imports: [
    forwardRef(() => NotificationsModule),
    forwardRef(() => WhatsappModule),
  ],
  controllers: [ShipmentsController, TransitController],
  providers: [ShipmentsService, TransitService, AutoStatusService],
  exports: [ShipmentsService, TransitService, AutoStatusService],
})
export class ShipmentsModule {}
