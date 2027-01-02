import { Module } from '@nestjs/common';
import {
  PublicShopController,
  ShopAdminController,
  ShopMarketplaceController,
} from './shop.controller.js';
import { ShopService } from './shop.service.js';
import { ShopTasksService } from './shop-tasks.service.js';
import { ShopSettingsService } from './shop-settings.service.js';
import { ShopVendorService } from './shop-vendor.service.js';
import { ShopMessagesService } from './shop-messages.service.js';
import { ClientShopController } from './client-shop.controller.js';
import { AccountDeletionController } from '../client-accounts/account-deletion.controller.js';
import { AccountDeletionService } from '../client-accounts/account-deletion.service.js';
import { ClientAccountsModule } from '../client-accounts/client-accounts.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { PayoutsService } from '../payments/payouts.service.js';
import { PayoutsAdminController, VendorWalletController } from '../payments/payouts.controller.js';
import { MonerailsWebhookController } from '../payments/monerails-webhook.controller.js';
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
  // `ClientAccountsModule` : l'espace client boutique s'appuie sur la fiche
  // client (nom, e-mail, téléphone) pour retrouver les commandes et signer les
  // messages. `NotificationsModule` fournit `MailerService`, qui prévient la
  // boutique d'une question et le client d'une réponse.
  imports: [ClientAccountsModule, NotificationsModule, PaymentsModule],
  controllers: [
    PublicShopController,
    ShopAdminController,
    ShopMarketplaceController,
    VendorWalletController,
    PayoutsAdminController,
    ShopVendorController,
    ShopVendorInviteController,
    ShopVendorsAdminController,
    ClientShopController,
    MonerailsWebhookController,
    // Ici et non dans `ClientAccountsModule`, qui ne peut pas dépendre de la
    // boutique : la suppression vérifie que le compte n'en gère aucune.
    AccountDeletionController,
  ],
  providers: [ShopService, ShopSettingsService, ShopVendorService, ShopMessagesService, PayoutsService, ShopTasksService, AccountDeletionService],
  exports: [ShopService, ShopVendorService, ShopMessagesService, PayoutsService],
})
export class ShopModule {}
