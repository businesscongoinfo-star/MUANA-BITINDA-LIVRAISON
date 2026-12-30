import { Logger } from '@nestjs/common';
import { NotificationQueueService } from '../notifications/notification-queue.service.js';
import type { EventShipment } from '../notifications/event-templates.js';
import type { ClientContact } from '../notifications/notification-templates.js';

/**
 * Message « colis enregistré ».
 *
 * L'e-mail de dépôt existe depuis la vague 1 (il porte le reçu PDF) : il ne
 * faut pas le remplacer, mais il n'était envoyé **qu'une fois**, sans trace de
 * nouvelle tentative. On l'inscrit donc dans la file sous l'événement
 * `RECEIVED_AT_WAREHOUSE`, qui est aussi le premier jalon de la chronologie
 * demandée au point 6.
 *
 * Le reçu PDF reste envoyé par `NotificationsService` : la file s'occupe du
 * texte, pas des pièces jointes (une pièce jointe peut être lourde, elle n'a
 * pas sa place dans un document Firestore).
 */
export async function notifyShipmentCreated(options: {
  queue: NotificationQueueService;
  shipment: EventShipment;
  contact: ClientContact;
  prefs?: { email?: boolean; sms?: boolean } | null;
  /** Adresses qui reçoivent déjà le reçu PDF. */
  emailed?: (string | null | undefined)[];
  agencyId?: string | null;
  createdById?: string | null;
  logger?: Logger;
}): Promise<void> {
  try {
    const result = await options.queue.enqueue({
      shipment: options.shipment,
      contact: options.contact,
      event: 'RECEIVED_AT_WAREHOUSE',
      prefs: options.prefs ?? null,
      ...(options.contact.email && options.emailed?.includes(options.contact.email)
        ? { channel: 'sms' as const }
        : {}),
      agencyId: options.agencyId ?? null,
      createdById: options.createdById ?? null,
    });

    if (result.created.length > 0) {
      await options.queue.run({ limit: 10 });
    }
  } catch (error) {
    // Le colis est créé : une file indisponible ne doit pas annuler la saisie.
    options.logger?.warn(
      `Notification d'enregistrement non mise en file (${options.shipment.trackingNumber}) : ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }
}
