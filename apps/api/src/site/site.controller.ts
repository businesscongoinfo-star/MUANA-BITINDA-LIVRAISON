import { Body, Controller, Get, Patch, Put, UseGuards } from '@nestjs/common';
import { FirebaseAuthGuard, ManagerGuard } from '../firebase/auth.guard.js';
import { SiteService, SiteSettingsDto } from './site.service.js';
import { ContentService } from './content.service.js';
import { PartnersService, type Partner } from './partners.service.js';
import type { ContentDto, PublicContent } from './content.service.js';
import { IntegrationsDto, IntegrationsService } from './integrations.service.js';
import type { IntegrationsStatus } from './integrations.service.js';

/**
 * Informations publiques du site.
 *
 * `GET /api/site` est ouvert : le site public (pied de page, contact, aide) et
 * les e-mails doivent afficher les coordonnées à jour même pour un visiteur
 * non connecté.
 *
 * S'y ajoutent deux ressources jumelles :
 *
 *  - **`/site/integrations`** — clés API (SMS, services personnalisés) :
 *    lecture réservée à `settings.manage` (aucun secret n'y figure de toute
 *    façon), écriture idem ;
 *  - **`/site/content`** — surcharges de contenus publics : lecture ouverte
 *    (l'accueil en a besoin pour un anonyme), écriture `settings.manage`.
 */
@Controller('site')
export class SiteController {
  constructor(
    private readonly site: SiteService,
    private readonly integrations: IntegrationsService,
    private readonly content: ContentService,
    private readonly partners: PartnersService,
  ) {}

  @Get()
  read() {
    return this.site.read();
  }

  @Patch()
  @UseGuards(FirebaseAuthGuard, ManagerGuard('settings.manage'))
  update(@Body() dto: SiteSettingsDto) {
    return this.site.update(dto);
  }

  @Get('integrations')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('settings.manage'))
  readIntegrations(): Promise<IntegrationsStatus> {
    return this.integrations.readStatus();
  }

  @Patch('integrations')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('settings.manage'))
  updateIntegrations(@Body() dto: IntegrationsDto): Promise<IntegrationsStatus> {
    return this.integrations.update(dto);
  }

  @Get('content')
  readContent(): Promise<PublicContent> {
    return this.content.read();
  }

  @Patch('content')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('settings.manage'))
  updateContent(@Body() dto: ContentDto): Promise<PublicContent> {
    return this.content.update(dto);
  }

  /** Partenaires actifs — bandeau public de l'accueil. */
  @Get('partners')
  readPartners(): Promise<Partner[]> {
    return this.partners.readPublic();
  }

  /** Liste complète pour l'écran admin (inclus les masqués). */
  @Get('partners/all')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('settings.manage'))
  readAllPartners(): Promise<Partner[]> {
    return this.partners.readAll();
  }

  /** Remplace la liste entière (ajout, réordonnancement, masquage). */
  @Put('partners')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('settings.manage'))
  replacePartners(@Body() body: unknown): Promise<Partner[]> {
    return this.partners.replace(body);
  }
}
