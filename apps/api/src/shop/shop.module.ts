import { Module } from '@nestjs/common';
import {
  PublicShopController,
  ShopAdminController,
  ShopMarketplaceController,
} from './shop.controller.js';
import { ShopService } from './shop.service.js';
import { ShopSettingsService } from './shop-settings.service.js';
import { ShopVendorService } from './shop-vendor.service.js';
import {
  ShopVendorController,
  ShopVendorInviteController,
  ShopVendorsAdminController,
} from './shop-vendor.controller.js';

/**
 * Boutique et place de marché : articles, commandes, boutiques fournisseurs.
 *
 * `FirestoreService` est global ; le magasin mémoire prend le relais quand la
 * base n'est pas branchée, comme pour les devis et la FAQ.
 */
@Module({
  controllers: [
    PublicShopController,
    ShopAdminController,
    ShopMarketplaceController,
    ShopVendorController,
    ShopVendorInviteController,
    ShopVendorsAdminController,
  ],
  providers: [ShopService, ShopSettingsService, ShopVendorService],
  exports: [ShopService, ShopVendorService],
})
export class ShopModule {}
