import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { FieldValue } from 'firebase-admin/firestore';
import { COLLECTIONS } from '../firebase/firestore.helpers.js';
import { FirestoreService } from '../firebase/firestore.service.js';
import { readAll } from '../firebase/firestore.utils.js';
import type { RequestUser } from '../firebase/auth.guard.js';
import type { CreateFinanceEntryDto, RecordPaymentDto } from './finance.dto.js';

/** Colis minimal touché par l'encaissement manuel. */
type PaymentTarget = {
  id: string;
  trackingNumber: string;
  price: number | null;
  currency: string;
  paymentStatus: string;
  paidAmount?: number | null;
};

/**
 * Saisie manuelle côté finance : écritures de caisse + encaissement d'un
 * colis par numéro de suivi.
 *
 * Les deux routes sont gardées par `finance.manage` — le rôle finance
 * enregistre sans disposer de `shipments.update` (édition complète).
 */
@Injectable()
export class FinanceService {
  constructor(private readonly firestore: FirestoreService) {}

  private get db() {
    return this.firestore.client;
  }

  /** Crée une écriture de caisse (recette ou dépense). */
  async createEntry(dto: CreateFinanceEntryDto, user: RequestUser) {
    const entry = {
      type: dto.type,
      amount: Math.round(dto.amount * 100) / 100,
      currency: dto.currency.trim().toUpperCase(),
      date: dto.date.slice(0, 10),
      note: dto.note?.trim() || null,
      agencyId: dto.agencyId?.trim() || null,
      createdBy: user.email ?? user.uid,
      createdAt: FieldValue.serverTimestamp(),
    };
    const ref = await this.db
      .collection(COLLECTIONS.financeEntries)
      .add(entry);
    return {
      id: ref.id,
      type: entry.type,
      amount: entry.amount,
      currency: entry.currency,
      date: entry.date,
      note: entry.note,
      agencyId: entry.agencyId,
    };
  }

  /** Supprime une écriture (correction d'une saisie erronée). */
  async deleteEntry(id: string) {
    const ref = this.db.collection(COLLECTIONS.financeEntries).doc(id);
    const snapshot = await ref.get();
    if (!snapshot.exists) {
      throw new NotFoundException("Cette écriture n'existe pas ou a déjà été supprimée.");
    }
    await ref.delete();
    return { id };
  }

  /**
   * Encaisse un montant sur un colis identifié par son numéro de suivi.
   *
   * Les encaissements s'accumulent (`paidAmount`) : le statut passe à
   * `PAID` quand le cumul couvre le prix, sinon `PARTIALLY_PAID`.
   */
  async recordPayment(dto: RecordPaymentDto, user: RequestUser) {
    const db = this.db;
    const needle = dto.trackingNumber.trim().toUpperCase();
    const shipments = await readAll<PaymentTarget>(
      db,
      COLLECTIONS.shipments,
    );
    const shipment = shipments.find(
      (row) => (row.trackingNumber ?? '').trim().toUpperCase() === needle,
    );
    if (!shipment) {
      throw new NotFoundException(
        `Aucune expédition avec le numéro ${dto.trackingNumber}`,
      );
    }

    const price = Number(shipment.price ?? 0);
    const already = Number(shipment.paidAmount ?? 0);
    const due = Math.max(price - already, 0);
    const amount = dto.amount ?? due;
    if (amount <= 0) {
      throw new BadRequestException(
        'Colis déjà soldé : aucun montant restant à encaisser.',
      );
    }

    const paidAmount = Math.round((already + amount) * 100) / 100;
    const paymentStatus =
      price > 0 && paidAmount < price ? 'PARTIALLY_PAID' : 'PAID';

    await db
      .collection(COLLECTIONS.shipments)
      .doc(shipment.id)
      .set(
        {
          paidAmount,
          paymentStatus,
          paidAt: FieldValue.serverTimestamp(),
          paidBy: user.email ?? user.uid,
        },
        { merge: true },
      );

    return {
      trackingNumber: shipment.trackingNumber,
      price,
      currency: (shipment.currency || 'USD').toUpperCase(),
      paidAmount,
      paymentStatus,
    };
  }
}
