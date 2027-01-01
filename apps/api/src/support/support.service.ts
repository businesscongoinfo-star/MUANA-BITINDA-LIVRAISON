import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PushService } from '../notifications/push.service.js';
import { supportReplyAlert, supportRequestAlert } from '../notifications/push-texts.js';
import { FirestoreService } from '../firebase/firestore.service.js';
import { COLLECTIONS } from '../firebase/firestore.helpers.js';
import { newId } from '../firebase/firestore.utils.js';
import { documentStore, type DocumentStore } from '../common/document-store.js';
import { composeMail } from '../notifications/mail-layout.js';
import { MailerService } from '../notifications/mailer.service.js';
import { ClientAccountsService } from '../client-accounts/client-accounts.service.js';
import { ShipmentsService } from '../shipments/shipments.service.js';
import { publicSiteUrl } from '../common/public-site.js';
import {
  SUPPORT_TOPIC_LABELS,
  SUPPORT_STATUS_LABELS,
  type ClaimSeverity,
  type CreateSupportThreadDto,
  type ReplySupportThreadDto,
  type StaffReplyDto,
  type SupportStatus,
  type SupportTopic,
} from './support.dto.js';

/**
 * Support client : un fil par sujet, des messages, et des réclamations.
 *
 * Trois principes :
 *
 * 1. **Un fil appartient à un client.** Toute lecture est bornée par `uid` ;
 *    un identifiant deviné répond 404, jamais le contenu d'un autre client.
 * 2. **Une réclamation n'est pas un message.** Elle a un statut propre, une
 *    gravité et éventuellement un montant : c'est ce que l'équipe traite, et
 *    ce que le client peut suivre.
 * 3. **Rien n'est inventé.** Les réponses de l'assistant s'appuient sur les
 *    colis et les réglages réellement enregistrés ; le reste renvoie vers un
 *    humain.
 */

export type SupportMessage = {
  id: string;
  author: 'CLIENT' | 'SUPPORT' | 'ASSISTANT' | 'INTERNAL';
  authorName: string | null;
  body: string;
  createdAt: Date;
  /** Note interne : présente en base, jamais renvoyée au client. */
  internal?: boolean;
};

export type SupportClaim = {
  severity: ClaimSeverity;
  /** Montant réclamé, saisi librement (jamais calculé par l'application). */
  claimedAmount: string | null;
  currency: string | null;
};

export type SupportThread = {
  id: string;
  /** Fiche client propriétaire. */
  customerId: string;
  uid: string;
  reference: string;
  subject: string;
  topic: SupportTopic;
  status: SupportStatus;
  /** Colis concerné, quand le fil porte sur une expédition précise. */
  shipmentId: string | null;
  trackingNumber: string | null;
  claim: SupportClaim | null;
  messages: SupportMessage[];
  createdAt: Date;
  updatedAt: Date;
  /** Horodatage de la dernière réponse de l'équipe. */
  lastSupportReplyAt: Date | null;
};

/** Vue client : sans notes internes, sans identifiants techniques inutiles. */
export type ClientThreadView = Omit<SupportThread, 'customerId' | 'uid'>;

@Injectable()
export class SupportService {
  private readonly logger = new Logger(SupportService.name);

  constructor(
    private readonly firestore: FirestoreService,
    private readonly mailer: MailerService,
    private readonly accounts: ClientAccountsService,
    private readonly shipments: ShipmentsService,
    private readonly push?: PushService,
  ) {}

  private get store(): DocumentStore<SupportThread> {
    return documentStore<SupportThread>(
      COLLECTIONS.supportThreads,
      this.firestore.ready,
      () => this.firestore.client,
    );
  }

  // --- Lecture ------------------------------------------------------------

  private view(thread: SupportThread): ClientThreadView {
    const { customerId: _customerId, uid: _uid, ...rest } = thread;
    return {
      ...rest,
      messages: thread.messages.filter((message) => !message.internal),
    };
  }

  /** Fils du client connecté, le plus récemment actif d'abord. */
  async listOwn(uid: string): Promise<ClientThreadView[]> {
    const all = await this.store.list();
    return all
      .filter((thread) => thread.uid === uid)
      .sort((a, b) => time(b.updatedAt) - time(a.updatedAt))
      .map((thread) => this.view(thread));
  }

  /** Un fil du client ; 404 s'il ne lui appartient pas. */
  async own(uid: string, id: string): Promise<ClientThreadView> {
    const thread = await this.store.get(id);
    if (!thread || thread.uid !== uid) {
      throw new NotFoundException('Conversation introuvable.');
    }
    return this.view(thread);
  }

  /** Un fil, pour l'équipe : lecture directe par identifiant (404 sinon). */
  async forStaff(id: string) {
    const thread = await this.store.get(id);
    if (!thread) throw new NotFoundException('Conversation introuvable.');
    const account = await this.accounts.findById(thread.customerId).catch(() => null);
    return {
      ...thread,
      customerName: account?.fullName ?? 'Client',
    };
  }

  /** File d'attente de l'équipe (permission `support.manage`). */
  async listForStaff(params: {
    status?: string;
    claim?: boolean;
    search?: string;
  }) {
    const all = await this.store.list();
    const needle = (params.search ?? '').trim().toLowerCase();

    const rows = all
      .filter((thread) => !params.status || thread.status === params.status)
      .filter((thread) => !params.claim || Boolean(thread.claim))
      .filter(
        (thread) =>
          !needle ||
          thread.subject.toLowerCase().includes(needle) ||
          thread.reference.toLowerCase().includes(needle) ||
          (thread.trackingNumber ?? '').toLowerCase().includes(needle),
      )
      .sort((a, b) => time(b.updatedAt) - time(a.updatedAt));

    // Le nom du client est nécessaire à l'équipe pour répondre : il est lu
    // dans la fiche client, jamais recopié dans le fil.
    const customers = new Map<string, string>();
    // `listForStaff` renvoie le fil complet (notes internes comprises) : c'est
    // la seule enveloppe que le client ne voit jamais (`view()` filtre).

    for (const thread of rows) {
      if (customers.has(thread.customerId)) continue;
      const account = await this.accounts.findById(thread.customerId).catch(() => null);
      customers.set(thread.customerId, account?.fullName ?? 'Client');
    }

    return rows.map((thread) => ({
      ...thread,
      customerName: customers.get(thread.customerId) ?? 'Client',
    }));
  }

  // --- Écriture -----------------------------------------------------------

  /**
   * Ouvre une conversation (ou une réclamation) depuis l'espace client.
   *
   * Le colis éventuellement cité est vérifié : un client ne peut pas rattacher
   * une réclamation au colis de quelqu'un d'autre.
   */
  async open(
    uid: string,
    email: string | null | undefined,
    dto: CreateSupportThreadDto,
  ): Promise<ClientThreadView> {
    const account = await this.accounts.ensureAccount(uid, email);
    const now = new Date();

    let trackingNumber: string | null = null;
    let shipmentId: string | null = null;

    if (dto.shipmentId) {
      const shipment = await this.ownShipment(account.id, dto.shipmentId);
      shipmentId = shipment.id;
      trackingNumber = shipment.trackingNumber;
    }

    const topic: SupportTopic = dto.topic ?? (dto.claim ? 'RECLAMATION' : 'AUTRE');
    const claim: SupportClaim | null = dto.claim
      ? {
          severity: dto.severity ?? 'NORMAL',
          claimedAmount: dto.claimedAmount?.trim() || null,
          currency: dto.currency ?? null,
        }
      : null;

    const thread: SupportThread = {
      id: newId(),
      customerId: account.id,
      uid,
      reference: await this.nextReference(),
      subject: dto.subject.trim(),
      topic,
      status: 'OPEN',
      shipmentId,
      trackingNumber,
      claim,
      messages: [
        {
          id: newId(),
          author: 'CLIENT',
          authorName: account.fullName,
          body: dto.message.trim(),
          createdAt: now,
        },
      ],
      createdAt: now,
      updatedAt: now,
      lastSupportReplyAt: null,
    };

    await this.store.put(thread.id, thread as unknown as Record<string, unknown>);

    // Accusé de réception : le client a une preuve écrite de sa réclamation,
    // avec une référence qu'il peut citer au téléphone.
    await this.acknowledge(account.email, account.fullName, thread);
    void this.push?.toTeam('support.manage', supportRequestAlert(thread.reference));

    return this.view(thread);
  }

  /** Message du client dans un fil qui lui appartient. */
  async replyFromClient(
    uid: string,
    id: string,
    dto: ReplySupportThreadDto,
  ): Promise<ClientThreadView> {
    const thread = await this.ownThread(uid, id);
    const now = new Date();

    const next: SupportThread = {
      ...thread,
      status: thread.status === 'RESOLVED' ? 'OPEN' : 'OPEN',
      messages: [
        ...thread.messages,
        {
          id: newId(),
          author: 'CLIENT',
          authorName: null,
          body: dto.message.trim(),
          createdAt: now,
        },
      ],
      updatedAt: now,
    };

    await this.store.put(next.id, next as unknown as Record<string, unknown>);
    void this.push?.toTeam('support.manage', supportRequestAlert(next.reference));
    return this.view(next);
  }

  /** Réponse de l'équipe ; `internalNote` n'est jamais visible du client. */
  async replyFromStaff(
    id: string,
    dto: StaffReplyDto,
    actor: { memberId?: string | null; fullName?: string | null },
  ) {
    const thread = await this.store.get(id);
    if (!thread) throw new NotFoundException('Conversation introuvable.');

    const now = new Date();
    const messages = [...thread.messages];

    if (dto.message.trim()) {
      messages.push({
        id: newId(),
        author: 'SUPPORT',
        authorName: actor.fullName ?? 'Support',
        body: dto.message.trim(),
        createdAt: now,
      });
    }
    if (dto.internalNote?.trim()) {
      messages.push({
        id: newId(),
        // Auteur distinct : l'équipe voit sa note, le client ne la reçoit pas
        // (`view()` filtre `internal`). La marquer `SUPPORT` laisserait croire
        // à une réponse envoyée.
        author: 'INTERNAL',
        authorName: actor.fullName ?? 'Support',
        body: dto.internalNote.trim(),
        createdAt: now,
        internal: true,
      });
    }

    const next: SupportThread = {
      ...thread,
      status: dto.status ?? (dto.message.trim() ? 'PENDING' : thread.status),
      messages,
      updatedAt: now,
      lastSupportReplyAt: dto.message.trim() ? now : thread.lastSupportReplyAt,
    };

    await this.store.put(next.id, next as unknown as Record<string, unknown>);

    if (dto.message.trim()) {
      await this.notifyClientReply(thread, dto.message.trim());
      void this.push?.toUsers(
        [thread.uid],
        supportReplyAlert(thread.reference, `/compte/espace/support/${thread.id}`),
      );
    }

    return next;
  }

  /**
   * Enregistre une réponse de l'assistant dans le fil.
   *
   * Le message est marqué `ASSISTANT` : le client voit qu'il a affaire à une
   * aide automatique, pas à un agent. Laisser croire à un humain serait
   * trompeur.
   */
  async appendAssistant(
    uid: string,
    id: string,
    body: string,
  ): Promise<ClientThreadView> {
    const thread = await this.ownThread(uid, id);
    const now = new Date();
    const next: SupportThread = {
      ...thread,
      messages: [
        ...thread.messages,
        {
          id: newId(),
          author: 'ASSISTANT',
          authorName: 'Assistant NTP',
          body,
          createdAt: now,
        },
      ],
      updatedAt: now,
    };
    await this.store.put(next.id, next as unknown as Record<string, unknown>);
    return this.view(next);
  }

  /** Marque une réclamation résolue (côté équipe). */
  async resolve(id: string, resolution: string) {
    const thread = await this.store.get(id);
    if (!thread) throw new NotFoundException('Conversation introuvable.');
    const now = new Date();
    const next: SupportThread = {
      ...thread,
      status: 'RESOLVED',
      messages: [
        ...thread.messages,
        {
          id: newId(),
          author: 'SUPPORT',
          authorName: 'Support',
          body: resolution.trim() || 'Réclamation traitée.',
          createdAt: now,
        },
      ],
      updatedAt: now,
      lastSupportReplyAt: now,
    };
    await this.store.put(next.id, next as unknown as Record<string, unknown>);
    return next;
  }

  // --- Outils -------------------------------------------------------------

  /** Réservé au titulaire : sinon 404, pour ne pas confirmer l'existence. */
  private async ownThread(uid: string, id: string): Promise<SupportThread> {
    const thread = await this.store.get(id);
    if (!thread || thread.uid !== uid) {
      throw new NotFoundException('Conversation introuvable.');
    }
    return thread;
  }

  private async ownShipment(customerId: string, shipmentId: string) {
    const page = await this.shipments.findAll({
      customerId,
      pageSize: 500,
    } as never);
    const shipment = page.data.find((item) => item.id === shipmentId);
    if (!shipment) {
      throw new BadRequestException(
        'Ce colis ne figure pas dans votre compte : choisissez un colis de votre liste.',
      );
    }
    return shipment;
  }

  /** Référence lisible : `SUP-2026-000042`, jamais un UUID au téléphone. */
  private async nextReference(): Promise<string> {
    const year = new Date().getFullYear();
    const all = await this.store.list();
    let max = 0;
    for (const thread of all) {
      const match = thread.reference?.match(/^SUP-\d{4}-(\d+)$/);
      if (match) max = Math.max(max, Number(match[1]));
    }
    return `SUP-${year}-${String(max + 1).padStart(6, '0')}`;
  }

  private async acknowledge(
    email: string | null,
    fullName: string,
    thread: SupportThread,
  ) {
    if (!email) return;
    try {
      const kind = thread.claim ? 'Votre réclamation' : 'Votre demande';
      await this.mailer.send({
        to: email,
        ...composeMail({
          subject: `${kind} a été enregistrée : ${thread.reference}`,
          title: `${kind} est enregistrée`,
          to: fullName,
          paragraphs: ['L’équipe vous répond dans votre espace, et vous prévient par e-mail.'],
          rows: [
            { label: 'Référence', value: thread.reference, strong: true },
            { label: 'Sujet', value: thread.subject },
            { label: 'Catégorie', value: SUPPORT_TOPIC_LABELS[thread.topic] },
            ...(thread.trackingNumber
              ? [{ label: 'Colis concerné', value: thread.trackingNumber }]
              : []),
          ],
          button: { label: 'Suivre la conversation', href: threadUrl(thread) },
        }),
        category: 'support',
      });
      await this.mailer.sendToTeam({
        ...composeMail({
          subject: `${thread.claim ? 'Réclamation' : 'Demande'} client ${thread.reference}`,
          title: thread.subject,
          paragraphs: [`${fullName} attend une réponse.`],
          rows: [
            { label: 'Référence', value: thread.reference },
            { label: 'Catégorie', value: SUPPORT_TOPIC_LABELS[thread.topic] },
          ],
          button: { label: 'Répondre', href: `${publicSiteUrl()}/admin/support` },
        }),
        category: 'support',
      });
    } catch (cause) {
      // Un e-mail manquant ne doit pas faire perdre le fil : il reste lisible
      // dans l'espace client, avec sa référence.
      this.logger.warn(`Accusé support non envoyé : ${String(cause)}`);
    }
  }

  private async notifyClientReply(thread: SupportThread, body: string) {
    try {
      const account = await this.accounts.findById(thread.customerId);
      if (!account?.email) return;
      await this.mailer.send({
        to: account.email,
        ...composeMail({
          subject: `Réponse du support : ${thread.reference}`,
          title: 'L’équipe vous a répondu',
          to: account.fullName,
          paragraphs: [`Voici la réponse à votre conversation ${thread.reference}.`],
          quote: body,
          button: { label: 'Répondre dans mon espace', href: threadUrl(thread) },
        }),
        category: 'support',
      });
    } catch (cause) {
      this.logger.warn(`Notification de réponse non envoyée : ${String(cause)}`);
    }
  }
}

const threadUrl = (thread: SupportThread) =>
  `${publicSiteUrl()}/compte/espace/support/${thread.id}`;

function time(value: Date | string | undefined): number {
  if (!value) return 0;
  return value instanceof Date ? value.getTime() : new Date(value).getTime();
}

export { SUPPORT_STATUS_LABELS };
