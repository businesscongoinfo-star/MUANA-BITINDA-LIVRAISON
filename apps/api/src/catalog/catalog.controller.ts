import { Body, Controller, Delete, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { FirebaseAuthGuard, ManagerGuard } from '../firebase/auth.guard.js';
import { DestinationsService } from './destinations.service.js';
import { FaqService } from './faq.service.js';
import { CreateFaqDto, UpdateFaqDto } from './catalog.dto.js';

/**
 * Catalogue public et administrable de la vitrine.
 *
 * Deux familles de routes, volontairement séparées :
 *  - `public/*` : lecture sans compte, projection minimale, destinée au site ;
 *  - le reste : réservé à l'équipe (`settings.manage`), pour la saisie.
 *
 * Aucune route publique n'expose de donnée client, de tarif ou de volume.
 */
@Controller('public')
export class PublicCatalogController {
  constructor(
    private readonly destinations: DestinationsService,
    private readonly faq: FaqService,
  ) {}

  /** Destinations desservies, projetées depuis le réseau administrable. */
  @Get('destinations')
  destinationsList() {
    return this.destinations.publication();
  }

  /** Coordonnées publiques des bureaux et agences. */
  @Get('offices')
  offices() {
    return this.destinations.offices();
  }

  /** Questions fréquentes publiées. */
  @Get('faq')
  faqList(@Query('lang') lang?: string) {
    // `?lang=en` sert la FAQ traduite ; sans paramètre, le français.
    return this.faq.list(lang);
  }
}

@Controller('catalog')
@UseGuards(FirebaseAuthGuard, ManagerGuard('settings.manage'))
export class CatalogAdminController {
  constructor(private readonly faq: FaqService) {}

  @Get('faq')
  list() {
    return this.faq.listAll();
  }

  @Post('faq')
  create(@Body() dto: CreateFaqDto) {
    return this.faq.create(dto);
  }

  @Patch('faq/:id')
  update(@Param('id') id: string, @Body() dto: UpdateFaqDto) {
    return this.faq.update(id, dto);
  }

  /**
   * Retrait d'une question.
   *
   * On ne supprime pas la ligne : on la désactive. Une question retirée du
   * site doit pouvoir être rétablie sans être réécrite, et son identifiant
   * reste référençable (mise en avant, analytics).
   */
  @Delete('faq/:id')
  retire(@Param('id') id: string) {
    return this.faq.update(id, { isActive: false });
  }
}
