import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { FirestoreService } from '../firebase/firestore.service.js';
import { COLLECTIONS } from '../firebase/firestore.helpers.js';
import { readAll } from '../firebase/firestore.utils.js';
import { isDemoMode } from '../common/demo-data.js';
import type { ShipmentStatus } from '../common/enums.js';
import { ShipmentsService } from './shipments.service.js';

/**
 * Pousse automatique des statuts — « trois jours sans activité ».
 *
 * Un colis enregistré manuellement par un agent avance d'un cran tout seul
 * quand plus rien ne bouge pendant **72 heures** :
 *
 * `PENDING → CONFIRMED → PICKED_UP → IN_TRANSIT → OUT_FOR_DELIVERY → DELIVERED`
 *
 * Chaque passe horaire traite au plus `BATCH_LIMIT` colis par statut (pas de
 * cascade en rafale), et chaque avancement reprend le chemin normal de
 * `updateStatus` : événement horodaté, note « Automatique… », audit et
 * **notification client** (e-mail / SMS / WhatsApp, lien de suivi inclus).
 *
 * Désactivation : `AUTO_STATUS=off`. Hors production, la boucle ne démarre
 * pas (tests et démonstrations intacts).
 */
@Injectable()
export class AutoStatusService implements OnModuleInit {
  private readonly logger = new Logger('AutoStatusService');

  private timer?: ReturnType<typeof setInterval>;

  constructor(
    private readonly shipments: ShipmentsService,
    private readonly firestore: FirestoreService,
  ) {}

  onModuleInit(): void {
    if (process.env.AUTO_STATUS === 'off') return;
    if (process.env.NODE_ENV !== 'production' && process.env.AUTO_STATUS !== '1') {
      return;
    }

    // Passe initiale après le démarrage : un redéploiement relance le cycle.
    const boot = setTimeout(() => void this.runPass(), 5 * 60 * 1000);
    boot.unref?.();

    this.timer = setInterval(() => void this.runPass(), 60 * 60 * 1000);
    this.timer.unref?.();
  }

  /** Une passe : un cran par colis stagnant, plafonné. */
  async runPass(): Promise<{ advanced: number }> {
    if (isDemoMode()) return { advanced: 0 };

    const threshold = Date.now() - 72 * 60 * 60 * 1000;
    let advanced = 0;

    try {
      const shipments = await readAll<Candidate>(
        this.firestore.client,
        COLLECTIONS.shipments,
      );

      for (const [status, next] of Object.entries(NEXT_STATUS)) {
        const candidates = shipments
          .filter((shipment) => shipment.status === status)
          .filter(
            (shipment) =>
              toDate(shipment.updatedAt ?? shipment.createdAt).getTime() < threshold,
          )
          .slice(0, BATCH_LIMIT);

        for (const shipment of candidates) {
          try {
            await this.shipments.updateStatus(
              shipment.id,
              {
                status: next,
                note: 'Mise à jour automatique : 3 jours sans activité.',
              },
              null,
            );
            advanced += 1;
          } catch (cause) {
            this.logger.warn(
              `Avancement auto ${shipment.trackingNumber} (${status} → ${next}) : ${
                cause instanceof Error ? cause.message : cause
              }`,
            );
          }
        }
      }
    } catch (cause) {
      this.logger.error(
        `Passe automatique impossible : ${cause instanceof Error ? cause.message : cause}`,
      );
    }

    if (advanced > 0) {
      this.logger.log(`${advanced} colis avancé(s) automatiquement.`);
    }
    return { advanced };
  }
}

/** Vue minimale d'un colis pour la passe automatique (`readAll` ajoute `id`). */
type Candidate = {
  id: string;
  status: ShipmentStatus;
  trackingNumber: string;
  updatedAt?: unknown;
  createdAt?: unknown;
};

/** Un cran par étape, dans l'ordre de la chaîne de vie. */
const NEXT_STATUS: Partial<Record<ShipmentStatus, ShipmentStatus>> = {
  PENDING: 'CONFIRMED',
  CONFIRMED: 'PICKED_UP',
  PICKED_UP: 'IN_TRANSIT',
  IN_TRANSIT: 'OUT_FOR_DELIVERY',
  OUT_FOR_DELIVERY: 'DELIVERED',
};

/** Colis traités maximum, par statut et par passe. */
const BATCH_LIMIT = 25;

function toDate(value: unknown): Date {
  if (value instanceof Date) return value;
  if (value && typeof (value as { toDate?: unknown }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate();
  }
  const date = new Date(new Date(String(value ?? 0)));
  // Date illisible (doc legacy sans createdAt, valeur corrompue) : époque
  // plutôt qu'Invalid Date — `.toISOString()` lèverait un RangeError et
  // casserait toute la synthèse financière (500).
  return Number.isNaN(date.getTime()) ? new Date(0) : date;
}
