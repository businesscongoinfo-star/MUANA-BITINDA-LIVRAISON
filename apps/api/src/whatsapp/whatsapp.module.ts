import { forwardRef, Module } from '@nestjs/common';
import { ShipmentsModule } from '../shipments/shipments.module.js';
import { WhatsappSettingsService } from './whatsapp-settings.service.js';
import { WhatsappClient } from './whatsapp-client.service.js';
import { WhatsappService } from './whatsapp.service.js';
import { WhatsappController } from './whatsapp.controller.js';
import { WhatsappWebhookController } from './whatsapp-webhook.controller.js';
import { WhatsappCronController } from './whatsapp-cron.controller.js';
import { WhatsappNotifierService } from './whatsapp-notifier.service.js';

/**
 * Canal WhatsApp (API Cloud de Meta).
 *
 * Module séparé pour deux raisons :
 *  - le transport (jeton, numéro, webhook) reste isolé d'un seul endroit
 *    auditable, comme `SmsService` et `MailerService` ;
 *  - `WhatsappNotifierService` est exporté pour que les modules métier
 *    (expéditions, conteneurs) déclenchent un message **sans** connaître Meta.
 */
@Module({
  // Cycle assumé : `ShipmentsModule` a besoin du notificateur WhatsApp pour
  // prévenir le client à chaque étape, et ce module a besoin de
  // `ShipmentsService` pour vérifier le périmètre du colis avant d'envoyer un
  // message. `forwardRef` est la façon prévue par Nest de le déclarer.
  imports: [forwardRef(() => ShipmentsModule)],
  controllers: [
    WhatsappController,
    WhatsappWebhookController,
    // Déclencheur planifié (secret partagé), séparé de la route administrateur.
    WhatsappCronController,
  ],
  providers: [
    WhatsappSettingsService,
    WhatsappClient,
    WhatsappService,
    WhatsappNotifierService,
  ],
  exports: [WhatsappService, WhatsappSettingsService, WhatsappNotifierService],
})
export class WhatsappModule {}
