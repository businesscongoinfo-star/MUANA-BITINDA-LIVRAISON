import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { FirestoreService } from '../firebase/firestore.service.js';
import { COLLECTIONS, toPlain } from '../firebase/firestore.helpers.js';
import { newId, readAll, readOne } from '../firebase/firestore.utils.js';
import { isDemoMode } from '../common/demo-data.js';
import { QueueStatus } from '../common/enums.js';
import { MailerService, type DeliveryOutcome } from '../notifications/mailer.service.js';
import { SmsService } from '../notifications/sms.service.js';
import {
  EVENT_TEMPLATES,
  hasEventTemplate,
  type EventContext,
  type EventShipment,
} from '../notifications/event-templates.js';
import type { ClientContact } from '../notifications/notification-templates.js';
import { emailLayout } from '../notifications/notification-templates.js';
import { publicTrackingUrl } from '../common/public-site.js';

/**
 * File d'envoi des notifications client.
 *
 * Pourquoi une file alors que l'application envoyait déjà des messages ?
 * Parce que l'ancien envoi était « à l'aveugle » : `void this.notify()`, sans
 * trace exploitable, sans nouvelle tentative et sans protection contre le
 * double envoi. Le cahier des charges de la vague 4 exige les trois.
 *
 * Principes :
 *  - **idempotence** : la clé `colis + événement + canal` désigne un message.
 *    La réémettre ne crée pas un second envoi (le formulaire peut être validé
 *    deux fois, un webhook peut être rejoué).
 *  - **consentement** : un client qui a refusé l'e-mail ou le SMS n'est jamais
 *    contacté ; la ligne est écrite en `SKIPPED` — jamais en « envoyé ».
 *  - **tentatives** : un échec fournisseur programme un nouvel essai
 *    (`nextAttemptAt`), jusqu'à 5 essais, avec le dernier message d'erreur
 *    conservé pour l'écran de supervision.
 *  - **exécution serveur** : le worker tourne dans l'API, jamais dans le
 *    navigateur ; le cron Vercel appelle `POST /notifications/queue/run`.
 */

export type QueueChannel = 'email' | 'sms';

export type QueueEntry = {
  id: string;
  /** `colis + événement + canal` : deux fois la même clé = un seul message. */
  idempotencyKey: string;
  shipmentId: string;
  trackingNumber: string;
  /** Événement métier (`READY_FOR_PICKUP`, `PAYMENT_DUE`…). */
  event: string;
  channel: QueueChannel;
  status: QueueStatus;
  /** Coordonnée réellement utilisée (e-mail ou téléphone). */
  recipient: string | null;
  recipientName: string | null;
  subject: string | null;
  body: string | null;
  attempts: number;
  maxAttempts: number;
  nextAttemptAt: Date | null;
  lastError: string | null;
  /** Statut rapporté par le fournisseur (Resend/Twilio) quand il en donne un. */
  provider: string | null;
  providerStatus: string | null;
  sentAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  /** Bureau qui a déclenché le message (traçabilité interne). */
  agencyId?: string | null;
  createdById?: string | null;
};

export type EnqueueInput = {
  shipment: EventShipment;
  contact: ClientContact;
  event: string;
  /** Préférences du client (consentement par pays, voir `customers`). */
  prefs?: { email?: boolean; sms?: boolean } | null;
  /** Force un canal même si la configuration le désactive par défaut. */
  channel?: 'email' | 'sms' | 'both';
  context?: EventContext;
  agencyId?: string | null;
  createdById?: string | null;
  /** Valeurs additionnelles fusionnées au colis du message (montant dû…). */
  extra?: Record<string, unknown>;
  /** Date d'envoi immédiat (par défaut) ou différé. */
  sendAt?: Date;
};

export type EnqueueResult = {
  created: QueueEntry[];
  duplicates: string[];
  skipped: QueueEntry[];
};

const MAX_ATTEMPTS = 5;

/** Délai avant nouvelle tentative : 5 min, 15 min, 1 h, 4 h. */
export function retryDelay(attempt: number): number {
  const minutes = [5, 15, 60, 240, 240][Math.min(attempt, 4)] ?? 240;
  return minutes * 60_000;
}

@Injectable()
export class NotificationQueueService {
  private readonly logger = new Logger('NotificationQueue');
  /** Mémoire du worker en mode démonstration (pas de Firestore). */
  private readonly demoQueue: QueueEntry[] = [];

  constructor(
    private readonly firestore: FirestoreService,
    private readonly mailer: MailerService,
    private readonly sms: SmsService,
  ) {}

  private get db() {
    return this.firestore.client;
  }

  /** Le canal est-il autorisé par le client et par la configuration ? */
  private allowed(input: EnqueueInput, channel: QueueChannel): boolean {
    if (input.prefs) {
      if (channel === 'email' && input.prefs.email === false) return false;
      if (channel === 'sms' && input.prefs.sms === false) return false;
    }
    if (input.channel === 'email' && channel === 'sms') return false;
    if (input.channel === 'sms' && channel === 'email') return false;
    return true;
  }

  /**
   * Inscrit un événement dans la file.
   *
   * Ne lève **jamais** pour un canal absent (pas d'e-mail au dossier) : la
   * ligne est créée en `SKIPPED` avec la raison, ce qui permet de répondre à
   * « pourquoi le client n'a rien reçu ? » sans relire les journaux.
   */
  async enqueue(input: EnqueueInput): Promise<EnqueueResult> {
    if (!hasEventTemplate(input.event)) {
      throw new NotFoundException(`Événement de notification inconnu : ${input.event}`);
    }

    const template = EVENT_TEMPLATES[input.event];
    const shipment = { ...input.shipment, ...(input.extra ?? {}) } as EventShipment;
    const context = input.context ?? {};

    const result: EnqueueResult = { created: [], duplicates: [], skipped: [] };

    for (const channel of ['email', 'sms'] as QueueChannel[]) {
      const idempotencyKey = `${shipment.id}:${input.event}:${channel}`;

      const existing = await this.findByIdempotencyKey(idempotencyKey);
      if (existing) {
        result.duplicates.push(existing.id);
        continue;
      }

      const recipient = channel === 'email' ? input.contact.email : input.contact.phone;
      const permitted = this.allowed(input, channel);

      const now = new Date();
      const entry: QueueEntry = {
        id: newId(),
        idempotencyKey,
        shipmentId: shipment.id,
        trackingNumber: shipment.trackingNumber,
        event: input.event,
        channel,
        status: QueueStatus.PENDING,
        recipient: recipient ?? null,
        recipientName: input.contact.fullName,
        subject: channel === 'email' ? template.subject(shipment) : null,
        body:
          channel === 'email'
            ? template.text(shipment, input.contact, context).join('\n')
            : template.sms(shipment, input.contact, context),
        attempts: 0,
        maxAttempts: MAX_ATTEMPTS,
        nextAttemptAt: input.sendAt ?? now,
        lastError: null,
        provider: null,
        providerStatus: null,
        sentAt: null,
        createdAt: now,
        updatedAt: now,
        agencyId: input.agencyId ?? null,
        createdById: input.createdById ?? null,
      };

      if (!recipient) {
        entry.status = QueueStatus.SKIPPED;
        entry.lastError =
          channel === 'email'
            ? 'Aucune adresse e-mail au dossier.'
            : 'Aucun téléphone exploitable au dossier.';
      } else if (!permitted) {
        entry.status = QueueStatus.SKIPPED;
        entry.lastError =
          channel === 'email'
            ? 'Le client a refusé les notifications par e-mail.'
            : 'Le client a refusé les notifications par SMS.';
      }

      await this.persist(entry);
      if (entry.status === QueueStatus.SKIPPED) result.skipped.push(entry);
      else result.created.push(entry);
    }

    return result;
  }

  /**
   * Traite les messages échus.
   *
   * Appelé après une action métier (création, réception…) **et** par le cron
   * Vercel : c'est ce second appel qui rattrape les pannes du fournisseur.
   */
  async run(
    options: {
      limit?: number;
      channel?: QueueChannel;
      /** Ignore les messages plus anciens : une nouvelle périmée ne part plus. */
      maxAgeHours?: number;
    } = {},
  ) {
    const limit = options.limit ?? 20;
    const now = new Date();
    const oldest = options.maxAgeHours ? now.getTime() - options.maxAgeHours * 3_600_000 : 0;

    const due = (await this.all())
      .filter((entry) => entry.createdAt.getTime() >= oldest)
      .filter(
        (entry) =>
          !options.channel || entry.channel === options.channel,
      )
      .filter(
        (entry) =>
          entry.status === QueueStatus.PENDING || entry.status === QueueStatus.RETRY,
      )
      .filter((entry) => !entry.nextAttemptAt || entry.nextAttemptAt <= now)
      .sort(
        (a, b) =>
          (a.nextAttemptAt?.getTime() ?? 0) - (b.nextAttemptAt?.getTime() ?? 0),
      )
      .slice(0, limit);

    const report = {
      processed: 0,
      sent: 0,
      failed: 0,
      scheduled: 0,
      skipped: 0,
      details: [] as { id: string; trackingNumber: string; channel: string; status: string }[],
    };

    for (const entry of due) {
      const outcome = await this.deliver(entry);
      report.processed += 1;

      if (outcome.status === 'SENT') report.sent += 1;
      else if (outcome.status === 'FAILED') report.failed += 1;
      else if (outcome.status === 'SKIPPED') report.skipped += 1;
      if (outcome.nextAttemptAt) report.scheduled += 1;

      report.details.push({
        id: entry.id,
        trackingNumber: entry.trackingNumber,
        channel: entry.channel,
        status: outcome.status,
      });
    }

    return report;
  }

  /** Traite un message : envoi réel, mise à jour du statut, planification. */
  private async deliver(
    entry: QueueEntry,
  ): Promise<{ status: QueueStatus; nextAttemptAt?: Date | null }> {
    await this.patch(entry.id, {
      status: QueueStatus.SENDING,
      attempts: entry.attempts + 1,
      updatedAt: new Date(),
    });

    const outcome: DeliveryOutcome =
      entry.channel === 'email'
        ? await this.sendEmail(entry)
        : await this.sendSms(entry);

    const attempts = entry.attempts + 1;
    const now = new Date();

    if (outcome.status === 'sent') {
      await this.patch(entry.id, {
        status: QueueStatus.SENT,
        provider: outcome.provider,
        providerStatus: 'sent',
        lastError: null,
        sentAt: now,
        updatedAt: now,
      });
      return { status: QueueStatus.SENT };
    }

    if (outcome.status === 'skipped') {
      // Transport non configuré : ce n'est pas une panne, mais ce n'est pas un
      // envoi non plus. On ne prétend jamais « envoyé ».
      await this.patch(entry.id, {
        status: QueueStatus.SKIPPED,
        provider: outcome.provider,
        providerStatus: 'skipped',
        lastError: outcome.error ?? 'Transport non configuré.',
        updatedAt: now,
      });
      return { status: QueueStatus.SKIPPED };
    }

    const exhausted = attempts >= entry.maxAttempts;
    const nextAttemptAt = exhausted ? null : new Date(now.getTime() + retryDelay(attempts));

    await this.patch(entry.id, {
      status: exhausted ? QueueStatus.FAILED : QueueStatus.RETRY,
      provider: outcome.provider,
      providerStatus: 'failed',
      lastError: outcome.error ?? 'Échec inconnu du fournisseur.',
      nextAttemptAt,
      updatedAt: now,
    });

    return { status: exhausted ? QueueStatus.FAILED : QueueStatus.RETRY, nextAttemptAt };
  }

  private async sendEmail(entry: QueueEntry): Promise<DeliveryOutcome> {
    if (!entry.recipient) {
      return {
        channel: 'email',
        status: 'skipped',
        provider: 'aucun',
        reason: 'missing_transport',
      };
    }

    // Le corps texte est déjà rendu ; on recompose le HTML ici pour garder un
    // seul point d'envoi (et donc un seul endroit à corriger).
    const html = emailLayout({
      title: entry.subject ?? `Colis ${entry.trackingNumber}`,
      intro: (entry.body ?? '').split('\n').slice(2, 4).join(' ').trim(),
      rows: [
        { label: 'Numéro de suivi', value: entry.trackingNumber },
        { label: 'Événement', value: EVENT_TEMPLATES[entry.event]?.label ?? entry.event },
      ],
      trackingNumber: entry.trackingNumber,
      receiptUrl: publicTrackingUrl(entry.trackingNumber),
      withQr: true,
    });

    return this.mailer.send({
      to: entry.recipient,
      subject: entry.subject ?? `Colis ${entry.trackingNumber}`,
      text: entry.body ?? '',
      html,
    });
  }

  private async sendSms(entry: QueueEntry): Promise<DeliveryOutcome> {
    if (!entry.recipient) {
      return { channel: 'sms', status: 'skipped', provider: 'aucun' };
    }
    if (!(await this.sms.status()).enabled) {
      return {
        channel: 'sms',
        status: 'skipped',
        provider: 'aucun',
        error: 'SMS désactivés dans Réglages.',
      };
    }
    const result = await this.sms.send(entry.recipient, entry.body ?? '');
    return {
      channel: 'sms',
      status: result.status,
      provider: result.provider,
      error: result.error,
    };
  }

  /** Messages d'un colis (écran de supervision + fiche colis). */
  async listForShipment(shipmentId: string): Promise<QueueEntry[]> {
    const all = await this.all();
    return all
      .filter((entry) => entry.shipmentId === shipmentId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  /**
   * Vue paginée de la file (supervision).
   *
   * `scope` limite la vue aux colis d'une liste d'identifiants : la file
   * contient les messages de **tous** les bureaux, et l'écran d'administration
   * la montrait entière à un agent. Un `null` explicite garde la vue complète
   * (appels internes, cron).
   */
  async list(options: {
    status?: string;
    shipmentId?: string;
    scope?: string[] | null;
    page?: number;
    pageSize?: number;
  }) {
    const page = options.page ?? 1;
    const pageSize = options.pageSize ?? 25;

    let items = await this.all();
    if (options.scope) {
      const allowed = new Set(options.scope);
      items = items.filter((entry) => allowed.has(entry.shipmentId));
    }
    if (options.status) items = items.filter((entry) => entry.status === options.status);
    if (options.shipmentId) {
      items = items.filter((entry) => entry.shipmentId === options.shipmentId);
    }

    items.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

    const total = items.length;
    const start = (page - 1) * pageSize;

    return {
      data: items.slice(start, start + pageSize),
      meta: {
        total,
        page,
        pageSize,
        pageCount: Math.max(1, Math.ceil(total / pageSize)),
      },
      counts: Object.values(QueueStatus).reduce(
        (acc, statusKey) => {
          acc[statusKey] = items.filter((entry) => entry.status === statusKey).length;
          return acc;
        },
        {} as Record<string, number>,
      ),
    };
  }

  /** Relance manuelle d'un message en échec (décision d'un responsable). */
  async retry(id: string): Promise<QueueEntry> {
    const entry = (await this.all()).find((item) => item.id === id);
    if (!entry) throw new NotFoundException(`Message ${id} introuvable`);

    await this.patch(id, {
      status: QueueStatus.PENDING,
      attempts: 0,
      nextAttemptAt: new Date(),
      lastError: null,
      updatedAt: new Date(),
    });

    await this.run({ limit: 50 });
    return { ...entry, status: QueueStatus.PENDING, attempts: 0 };
  }

  // -------------------------------------------------------------------------
  // Accès aux données (Firestore ou démonstration)
  // -------------------------------------------------------------------------

  private async all(): Promise<QueueEntry[]> {
    if (isDemoMode()) return [...this.demoQueue];
    const rows = await readAll<QueueEntry & Record<string, unknown>>(
      this.db,
      COLLECTIONS.notificationQueue,
    );
    return rows.map((row) => this.normalize(row));
  }

  private async findByIdempotencyKey(key: string): Promise<QueueEntry | null> {
    const all = await this.all();
    return all.find((entry) => entry.idempotencyKey === key) ?? null;
  }

  private normalize(row: QueueEntry & Record<string, unknown>): QueueEntry {
    const plain = toPlain<QueueEntry>(row);
    return {
      ...plain,
      id: row.id,
      nextAttemptAt: plain.nextAttemptAt ? new Date(plain.nextAttemptAt) : null,
      sentAt: plain.sentAt ? new Date(plain.sentAt) : null,
      createdAt: new Date(plain.createdAt),
      updatedAt: new Date(plain.updatedAt),
    };
  }

  private async persist(entry: QueueEntry): Promise<void> {
    if (isDemoMode()) {
      this.demoQueue.push(entry);
      return;
    }
    await this.db
      .collection(COLLECTIONS.notificationQueue)
      .doc(entry.id)
      .set(toPlain(entry) as Record<string, unknown>, { merge: true });
  }

  private async patch(id: string, patch: Record<string, unknown>): Promise<void> {
    if (isDemoMode()) {
      const entry = this.demoQueue.find((item) => item.id === id);
      if (entry) Object.assign(entry, patch);
      return;
    }
    try {
      await this.db
        .collection(COLLECTIONS.notificationQueue)
        .doc(id)
        .set(toPlain(patch) as Record<string, unknown>, { merge: true });
    } catch (error) {
      // La supervision ne doit jamais faire échouer l'envoi lui-même.
      this.logger.warn(
        `File de notifications : mise à jour de ${id} impossible (${
          error instanceof Error ? error.message : String(error)
        })`,
      );
    }
  }

  /**
   * Message de vérification pour un colis existant.
   *
   * Volontairement marqué « test » dans la clé d'idempotence : rejouer la
   * vérification ne bloque pas le message réel du même événement.
   */
  async testMessage(trackingNumber: string, event: string) {
    if (!hasEventTemplate(event)) {
      throw new NotFoundException(`Événement de notification inconnu : ${event}`);
    }

    const shipment = await this.findShipmentByTracking(trackingNumber);
    if (!shipment) {
      throw new NotFoundException(`Aucune expédition avec le numéro ${trackingNumber}`);
    }

    const recipient = shipment.recipient;
    if (!recipient?.phone) {
      throw new NotFoundException(
        'Ce colis n’a pas de destinataire joignable : renseignez son téléphone.',
      );
    }

    const result = await this.enqueue({
      shipment: this.messageFor(shipment),
      contact: {
        fullName: recipient.fullName ?? 'Client',
        email: recipient.email ?? null,
        phone: recipient.phone,
      },
      event,
    });

    const report = result.created.length > 0 ? await this.run({ limit: 5 }) : null;
    return { enqueued: result, report };
  }

  private async findShipmentByTracking(
    trackingNumber: string,
  ): Promise<Record<string, any> | null> {
    const needle = trackingNumber.trim().toUpperCase();
    if (isDemoMode()) {
      const { demoDb } = await import('../common/demo-store.js');
      const record = demoDb().shipments.find(
        (shipment) => shipment.trackingNumber.toUpperCase() === needle,
      );
      if (!record) return null;
      const customer = demoDb().customers.find((item) => item.id === record.recipientId);
      return {
        ...record,
        recipient: {
          fullName: customer?.fullName ?? 'Client',
          email: customer?.email ?? null,
          phone: customer?.phone ?? '',
        },
      };
    }

    const all = await readAll<Record<string, any>>(this.db, COLLECTIONS.shipments);
    return (
      all.find(
        (shipment) =>
          String(shipment.trackingNumber ?? '').toUpperCase() === needle,
      ) ?? null
    );
  }

  private messageFor(shipment: Record<string, any>): EventShipment {
    return {
      id: shipment.id,
      trackingNumber: shipment.trackingNumber,
      status: shipment.status,
      priority: shipment.priority ?? 'STANDARD',
      description: shipment.description ?? null,
      price: shipment.price ?? null,
      currency: shipment.currency ?? 'USD',
      paymentStatus: shipment.paymentStatus ?? 'UNPAID',
      quantity: shipment.quantity ?? 1,
      expectedAt: shipment.expectedAt ? new Date(shipment.expectedAt) : null,
      createdAt: new Date(shipment.createdAt),
      originCity: shipment.originCity ?? null,
      destinationCity: shipment.destinationCity ?? null,
      recipientName: shipment.recipient?.fullName ?? 'Client',
      recipientPhone: shipment.recipient?.phone ?? '',
      senderName: '—',
      transportMode: shipment.transportMode ?? null,
    };
  }

  /** Lecture d'un message (tests et écran de détail). */
  async findOne(id: string): Promise<QueueEntry | null> {
    if (isDemoMode()) {
      return this.demoQueue.find((entry) => entry.id === id) ?? null;
    }
    const row = await readOne<QueueEntry & Record<string, unknown>>(
      this.db,
      COLLECTIONS.notificationQueue,
      id,
    );
    return row ? this.normalize(row) : null;
  }
}
