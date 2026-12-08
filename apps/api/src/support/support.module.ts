import { Module } from '@nestjs/common';
import { ClientAccountsModule } from '../client-accounts/client-accounts.module.js';
import { ShipmentsModule } from '../shipments/shipments.module.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { SiteModule } from '../site/site.module.js';
import { SupportService } from './support.service.js';
import { AssistantService } from './assistant.service.js';
import {
  ClientSupportController,
  PublicSupportController,
  StaffPublicSupportController,
  StaffSupportController,
} from './support.controller.js';
import { PublicSupportService } from './public-support.service.js';

/**
 * Support client et assistant.
 *
 * Le module lit les colis (`ShipmentsModule`), les fiches clients
 * (`ClientAccountsModule`), les questions fréquentes (`CatalogModule`), les
 * réglages (`SiteModule`) et envoie ses accusés par `MailerService`
 * (`NotificationsModule`). Tout est injecté : aucune de ces ressources n'est
 * dupliquée ici.
 */
@Module({
  imports: [
    ClientAccountsModule,
    ShipmentsModule,
    CatalogModule,
    NotificationsModule,
    SiteModule,
  ],
  controllers: [
    ClientSupportController,
    StaffSupportController,
    PublicSupportController,
    StaffPublicSupportController,
  ],
  providers: [SupportService, AssistantService, PublicSupportService],
  exports: [SupportService, AssistantService, PublicSupportService],
})
export class SupportModule {}
