import { Module } from '@nestjs/common';
import { NotificationsController } from './notifications.controller.js';
import { NotificationsService } from './notifications.service.js';
import { MailerService } from './mailer.service.js';
import { SmsService } from './sms.service.js';
import { SiteModule } from '../site/site.module.js';

/**
 * Notifications client (e-mail + SMS).
 *
 * `FirestoreService` et les gardes Firebase viennent du module global
 * `FirebaseModule` : aucun import n'est nécessaire ici.
 */
@Module({
  imports: [SiteModule],
  controllers: [NotificationsController],
  providers: [NotificationsService, MailerService, SmsService],
  // `MailerService` est aussi consommé par la newsletter : sans l'export, l'API
  // refuse de démarrer (UnknownDependenciesException au bootstrap).
  exports: [NotificationsService, MailerService],
})
export class NotificationsModule {}
