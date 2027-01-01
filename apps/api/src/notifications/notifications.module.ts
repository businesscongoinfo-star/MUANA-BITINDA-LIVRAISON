import { forwardRef, Module } from '@nestjs/common';
import { NotificationsController } from './notifications.controller.js';
import { NotificationsService } from './notifications.service.js';
import { MailerService } from './mailer.service.js';
import { SmsService } from './sms.service.js';
import { NotificationQueueService } from './notification-queue.service.js';
import { NotificationQueueController } from './notification-queue.controller.js';
import { PushController } from './push.controller.js';
import { PushService } from './push.service.js';
import { SiteModule } from '../site/site.module.js';
import { ShipmentsModule } from '../shipments/shipments.module.js';

/**
 * Notifications client (e-mail, SMS et alertes sur téléphone).
 *
 * `FirestoreService` et les gardes Firebase viennent du module global
 * `FirebaseModule` : aucun import n'est nécessaire ici.
 */
@Module({
  // `forwardRef` : la file de notifications borne sa vue avec
  // `ShipmentsService.visibleIds`, et les colis notifient via ce module.
  imports: [SiteModule, forwardRef(() => ShipmentsModule)],
  controllers: [NotificationsController, NotificationQueueController, PushController],
  providers: [NotificationsService, MailerService, SmsService, NotificationQueueService, PushService],
  // `MailerService` est aussi consommé par la newsletter : sans l'export, l'API
  // refuse de démarrer (UnknownDependenciesException au bootstrap).
  exports: [NotificationsService, MailerService, NotificationQueueService, SmsService, PushService],
})
export class NotificationsModule {}
