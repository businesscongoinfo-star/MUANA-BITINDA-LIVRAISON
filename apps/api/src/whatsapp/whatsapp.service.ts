import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { FirestoreService } from '../firebase/firestore.service.js';
import { COLLECTIONS, toPlain } from '../firebase/firestore.helpers.js';
import { newId, readAll, readOne } from '../firebase/firestore.utils.js';
import { isDemoMode } from '../common/demo-data.js';
import {
  WhatsappSettingsService,
  type WhatsappSettings,
} from './whatsapp-settings.service.js';
import { WhatsappClient } from './whatsapp-client.service.js';
import {
  WHATSAPP_TEMPLATES,
  WhatsappStatus,
  consentKeyword,
  hasWhatsappTemplate,
  manualDefaultBody,
  normalizeWhatsappNumber,
  sameWhatsappNumber,
  validWhatsappText,
  type WhatsappContact,
  type WhatsappShipment,
} from './whatsapp.js';

/**
 * Messages WhatsApp : envoi automatique, envoi manuel, suivi de distribution.
 *
 * Deux chemins, un seul journal (point 5 du cahier des charges) :
 *  - **automatique** : un événement métier (réception, départ, retrait…) met
 *    en file un message, si le canal est ouvert pour l'agence et l'événement ;
 *  - **manuel** : un agent relit le texte proposé à partir du dossier, puis
 *    confirme. Rien à ressaisir : nom, numéro, suivi, statut, trajet et bureau
 *    viennent du colis.
 *
 * Dans les deux cas, la ligne est écrite avant l'envoi : si le fournisseur
 * tombe, l'échec reste visible et rejouable. Et un message n'est annoncé
 * « distribué » que lorsque Meta l'a confirmé par webhook.
 */

/** Une ligne du centre de notifications WhatsApp. */
export type WhatsappMessage = {
  id: string;
  /** `colis + événement + canal` : deux fois la même clé = un seul message. */
  dedupeKey: string;
  shipmentId: string;
  trackingNumber: string;
  /** Événement métier ; `MANUAL` pour un envoi décidé par un agent. */
  event: string;
  mode: 'AUTOMATIC' | 'MANUAL';
  status: WhatsappStatus;
  /** Numéro normalisé (E.164) réellement utilisé. */
  recipient: string | null;
  recipientName: string | null;
  /** Nom du client, pour le centre de notifications. */
  customerId: string | null;
  body: string;
  /** Modèle utilisé, quand le message part en `template`. */
  templateName: string | null;
  language: string | null;
  /** `template` ou `text` : un modèle n'est pas un texte libre. */
  messageType: 'template' | 'text';
  attempts: number;
  maxAttempts: number;
  nextAttemptAt: Date | null;
  lastError: string | null;
  provider: string | null;
  providerMessageId: string | null;
  providerStatus: string | null;
  /** Accepté par Meta (pas encore distribué). */
  acceptedAt: Date | null;
  deliveredAt: Date | null;
  readAt: Date | null;
  /** Bureau expéditeur et employé responsable (traçabilité). */
  agencyId: string | null;
  agencyName: string | null;
  createdById: string | null;
  createdByName: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export type WhatsappActor = {
  memberId?: string | null;
  fullName?: string | null;
  agencyId?: string | null;
  role?: string | null;
};

/** Contexte du dossier : tout ce qui alimente le message. */
export type WhatsappContext = {
  shipment: WhatsappShipment;
  customerId?: string | null;
  prefs?: { whatsapp?: boolean; email?: boolean; sms?: boolean } | null;
  /** Dernier message entrant du client (fenêtre de 24 h). */
  lastInboundAt?: Date | null;
  body?: string;
  event?: string;
  agencyId?: string | null;
  agencyName?: string | null;
  actor?: WhatsappActor | null;
  /** Envoi manuel : texte relu par l'agent. */
  manual?: boolean;
};

export type WhatsappEnqueueResult = {
  message: WhatsappMessage | null;
  duplicate: boolean;
  skippedReason: string | null;
};

const MAX_ATTEMPTS = 4;
/** Délais de nouvelle tentative : 5 min, 15 min, 1 h. */
const RETRY_MINUTES = [5, 15, 60, 180];
/** Fenêtre WhatsApp pendant laquelle un texte libre est autorisé. */
const SESSION_HOURS = 24;

@Injectable()
export class WhatsappService {
  private readonly logger = new Logger('WhatsappService');
  /** Mémoire du mode démonstration (pas de Firestore). */
  private demoMessages: WhatsappMessage[] = [];
  /** Dernier message entrant par numéro (fenêtre de 24 h en démonstration). */
  private demoInbound = new Map<string, Date>();

  constructor(
    private readonly firestore: FirestoreService,
    private readonly settings: WhatsappSettingsService,
    private readonly client: WhatsappClient,
  ) {}

  private get db() {
    return this.firestore.client;
  }

  // -------------------------------------------------------------------------
  // Envoi automatique (point 3)
  // -------------------------------------------------------------------------

  /**
   * Inscrit un événement en file.
   *
   * Ne lève jamais pour un cas « normal » (numéro absent, consentement refusé,
   * modèle non configuré) : la ligne est écrite en `SKIPPED` avec la raison,
   * pour répondre à « pourquoi le client n'a rien reçu ? ».
   */
  async enqueueAutomatic(
    context: WhatsappContext,
  ): Promise<WhatsappEnqueueResult> {
    const event = context.event ?? '';
    if (!hasWhatsappTemplate(event)) {
      return {
        message: null,
        duplicate: false,
        skippedReason: `Événement WhatsApp inconnu : ${event}`,
      };
    }

    const settings = await this.settings.read();
    if (
      !this.settings.isAutomaticFor(settings, event, context.agencyId ?? null)
    ) {
      // Canal éteint, agence exclue ou événement décoché : on n'écrit rien.
      // Une ligne `SKIPPED` par message refusé encombrerait le centre pour
      // des raisons qui relèvent du réglage, pas du dossier.
      return {
        message: null,
        duplicate: false,
        skippedReason: 'automatique désactivé',
      };
    }

    return this.record(context, event, 'AUTOMATIC', settings);
  }

  // -------------------------------------------------------------------------
  // Envoi manuel (point 2)
  // -------------------------------------------------------------------------

  /**
   * Prépare le message manuel **sans rien envoyer** : c'est l'aperçu que
   * l'agent relit avant de confirmer.
   */
  async preview(context: WhatsappContext) {
    const settings = await this.settings.read();
    const contact = await this.contactOf(context);
    const number = normalizeWhatsappNumber(contact.phone);
    const template = context.event
      ? WHATSAPP_TEMPLATES[context.event]
      : undefined;

    const body =
      context.body?.trim() ||
      (template
        ? template.body(context.shipment, contact)
        : manualDefaultBody(context.shipment, contact));

    return {
      recipient: number,
      recipientName: contact.fullName,
      /** Le numéro a-t-il été accepté par la normalisation ? */
      valid: Boolean(number),
      body,
      /** Texte libre autorisé (fenêtre de 24 h) ou modèle requis. */
      requiresTemplate: !this.withinSession(await this.lastInboundOf(context)),
      templateName: settings.templateName,
      language: settings.language,
      manualEnabled: settings.manualEnabled,
      whatsappEnabled: this.settings.isEnabledFor(
        settings,
        context.agencyId ?? null,
      ),
      consent: await this.consentOf(context),
      maxLength: 4096,
    };
  }

  /** Confirme et envoie un message manuel. */
  async sendManual(
    context: WhatsappContext & { body?: string },
  ): Promise<WhatsappEnqueueResult> {
    const settings = await this.settings.read();

    if (!settings.manualEnabled) {
      throw new BadRequestException(
        'L’envoi manuel WhatsApp est désactivé dans les paramètres.',
      );
    }
    if (!this.settings.isEnabledFor(settings, context.agencyId ?? null)) {
      throw new BadRequestException(
        'WhatsApp n’est pas activé pour cette agence.',
      );
    }

    // Un texte explicitement fourni mais vide (espaces, retours ligne) est une
    // erreur de saisie : on refuse plutôt que d'envoyer le modèle à la place
    // de ce que l'agent croit avoir écrit.
    if (context.body !== undefined && !context.body.trim()) {
      throw new BadRequestException(
        'Le message est vide : saisissez un texte ou laissez le texte proposé.',
      );
    }

    const body = context.body?.trim();
    if (body && !validWhatsappText(body)) {
      throw new BadRequestException(
        'Le message doit contenir du texte et rester sous 4 096 caractères.',
      );
    }

    const event =
      context.event && hasWhatsappTemplate(context.event)
        ? context.event
        : 'MANUAL';

    return this.record(
      { ...context, body, manual: true },
      event,
      'MANUAL',
      settings,
    );
  }

  // -------------------------------------------------------------------------
  // Écriture et envoi
  // -------------------------------------------------------------------------

  private async record(
    context: WhatsappContext,
    event: string,
    mode: 'AUTOMATIC' | 'MANUAL',
    settings: WhatsappSettings,
  ): Promise<WhatsappEnqueueResult> {
    const contact = await this.contactOf(context);
    const number = normalizeWhatsappNumber(contact.phone);
    const template = WHATSAPP_TEMPLATES[event];

    const body =
      context.body?.trim() ||
      (template
        ? template.body(context.shipment, contact)
        : manualDefaultBody(context.shipment, contact));

    // Texte libre hors fenêtre de 24 h : Meta le refuserait. On préfère un
    // modèle approuvé, et à défaut un refus expliqué.
    const withinSession = this.withinSession(await this.lastInboundOf(context));
    // Message écrit par un agent (texte personnalisé) : il ne peut pas être
    // remplacé par un modèle — le client lirait autre chose que ce qui a été
    // relu. Hors fenêtre de 24 h, WhatsApp refuse ce texte libre : on
    // l'explique au lieu de faire partir un modèle trompeur.
    const customText = mode === 'MANUAL' && Boolean(context.body?.trim());
    const useTemplate = customText
      ? false
      : Boolean(settings.templateName) || !withinSession;

    const dedupeKey =
      mode === 'AUTOMATIC'
        ? `${context.shipment.id}:${event}:whatsapp`
        : `${context.shipment.id}:${event}:${shortHash(body)}`;

    const existing = await this.findByDedupeKey(dedupeKey);
    if (existing) {
      return { message: existing, duplicate: true, skippedReason: null };
    }

    const now = new Date();
    const entry: WhatsappMessage = {
      id: newId(),
      dedupeKey,
      shipmentId: context.shipment.id,
      trackingNumber: context.shipment.trackingNumber,
      event,
      mode,
      status: WhatsappStatus.PENDING,
      recipient: number,
      recipientName: contact.fullName,
      customerId: context.customerId ?? null,
      body,
      templateName: useTemplate ? settings.templateName : null,
      language: settings.language,
      messageType: useTemplate && settings.templateName ? 'template' : 'text',
      attempts: 0,
      maxAttempts: MAX_ATTEMPTS,
      nextAttemptAt: now,
      lastError: null,
      provider: null,
      providerMessageId: null,
      providerStatus: null,
      acceptedAt: null,
      deliveredAt: null,
      readAt: null,
      agencyId: context.agencyId ?? null,
      agencyName: context.agencyName ?? context.shipment.officeName ?? null,
      createdById: context.actor?.memberId ?? null,
      createdByName: context.actor?.fullName ?? null,
      createdAt: now,
      updatedAt: now,
    };

    // Refus « propres » : on enregistre la raison, jamais un faux succès.
    const consent = await this.consentOf(context);
    if (!this.settings.isEnabledFor(settings, context.agencyId ?? null)) {
      entry.status = WhatsappStatus.SKIPPED;
      entry.lastError = 'WhatsApp n’est pas activé pour cette agence.';
    } else if (!number) {
      entry.status = WhatsappStatus.SKIPPED;
      entry.lastError =
        'Aucun numéro WhatsApp exploitable au dossier (numéro absent ou invalide).';
    } else if (!consent) {
      entry.status = WhatsappStatus.SKIPPED;
      entry.lastError =
        'Le client a refusé les notifications WhatsApp (ou s’est désinscrit par « STOP »).';
    } else if (customText && !withinSession) {
      entry.status = WhatsappStatus.SKIPPED;
      entry.lastError =
        'Hors fenêtre de 24 h : WhatsApp n’autorise un texte libre que si le client a écrit récemment. Envoyez le modèle approuvé (sans texte personnalisé) ou attendez une réponse du client.';
    } else if (useTemplate && !settings.templateName) {
      // Hors fenêtre de 24 h et aucun modèle : Meta refuserait. On ne brûle pas
      // une tentative ; la ligne reste en échec explicite, relançable après
      // configuration du modèle.
      entry.status = WhatsappStatus.FAILED;
      entry.nextAttemptAt = null;
      entry.lastError =
        'Modèle WhatsApp non configuré : un message automatique hors fenêtre de 24 h doit utiliser un modèle approuvé (Paramètres WhatsApp).';
    }

    await this.persist(entry);

    if (entry.status !== WhatsappStatus.PENDING) {
      return {
        message: entry,
        duplicate: false,
        skippedReason: entry.lastError,
      };
    }

    // Envoi immédiat : le client reçoit le message dans la seconde. Les
    // échecs fournisseur restent en file pour le cron.
    await this.deliver(entry);
    return {
      message: (await this.find(entry.id)) ?? entry,
      duplicate: false,
      skippedReason: null,
    };
  }

  /** Envoie réellement un message et met à jour son statut. */
  private async deliver(entry: WhatsappMessage): Promise<void> {
    const settings = await this.settings.read();
    const phoneNumberId = this.settings.phoneNumberId(settings);
    const template = WHATSAPP_TEMPLATES[entry.event];

    await this.patch(entry.id, {
      status: WhatsappStatus.SENDING,
      attempts: entry.attempts + 1,
      updatedAt: new Date(),
    });

    const payload =
      entry.messageType === 'template' && entry.templateName
        ? {
            kind: 'template' as const,
            to: entry.recipient!,
            templateName: entry.templateName,
            language: entry.language ?? settings.language,
            parameters: template
              ? template.parameters(await this.shipmentOf(entry.shipmentId), {
                  fullName: entry.recipientName ?? 'Client',
                  phone: entry.recipient ?? '',
                })
              : [entry.recipientName ?? 'Client', entry.trackingNumber],
          }
        : { kind: 'text' as const, to: entry.recipient!, body: entry.body };

    const outcome = await this.client.send(payload, phoneNumberId);
    const now = new Date();

    if (outcome.status === 'accepted') {
      await this.patch(entry.id, {
        status: WhatsappStatus.ACCEPTED,
        provider: outcome.provider,
        providerMessageId: outcome.providerMessageId,
        providerStatus: outcome.providerStatus,
        acceptedAt: now,
        lastError: null,
        nextAttemptAt: null,
        updatedAt: now,
      });
      return;
    }

    if (outcome.status === 'skipped') {
      // Transport non configuré : ce n'est pas « envoyé ». On garde la ligne
      // relançable pour le jour où le compte sera branché.
      await this.patch(entry.id, {
        status: WhatsappStatus.FAILED,
        provider: outcome.provider,
        providerStatus: 'not-configured',
        lastError: outcome.error,
        nextAttemptAt: null,
        updatedAt: now,
      });
      return;
    }

    const attempts = entry.attempts + 1;
    const exhausted = attempts >= entry.maxAttempts;
    await this.patch(entry.id, {
      status: exhausted ? WhatsappStatus.FAILED : WhatsappStatus.RETRY,
      provider: outcome.provider,
      providerStatus: 'failed',
      lastError: outcome.error,
      nextAttemptAt: exhausted
        ? null
        : new Date(now.getTime() + (RETRY_MINUTES[attempts] ?? 180) * 60_000),
      updatedAt: now,
    });
  }

  /** Traite les messages échus (cron Vercel, ou bouton « Traiter la file »). */
  async run(options: { limit?: number; shipmentId?: string } = {}) {
    const limit = options.limit ?? 20;
    const now = new Date();

    const due = (await this.all())
      .filter(
        (entry) =>
          !options.shipmentId || entry.shipmentId === options.shipmentId,
      )
      .filter(
        (entry) =>
          entry.status === WhatsappStatus.PENDING ||
          entry.status === WhatsappStatus.RETRY,
      )
      .filter((entry) => !entry.nextAttemptAt || entry.nextAttemptAt <= now)
      .sort(
        (a, b) =>
          (a.nextAttemptAt?.getTime() ?? 0) - (b.nextAttemptAt?.getTime() ?? 0),
      )
      .slice(0, limit);

    const report = { processed: 0, accepted: 0, failed: 0, retrying: 0 };

    for (const entry of due) {
      await this.deliver(entry);
      const after = await this.find(entry.id);
      report.processed += 1;
      if (after?.status === WhatsappStatus.ACCEPTED) report.accepted += 1;
      else if (after?.status === WhatsappStatus.RETRY) report.retrying += 1;
      else report.failed += 1;
    }

    return report;
  }

  /** Relance manuelle d'un message en échec (« Réessayer l'envoi »). */
  async retry(id: string): Promise<WhatsappMessage> {
    const entry = await this.find(id);
    if (!entry)
      throw new NotFoundException(`Message WhatsApp ${id} introuvable`);

    // Relancer un message refusé pour cause de consentement serait une
    // violation : on l'explique au lieu de réessayer silencieusement.
    if (entry.status === WhatsappStatus.SKIPPED) {
      throw new ConflictException(
        `Ce message n’a pas été envoyé volontairement : ${entry.lastError ?? 'raison non enregistrée'}. Corrigez la cause (numéro, consentement, réglages) avant de relancer.`,
      );
    }

    await this.patch(id, {
      status: WhatsappStatus.PENDING,
      attempts: 0,
      nextAttemptAt: new Date(),
      lastError: null,
      updatedAt: new Date(),
    });

    await this.run({ limit: 10, shipmentId: entry.shipmentId });
    return (await this.find(id)) ?? entry;
  }

  // -------------------------------------------------------------------------
  // Webhook Meta (point 6)
  // -------------------------------------------------------------------------

  /**
   * Applique un statut rapporté par Meta.
   *
   * C'est **le seul** endroit qui écrit « distribué » ou « lu » : accepter un
   * message n'est pas le livrer, et l'écran ne doit jamais laisser croire le
   * contraire (point 7).
   */
  async applyProviderStatus(input: {
    providerMessageId: string;
    status: string;
    error?: string | null;
    timestamp?: Date | null;
  }): Promise<WhatsappMessage | null> {
    const entry = (await this.all()).find(
      (item) => item.providerMessageId === input.providerMessageId,
    );
    if (!entry) {
      // Message inconnu (envoyé avant l'installation du suivi) : on ignore.
      this.logger.warn(
        `Webhook WhatsApp : message inconnu ${input.providerMessageId}`,
      );
      return null;
    }

    const at = input.timestamp ?? new Date();
    const map: Record<string, Partial<WhatsappMessage>> = {
      accepted: {
        status: WhatsappStatus.ACCEPTED,
        acceptedAt: entry.acceptedAt ?? at,
      },
      sent: {
        status: WhatsappStatus.ACCEPTED,
        acceptedAt: entry.acceptedAt ?? at,
      },
      delivered: { status: WhatsappStatus.DELIVERED, deliveredAt: at },
      read: {
        status: WhatsappStatus.READ,
        deliveredAt: entry.deliveredAt ?? at,
        readAt: at,
      },
      failed: {
        status: WhatsappStatus.FAILED,
        lastError:
          input.error ?? 'Refus de distribution rapporté par WhatsApp.',
        nextAttemptAt: null,
      },
    };

    const patch = map[input.status];
    if (!patch) return entry;

    // Un `delivered` arrivé après un `read` ne doit pas faire reculer le statut.
    const rank: Record<string, number> = {
      PENDING: 0,
      SENDING: 1,
      ACCEPTED: 2,
      DELIVERED: 3,
      READ: 4,
    };
    if (
      patch.status !== WhatsappStatus.FAILED &&
      (rank[patch.status ?? ''] ?? 0) < (rank[entry.status] ?? 0)
    ) {
      return entry;
    }

    await this.patch(entry.id, {
      ...patch,
      providerStatus: input.status,
      updatedAt: new Date(),
    });
    return this.find(entry.id);
  }

  /** Message entrant : consentement (STOP/START) et fenêtre de 24 h. */
  async applyInbound(input: {
    from: string;
    text: string | null;
    providerMessageId?: string | null;
    at?: Date | null;
  }) {
    const number = normalizeWhatsappNumber(input.from);
    if (!number) return { handled: false as const };

    const at = input.at ?? new Date();
    if (isDemoMode()) this.demoInbound.set(number, at);

    const keyword = input.text ? consentKeyword(input.text) : null;
    let consentUpdated: boolean | null = null;

    if (keyword) {
      consentUpdated = keyword === 'opt_in';
      await this.setConsent(number, consentUpdated, at);
    } else {
      // Un message ordinaire ouvre aussi la fenêtre de 24 h : c'est même le cas
      // le plus fréquent (« où est mon colis ? »).
      await this.touchInbound(number, at);
    }

    if (input.providerMessageId) {
      // Accusé de lecture : courtois, jamais bloquant.
      const settings = await this.settings.read();
      await this.client.markRead(
        input.providerMessageId,
        this.settings.phoneNumberId(settings),
      );
    }

    return { handled: true as const, number, keyword, consentUpdated };
  }

  /** Le client a-t-il accepté WhatsApp ? (opt-out explicite ou préférence) */
  async consentOf(context: WhatsappContext): Promise<boolean> {
    if (context.prefs && context.prefs.whatsapp === false) return false;

    const customer = context.customerId
      ? await this.customerOf(context.customerId)
      : null;
    if (!customer) return true;
    if (customer.whatsappOptOut === true) return false;
    if (customer.notificationPrefs?.whatsapp === false) return false;
    return true;
  }

  /** Parcourt les préférences WhatsApp (point 8 : gérer les préférences). */
  async setConsentByCustomer(customerId: string, allowed: boolean) {
    if (isDemoMode()) {
      const { demoDb } = await import('../common/demo-store.js');
      const customer = demoDb().customers.find((row) => row.id === customerId);
      if (!customer)
        throw new NotFoundException(`Client ${customerId} introuvable`);
      const record = customer as unknown as Record<string, unknown>;
      record.notificationPrefs = {
        ...((record.notificationPrefs as Record<string, unknown>) ?? {}),
        whatsapp: allowed,
      };
      record.whatsappOptOut = !allowed;
      record.updatedAt = new Date();
      return { customerId, whatsapp: allowed };
    }

    const existing = await readOne<{
      notificationPrefs?: Record<string, unknown>;
    }>(this.db, COLLECTIONS.customers, customerId);
    if (!existing)
      throw new NotFoundException(`Client ${customerId} introuvable`);

    await this.db
      .collection(COLLECTIONS.customers)
      .doc(customerId)
      .set(
        {
          notificationPrefs: {
            ...(existing.notificationPrefs ?? {}),
            whatsapp: allowed,
          },
          whatsappOptOut: !allowed,
          updatedAt: new Date(),
        },
        { merge: true },
      );
    return { customerId, whatsapp: allowed };
  }

  /** Enregistre un message entrant qui n'est ni « STOP » ni « START ». */
  private async touchInbound(number: string, at: Date): Promise<void> {
    if (isDemoMode()) {
      const { demoDb } = await import('../common/demo-store.js');
      for (const customer of demoDb().customers) {
        if (
          !sameWhatsappNumber(normalizeWhatsappNumber(customer.phone), number)
        ) {
          continue;
        }
        const record = customer as unknown as Record<string, unknown>;
        record.whatsappLastInboundAt = at;
        record.updatedAt = at;
      }
      return;
    }

    const customers = await readAll<{ id: string; phone: string }>(
      this.db,
      COLLECTIONS.customers,
    );
    for (const customer of customers) {
      if (!sameWhatsappNumber(normalizeWhatsappNumber(customer.phone), number))
        continue;
      await this.db
        .collection(COLLECTIONS.customers)
        .doc(customer.id)
        .set({ whatsappLastInboundAt: at, updatedAt: at }, { merge: true });
    }
  }

  private async setConsent(number: string, allowed: boolean, at: Date) {
    if (isDemoMode()) {
      const { demoDb } = await import('../common/demo-store.js');
      for (const customer of demoDb().customers) {
        if (
          !sameWhatsappNumber(normalizeWhatsappNumber(customer.phone), number)
        ) {
          continue;
        }
        const record = customer as unknown as Record<string, unknown>;
        record.notificationPrefs = {
          ...((record.notificationPrefs as Record<string, unknown>) ?? {}),
          whatsapp: allowed,
        };
        record.whatsappOptOut = !allowed;
        record.whatsappLastInboundAt = at;
        record.updatedAt = at;
      }
      return;
    }

    const customers = await readAll<{
      phone: string;
      notificationPrefs?: Record<string, unknown>;
    }>(this.db, COLLECTIONS.customers);
    for (const customer of customers) {
      if (!sameWhatsappNumber(normalizeWhatsappNumber(customer.phone), number))
        continue;
      await this.db
        .collection(COLLECTIONS.customers)
        .doc(customer.id)
        .set(
          {
            notificationPrefs: {
              ...(customer.notificationPrefs ?? {}),
              whatsapp: allowed,
            },
            whatsappOptOut: !allowed,
            whatsappLastInboundAt: at,
            updatedAt: at,
          },
          { merge: true },
        );
    }
  }

  // -------------------------------------------------------------------------
  // Lecture (centre de notifications, fiche colis, statistiques)
  // -------------------------------------------------------------------------

  async list(options: {
    status?: string;
    shipmentId?: string;
    agencyId?: string;
    event?: string;
    mode?: string;
    search?: string;
    page?: number;
    pageSize?: number;
    /** Périmètre : un responsable ne voit que les messages de ses bureaux. */
    allowedAgencyIds?: string[] | null;
  }) {
    const page = options.page ?? 1;
    const pageSize = options.pageSize ?? 25;

    let items = await this.all();
    if (options.status)
      items = items.filter((item) => item.status === options.status);
    if (options.shipmentId) {
      items = items.filter((item) => item.shipmentId === options.shipmentId);
    }
    if (options.agencyId)
      items = items.filter((item) => item.agencyId === options.agencyId);
    if (options.event)
      items = items.filter((item) => item.event === options.event);
    if (options.mode)
      items = items.filter((item) => item.mode === options.mode);
    if (options.allowedAgencyIds) {
      const allowed = new Set(options.allowedAgencyIds);
      // Les messages sans agence (envoi système) restent visibles : ils
      // concernent le réseau entier, pas un bureau.
      items = items.filter(
        (item) => !item.agencyId || allowed.has(item.agencyId),
      );
    }
    if (options.search) {
      const needle = options.search.trim().toLowerCase();
      items = items.filter((item) =>
        [item.trackingNumber, item.recipientName, item.recipient, item.body]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(needle)),
      );
    }

    items.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

    const start = (page - 1) * pageSize;
    return {
      data: items.slice(start, start + pageSize),
      meta: {
        total: items.length,
        page,
        pageSize,
        pageCount: Math.max(1, Math.ceil(items.length / pageSize)),
      },
      counts: Object.values(WhatsappStatus).reduce(
        (acc, key) => {
          acc[key] = items.filter((item) => item.status === key).length;
          return acc;
        },
        {} as Record<string, number>,
      ),
    };
  }

  /** Messages d'un dossier (fiche colis). */
  async listForShipment(shipmentId: string): Promise<WhatsappMessage[]> {
    return (await this.all())
      .filter((item) => item.shipmentId === shipmentId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  /**
   * Tableau de bord des trois canaux (point 9).
   *
   * On répond « quel canal a fonctionné ? » pour un colis, avec le dernier
   * statut de chacun — WhatsApp, SMS, e-mail — dans un même objet.
   */
  async channelSummary(
    shipmentId: string,
    channels: {
      email?: string | null;
      sms?: string | null;
    },
  ) {
    const messages = await this.listForShipment(shipmentId);
    const latest = messages[0] ?? null;

    const rank: Record<string, number> = {
      PENDING: 0,
      SENDING: 1,
      ACCEPTED: 2,
      SENT: 2,
      DELIVERED: 3,
      READ: 4,
      RETRY: 1,
      FAILED: 1,
      SKIPPED: 1,
    };

    const summarize = (status: string | null | undefined) => ({
      status: status ?? null,
      ok: status === 'DELIVERED' || status === 'READ' || status === 'SENT',
      rank: rank[status ?? ''] ?? 0,
    });

    return {
      whatsapp: {
        ...summarize(latest?.status ?? null),
        recipient: latest?.recipient ?? null,
        lastAt: latest?.createdAt ?? null,
        messageId: latest?.id ?? null,
      },
      sms: summarize(channels.sms ?? null),
      email: summarize(channels.email ?? null),
    };
  }

  /** Statistiques du Super Administrateur (point 8). */
  async stats(options: { since?: Date | null; agencyId?: string | null } = {}) {
    const since = options.since ?? null;
    let items = await this.all();
    if (since) items = items.filter((item) => item.createdAt >= since);
    if (options.agencyId) {
      items = items.filter((item) => item.agencyId === options.agencyId);
    }

    const count = (predicate: (item: WhatsappMessage) => boolean) =>
      items.filter(predicate).length;

    const failures = items.filter(
      (item) => item.status === WhatsappStatus.FAILED,
    );

    const byEvent = Object.entries(
      items.reduce<Record<string, number>>((acc, item) => {
        acc[item.event] = (acc[item.event] ?? 0) + 1;
        return acc;
      }, {}),
    )
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([event, total]) => ({ event, total }));

    const byAgency = Object.entries(
      items.reduce<Record<string, number>>((acc, item) => {
        const key = item.agencyName ?? item.agencyId ?? 'Réseau';
        acc[key] = (acc[key] ?? 0) + 1;
        return acc;
      }, {}),
    )
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([agency, total]) => ({ agency, total }));

    const delivered = count(
      (item) =>
        item.status === WhatsappStatus.DELIVERED ||
        item.status === WhatsappStatus.READ,
    );
    const accepted = count(
      (item) =>
        item.status === WhatsappStatus.ACCEPTED ||
        item.status === WhatsappStatus.READ,
    );

    return {
      total: items.length,
      automatic: count((item) => item.mode === 'AUTOMATIC'),
      manual: count((item) => item.mode === 'MANUAL'),
      accepted,
      delivered,
      read: count((item) => item.status === WhatsappStatus.READ),
      failed: failures.length,
      retrying: count((item) => item.status === WhatsappStatus.RETRY),
      skipped: count((item) => item.status === WhatsappStatus.SKIPPED),
      pending: count((item) => item.status === WhatsappStatus.PENDING),
      /** Taux de distribution réel (accusé Meta), pas le taux d'acceptation. */
      deliveryRate:
        items.length === 0 ? 0 : Math.round((delivered / items.length) * 100),
      byEvent,
      byAgency,
      recentFailures: failures
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .slice(0, 10)
        .map((item) => ({
          id: item.id,
          trackingNumber: item.trackingNumber,
          recipientName: item.recipientName,
          event: item.event,
          error: item.lastError,
          createdAt: item.createdAt,
        })),
    };
  }

  async find(id: string): Promise<WhatsappMessage | null> {
    if (isDemoMode()) {
      return this.demoMessages.find((item) => item.id === id) ?? null;
    }
    const row = await readOne<WhatsappMessage & Record<string, unknown>>(
      this.db,
      COLLECTIONS.whatsappMessages,
      id,
    );
    return row ? this.normalize(row) : null;
  }

  // -------------------------------------------------------------------------
  // Accès aux données
  // -------------------------------------------------------------------------

  private async all(): Promise<WhatsappMessage[]> {
    if (isDemoMode()) return [...this.demoMessages];
    const rows = await readAll<WhatsappMessage & Record<string, unknown>>(
      this.db,
      COLLECTIONS.whatsappMessages,
    );
    return rows.map((row) => this.normalize(row));
  }

  private normalize(
    row: WhatsappMessage & Record<string, unknown>,
  ): WhatsappMessage {
    const plain = toPlain<WhatsappMessage>(row);
    return {
      ...plain,
      id: row.id,
      nextAttemptAt: plain.nextAttemptAt ? new Date(plain.nextAttemptAt) : null,
      acceptedAt: plain.acceptedAt ? new Date(plain.acceptedAt) : null,
      deliveredAt: plain.deliveredAt ? new Date(plain.deliveredAt) : null,
      readAt: plain.readAt ? new Date(plain.readAt) : null,
      createdAt: new Date(plain.createdAt),
      updatedAt: new Date(plain.updatedAt),
    };
  }

  private async persist(entry: WhatsappMessage): Promise<void> {
    if (isDemoMode()) {
      this.demoMessages.push(entry);
      return;
    }
    await this.db
      .collection(COLLECTIONS.whatsappMessages)
      .doc(entry.id)
      .set(toPlain(entry) as Record<string, unknown>, { merge: true });
  }

  private async patch(
    id: string,
    patch: Record<string, unknown>,
  ): Promise<void> {
    if (isDemoMode()) {
      const entry = this.demoMessages.find((item) => item.id === id);
      if (entry) Object.assign(entry, patch);
      return;
    }
    try {
      await this.db
        .collection(COLLECTIONS.whatsappMessages)
        .doc(id)
        .set(toPlain(patch) as Record<string, unknown>, { merge: true });
    } catch (error) {
      this.logger.warn(
        `WhatsApp : mise à jour de ${id} impossible (${
          error instanceof Error ? error.message : String(error)
        })`,
      );
    }
  }

  private async findByDedupeKey(key: string): Promise<WhatsappMessage | null> {
    return (await this.all()).find((item) => item.dedupeKey === key) ?? null;
  }

  /** Fenêtre de 24 h : un texte libre n'est valable que si le client a écrit. */
  /**
   * Dernier message entrant du client.
   *
   * Le contexte fourni par l'écran ne porte pas toujours cette date (il ne
   * connaît que le dossier) : la fiche client, elle, l'enregistre à chaque
   * message reçu. Sans cette lecture, la fenêtre de 24 h serait considérée
   * comme fermée et un texte libre serait refusé à tort.
   */
  private async lastInboundOf(context: WhatsappContext): Promise<Date | null> {
    if (context.lastInboundAt) return context.lastInboundAt;
    const customer = context.customerId
      ? await this.customerOf(context.customerId)
      : null;
    const at = customer?.whatsappLastInboundAt ?? null;
    return at ? new Date(at) : null;
  }

  private withinSession(lastInboundAt?: Date | null): boolean {
    if (!lastInboundAt) return false;
    return Date.now() - lastInboundAt.getTime() < SESSION_HOURS * 3_600_000;
  }

  private async contactOf(context: WhatsappContext): Promise<WhatsappContact> {
    const customer = context.customerId
      ? await this.customerOf(context.customerId)
      : null;
    return {
      fullName:
        customer?.fullName ?? context.shipment.recipientName ?? 'Client',
      phone: customer?.phone ?? context.shipment.recipientPhone ?? '',
    };
  }

  private async customerOf(customerId: string): Promise<{
    fullName: string;
    phone: string;
    whatsappOptOut?: boolean;
    whatsappLastInboundAt?: Date | null;
    notificationPrefs?: { whatsapp?: boolean };
  } | null> {
    if (isDemoMode()) {
      const { demoDb } = await import('../common/demo-store.js');
      const customer = demoDb().customers.find((row) => row.id === customerId);
      return customer ? (customer as never) : null;
    }
    try {
      return await readOne(this.db, COLLECTIONS.customers, customerId);
    } catch {
      return null;
    }
  }

  /** Colis minimal pour recomposer les variables d'un modèle. */
  private async shipmentOf(shipmentId: string): Promise<WhatsappShipment> {
    if (isDemoMode()) {
      const { demoDb } = await import('../common/demo-store.js');
      const row = demoDb().shipments.find((item) => item.id === shipmentId) as
        Record<string, any> | undefined;
      if (row) return row as unknown as WhatsappShipment;
    } else {
      try {
        const row = await readOne<Record<string, any>>(
          this.db,
          COLLECTIONS.shipments,
          shipmentId,
        );
        if (row) return row as unknown as WhatsappShipment;
      } catch {
        // Poursuit avec un repli minimal.
      }
    }
    return {
      id: shipmentId,
      trackingNumber: '—',
      status: 'PENDING',
    };
  }
}

/** Empreinte courte et stable d'un texte (clé anti-doublon de l'envoi manuel). */
function shortHash(value: string): string {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) | 0;
  }
  return Math.abs(hash).toString(36);
}
