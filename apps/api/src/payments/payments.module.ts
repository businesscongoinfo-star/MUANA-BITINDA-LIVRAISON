import { Module } from '@nestjs/common';
import { PaymentsController } from './payments.controller.js';
import { MonerailsService } from './monerails.service.js';

/**
 * Passerelle de paiement MonéRails (Mobile Money, Congo-Brazzaville).
 *
 * `MonerailsService` est exporté : le module boutique l'utilise pour les
 * commandes et les abonnements. Le webhook est monté par `ShopModule` (il a
 * besoin de `ShopService` pour appliquer les statuts).
 */
@Module({
  controllers: [PaymentsController],
  providers: [MonerailsService],
  exports: [MonerailsService],
})
export class PaymentsModule {}
