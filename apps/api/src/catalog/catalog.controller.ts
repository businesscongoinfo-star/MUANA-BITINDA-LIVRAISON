import { Body, Controller, Delete, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { FirebaseAuthGuard, ManagerGuard } from '../firebase/auth.guard.js';
import { DestinationsService } from './destinations.service.js';
import { FaqService } from './faq.service.js';
import { CreateFaqDto, UpdateFaqDto } from './catalog.dto.js';
import { ShippingRatesService } from './shipping-rates.service.js';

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
    private readonly rates: ShippingRatesService,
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

  /**
   * Estimation publique d'un envoi.
   *
   * Le visiteur indique le corridor, le poids et le volume ; il reçoit un
   * prix indicatif et le délai de la grille. Aucun tarif brut (prix au kilo,
   * minimum de facturation) n'est exposé : c'est une estimation commerciale,
   * pas la grille interne.
   */
  @Get('estimate')
  async estimate(
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('weight') weight?: string,
    @Query('volume') volume?: string,
    // Dimensions en centimètres : un carton de 50×40×30 fait 0,06 m³. Le
    // visiteur n'a pas à convertir, et la plupart des gens connaissent les
    // dimensions d'un colis, pas son volume.
    @Query('length') length?: string,
    @Query('width') width?: string,
    @Query('height') height?: string,
    // Catégorie de marchandise : cosmétiques et médicaments ne voyagent pas au
    // prix des vêtements. Voir `ShippingRatesService.quote`.
    @Query('category') category?: string,
  ) {
    const sides = [length, width, height].map((value) => Number(value) || 0);
    const fromBox =
      sides.every((value) => value > 0)
        ? (sides[0] * sides[1] * sides[2]) / 1_000_000
        : 0;

    const quote = await this.rates.quote({
      fromCountry: from,
      toCountry: to,
      weightKg: Number(weight) || 0,
      volumeM3: Number(volume) || fromBox,
      category,
    });
    if (!quote.found || !quote.breakdown) return { available: false };

    return {
      available: true,
      totalCents: quote.totalCents,
      currency: quote.currency,
      leadTime: quote.breakdown.leadTime,
      mode: quote.breakdown.mode,
      /** Détail lisible : fret du corridor, puis supplément de catégorie. */
      category: quote.breakdown.category,
      baseCents: quote.breakdown.baseCents,
      categoryFeeCents: quote.breakdown.categoryFeeCents,
      capitalised: false,
    };
  }

  /**
   * Suppléments de prix par catégorie, publiés tels quels.
   *
   * Le site les affiche à côté de l'estimation : le visiteur voit *pourquoi*
   * un carton de médicaments coûte plus cher qu'un carton de vêtements, au
   * lieu de découvrir l'écart au guichet. Aucun prix négocié par corridor n'y
   * figure — seulement la règle de majoration.
   */
  @Get('shipping-categories')
  shippingCategories() {
    return this.rates.publicCategoryFees();
  }

  /**
   * Grille tarifaire publiée (corridors actifs).
   *
   * Le client peut préparer son envoi : prix au kilo, minimum de facturation,
   * délai et mode, par liaison. La note interne du tarif (négociation, saison)
   * n'est pas publiée, et un corridor désactivé n'apparaît pas.
   */
  @Get('shipping-rates')
  shippingRates() {
    return this.rates.publicRates();
  }

  /**
   * Devise d'affichage de chaque corridor.
   *
   * La page Tarifs propose au visiteur de lire la grille dans la devise de son
   * pays d'arrivée ; ce sont ces choix-là qui s'appliquent, et non une
   * conversion inventée côté site.
   */
  @Get('shipping-currencies')
  shippingCurrencies() {
    return this.rates.currencyOverrides();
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
  constructor(
    private readonly faq: FaqService,
    private readonly rates: ShippingRatesService,
  ) {}

  /** Grille tarifaire complète (direction et responsables de dépôt). */
  @Get('rates')
  rateList() {
    return this.rates.list();
  }

  @Post('rates')
  rateSave(
    @Body()
    dto: {
      id?: string;
      fromCountry?: string;
      toCountry?: string;
      perKgCents?: number;
      perM3Cents?: number;
      minimumCents?: number;
      minimumKg?: number;
      currency?: string;
      leadTime?: string;
      mode?: 'AIR' | 'SEA' | 'ROAD' | 'RAIL' | 'MIXED';
      active?: boolean;
      note?: string;
    },
  ) {
    return this.rates.save(dto);
  }

  @Delete('rates/:id')
  rateRemove(@Param('id') id: string) {
    return this.rates.remove(id);
  }

  /**
   * Devises d'affichage par corridor.
   *
   * Un seul corridor par couple de pays : réenregistrer remplace la devise.
   */
  @Post('rates/currencies')
  currencySave(
    @Body() dto: { fromCountry?: string; toCountry?: string; currency: string },
  ) {
    return this.rates.setCurrencyOverride(dto);
  }

  @Delete('rates/currencies')
  currencyClear(@Query('from') from?: string, @Query('to') to?: string) {
    return this.rates.clearCurrencyOverride({ fromCountry: from, toCountry: to });
  }

  /** Suppléments par catégorie de marchandise (cosmétiques, médicaments…). */
  @Get('rates/categories')
  categoryFees() {
    return this.rates.listCategoryFees();
  }

  @Post('rates/categories')
  categoryFeesSave(
    @Body()
    dto: Record<
      string,
      { percent?: number; perKgCents?: number; currency?: string; active?: boolean; note?: string }
    >,
  ) {
    return this.rates.saveCategoryFees(dto);
  }

  /** Estimation d'un corridor, réservée au personnel (grille détaillée). */
  @Get('rates/quote')
  rateQuote(
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('weight') weight?: string,
    @Query('volume') volume?: string,
  ) {
    return this.rates.quote({
      fromCountry: from,
      toCountry: to,
      weightKg: Number(weight) || 0,
      volumeM3: Number(volume) || 0,
    });
  }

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
