import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { MapService } from './map.service.js';
import { MotoCashService } from './moto-cash.service.js';
import { MotoLiveService } from './moto-live.service.js';
import { MotoNotifier } from './moto-notifier.service.js';
import { MotoPeopleService } from './moto-people.service.js';
import { MotoRidesService } from './moto-rides.service.js';
import { MotoSettingsService } from './moto-settings.service.js';
import { MotoStockService } from './moto-stock.service.js';
import { MotoMerchantController, MotoPublicController, MotoRiderController, MotoTeamController } from './moto.controller.js';
import { MotoStore } from './moto.store.js';

/** Livraison locale à moto : courses, motards, e-commerçants, stock et caisse. */
@Module({
  imports: [NotificationsModule],
  controllers: [MotoTeamController, MotoRiderController, MotoMerchantController, MotoPublicController],
  providers: [
    MotoStore,
    MapService,
    MotoSettingsService,
    MotoPeopleService,
    MotoStockService,
    MotoLiveService,
    MotoNotifier,
    MotoRidesService,
    MotoCashService,
  ],
})
export class MotoModule {}
