import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { ShopModule } from '../shop/shop.module.js';
import { UsersModule } from '../users/users.module.js';
import { MapService } from './map.service.js';
import { MotoCashService } from './moto-cash.service.js';
import { MotoLiveService } from './moto-live.service.js';
import { MotoManagersService } from './moto-managers.service.js';
import { MotoNotifier } from './moto-notifier.service.js';
import { MotoPeopleService } from './moto-people.service.js';
import { MotoRidesService } from './moto-rides.service.js';
import { MotoSettingsService } from './moto-settings.service.js';
import { MotoWalletService } from './moto-wallet.service.js';
import { MotoStockService } from './moto-stock.service.js';
import { MotoMerchantController, MotoPublicController, MotoRiderController, MotoTeamController } from './moto.controller.js';
import { MotoStore } from './moto.store.js';

/** Livraison locale à moto : courses, motards, e-commerçants, stock et caisse. */
@Module({
  // `ShopModule` fournit les retraits Mobile Money, communs aux boutiques et aux livraisons.
  imports: [NotificationsModule, ShopModule, UsersModule],
  controllers: [MotoTeamController, MotoRiderController, MotoMerchantController, MotoPublicController],
  providers: [
    MotoStore,
    MapService,
    MotoSettingsService,
    MotoPeopleService,
    MotoStockService,
    MotoLiveService,
    MotoManagersService,
    MotoNotifier,
    MotoRidesService,
    MotoCashService,
    MotoWalletService,
  ],
})
export class MotoModule {}
