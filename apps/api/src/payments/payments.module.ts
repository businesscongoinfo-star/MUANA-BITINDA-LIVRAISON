import { Module } from '@nestjs/common';
import { FxAdminController, PaymentsController } from './payments.controller.js';
import { GatewayController } from './gateway.controller.js';
import { SiteModule } from '../site/site.module.js';
import { FxService } from './fx.service.js';
import { MonerailsService } from './monerails.service.js';

/**
 * Passerelle de paiement MonéRails (Mobile Money, Congo-Brazzaville).
 *
 * `MonerailsService` est exporté : le module boutique l'utilise pour les
 * commandes et les abonnements. Le webhook est monté par `ShopModule` (il a
 * besoin de `ShopService` pour appliquer les statuts).
 */
@Module({
  imports: [SiteModule],
  controllers: [PaymentsController, FxAdminController, GatewayController],
  providers: [MonerailsService, FxService],
  exports: [MonerailsService, FxService],
})
export class PaymentsModule {}
