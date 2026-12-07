import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { FirebaseAuthGuard, ManagerGuard } from '../firebase/auth.guard.js';
import { SiteService, SiteSettingsDto } from './site.service.js';

/**
 * Informations publiques du site.
 *
 * `GET /api/site` est ouvert : le site public (pied de page, contact, aide) et
 * les e-mails doivent afficher les coordonnées à jour même pour un visiteur
 * non connecté.
 */
@Controller('site')
export class SiteController {
  constructor(private readonly site: SiteService) {}

  @Get()
  read() {
    return this.site.read();
  }

  @Patch()
  @UseGuards(FirebaseAuthGuard, ManagerGuard('settings.manage'))
  update(@Body() dto: SiteSettingsDto) {
    return this.site.update(dto);
  }
}
