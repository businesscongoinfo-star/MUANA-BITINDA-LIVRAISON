import { Module } from '@nestjs/common';
import {
  CatalogAdminController,
  PublicCatalogController,
} from './catalog.controller.js';
import { DestinationsService } from './destinations.service.js';
import { FaqService } from './faq.service.js';
import { ShippingRatesService } from './shipping-rates.service.js';

/**
 * Catalogue de la vitrine : destinations projetées du réseau et FAQ
 * administrable. `FirestoreService` est global.
 */
@Module({
  controllers: [PublicCatalogController, CatalogAdminController],
  providers: [DestinationsService, FaqService, ShippingRatesService],
  exports: [DestinationsService, FaqService, ShippingRatesService],
})
export class CatalogModule {}
