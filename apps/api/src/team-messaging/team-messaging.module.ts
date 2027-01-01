import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module.js';
import { AgenciesModule } from '../agencies/agencies.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { ShipmentsModule } from '../shipments/shipments.module.js';
import { TeamMessagingController } from './team-messaging.controller.js';
import { TeamMessagingService } from './team-messaging.service.js';

/**
 * Messagerie interne du personnel.
 *
 * Elle lit l'équipe (`UsersModule`), les agences (`AgenciesModule`) et, pour
 * référencer un dossier, les colis (`ShipmentsModule`). Rien n'est dupliqué :
 * le nom d'un collègue ou le numéro d'un colis ne sont jamais recopiés en base
 * de messagerie, seulement leur identifiant.
 */
@Module({
  imports: [UsersModule, AgenciesModule, ShipmentsModule, NotificationsModule],
  controllers: [TeamMessagingController],
  providers: [TeamMessagingService],
  exports: [TeamMessagingService],
})
export class TeamMessagingModule {}
