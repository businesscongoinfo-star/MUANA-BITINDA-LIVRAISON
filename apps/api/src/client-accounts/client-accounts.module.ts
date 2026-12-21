import { Module } from '@nestjs/common';
import { ShipmentsModule } from '../shipments/shipments.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { ClientAccountsService } from './client-accounts.service.js';
import { ClientAuthGuard } from './client-auth.guard.js';
import {
  ClientAccountsController,
  DeliveryRequestsController,
} from './client-accounts.controller.js';

@Module({
  // `FirebaseModule` est global : le Firestore et l'authentification sont
  // déjà disponibles partout, seul `ShipmentsModule` doit être importé.
  imports: [ShipmentsModule, NotificationsModule],
  controllers: [ClientAccountsController, DeliveryRequestsController],
  providers: [ClientAccountsService, ClientAuthGuard],
  exports: [ClientAccountsService],
})
export class ClientAccountsModule {}
