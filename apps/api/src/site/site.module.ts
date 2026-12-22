import { Module } from '@nestjs/common';
import { SiteController } from './site.controller.js';
import { SiteService } from './site.service.js';
import { ContentService } from './content.service.js';
import { IntegrationsService } from './integrations.service.js';
import { PartnersService } from './partners.service.js';

/**
 * Réglages du site : coordonnées publiques (`SiteService`), clés d'API
 * (`IntegrationsService`) et surcharges de contenus (`ContentService`).
 *
 * Les trois services sont exportés : les notifications lisent l'état SMS et
 * l'authentification le reprend pour l'écran « Réglages ».
 */
@Module({
  controllers: [SiteController],
  providers: [SiteService, ContentService, IntegrationsService, PartnersService],
  exports: [SiteService, ContentService, IntegrationsService],
})
export class SiteModule {}
