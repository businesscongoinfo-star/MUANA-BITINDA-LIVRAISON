import { Module } from '@nestjs/common';
import { PublicShopController, ShopAdminController } from './shop.controller.js';
import { ShopService } from './shop.service.js';

/**
 * Boutique : articles et commandes.
 *
 * `FirestoreService` est global ; le magasin mémoire prend le relais quand la
 * base n'est pas branchée, comme pour les devis et la FAQ.
 */
@Module({
  controllers: [PublicShopController, ShopAdminController],
  providers: [ShopService],
  exports: [ShopService],
})
export class ShopModule {}
