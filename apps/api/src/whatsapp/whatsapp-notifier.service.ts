import { Injectable, Logger } from '@nestjs/common';
import { FirestoreService } from '../firebase/firestore.service.js';
import { COLLECTIONS } from '../firebase/firestore.helpers.js';
import { readOne } from '../firebase/firestore.utils.js';
import { isDemoMode } from '../common/demo-data.js';
import { WhatsappService } from './whatsapp.service.js';
import { hasWhatsappTemplate, type WhatsappShipment } from './whatsapp.js';

/**
 * Pont entre les modules métier et WhatsApp.
 *
 * Les services d'expédition et de conteneurs appellent `notify()` : ils ne
 * connaissent ni Meta, ni les modèles, ni les jetons. Ce pont construit le
 * contexte (nom, numéro, suivi, statut, trajet, bureau) et délègue au service.
 *
 * Règle de robustesse : **jamais bloquant**. Un canal WhatsApp indisponible ne
 * doit pas faire échouer une réception de colis au guichet. Toute erreur est
 * absorbée et journalisée.
 */
export type NotifyInput = {
  shipment: WhatsappShipment;
  event: string;
  customerId?: string | null;
  agencyId?: string | null;
  agencyName?: string | null;
  actor?: { memberId?: string | null; fullName?: string | null } | null;
  /** Montant dû, poids relevé… selon l'événement. */
  extra?: Partial<WhatsappShipment>;
};

@Injectable()
export class WhatsappNotifierService {
  private readonly logger = new Logger('WhatsappNotifier');

  constructor(
    private readonly whatsapp: WhatsappService,
    private readonly firestore: FirestoreService,
  ) {}

  /** Déclenche le message automatique de l'événement, si le canal est ouvert. */
  async notify(input: NotifyInput): Promise<void> {
    if (!hasWhatsappTemplate(input.event)) return;

    try {
      const customer = input.customerId
        ? await this.customerOf(input.customerId)
        : null;

      await this.whatsapp.enqueueAutomatic({
        shipment: { ...input.shipment, ...(input.extra ?? {}) },
        customerId: input.customerId ?? null,
        prefs: customer?.notificationPrefs ?? null,
        lastInboundAt: customer?.whatsappLastInboundAt
          ? (new Date(customer.whatsappLastInboundAt) as never)
          : null,
        event: input.event,
        agencyId: input.agencyId ?? null,
        agencyName: input.agencyName ?? null,
        actor: input.actor ?? null,
      });
    } catch (error) {
      this.logger.warn(
        `WhatsApp ${input.event} non envoyé pour ${input.shipment.trackingNumber} : ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  private async customerOf(customerId: string): Promise<{
    notificationPrefs?: { whatsapp?: boolean };
    whatsappLastInboundAt?: string | Date | null;
  } | null> {
    if (isDemoMode()) {
      const { demoDb } = await import('../common/demo-store.js');
      return (
        (demoDb().customers.find((row) => row.id === customerId) as never) ??
        null
      );
    }
    try {
      return await readOne(
        this.firestore.client,
        COLLECTIONS.customers,
        customerId,
      );
    } catch {
      return null;
    }
  }
}
