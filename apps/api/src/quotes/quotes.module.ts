import { Module } from '@nestjs/common';
import { QuotesController } from './quotes.controller.js';
import { QuotesService } from './quotes.service.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { SiteModule } from '../site/site.module.js';

/**
 * Demandes de devis.
 *
 * `MailerService` (accusé de réception + alerte équipe) vient de
 * `NotificationsModule`, `SiteService` fournit les coordonnées publiées (le
 * client reçoit le vrai numéro, celui des Réglages). `FirestoreService` est
 * global.
 */
@Module({
  imports: [NotificationsModule, SiteModule],
  controllers: [QuotesController],
  providers: [QuotesService],
  exports: [QuotesService],
})
export class QuotesModule {}
