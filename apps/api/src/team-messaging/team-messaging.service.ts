import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PushService } from '../notifications/push.service.js';
import { teamMessageAlert } from '../notifications/push-texts.js';
import { FirestoreService } from '../firebase/firestore.service.js';
import { COLLECTIONS } from '../firebase/firestore.helpers.js';
import { newId } from '../firebase/firestore.utils.js';
import { documentStore, type DocumentStore } from '../common/document-store.js';
import { UsersService } from '../users/users.service.js';
import { AgenciesService } from '../agencies/agencies.service.js';
import { ShipmentsService } from '../shipments/shipments.service.js';
import type {
  CreateInternalThreadDto,
  InternalMessageKind,
  ListColleaguesQueryDto,
} from './team-messaging.dto.js';
import { brandShort } from '../common/brand.js';

/**
 * Messagerie interne de l'équipe.
 *
 * Le problème réglé : les agents se parlaient par WhatsApp ou par téléphone
 * pour des dossiers qui vivent dans la plateforme. Rien ne restait, et un
 * collègue absent emportait l'information avec lui.
 *
 * Trois règles, et elles suffisent à protéger les gens :
 *
 * 1. **Un fil ne se lit que par ses participants.** `participantIds` est
 *    vérifié à chaque lecture ; un identifiant deviné répond 404, jamais le
 *    contenu d'une conversation d'autrui.
 * 2. **Rien ne s'écrit au nom de quelqu'un d'autre.** L'auteur est toujours
 *    l'appelant authentifié, jamais un champ du formulaire.
 * 3. **Un participant ne peut bloquer la conversation d'un autre.** Quitter un
 *    fil retire l'appelant, jamais son interlocuteur.
 *
 * Ce module ne remplace pas le support client : le support est public (le
 * client y a accès), la messagerie est interne au personnel.
 */

export type InternalMessage = {
  id: string;
  /** Membre auteur (fiche équipe), pour l'affichage du nom. */
  authorId: string | null;
  authorName: string;
  body: string;
  createdAt: Date;
};

export type InternalThread = {
  id: string;
  /** Titre : celui du groupe, ou le nom du collègue en conversation directe. */
  subject: string;
  /** Vrai pour une conversation à deux (pas un groupe). */
  direct: boolean;
  participantIds: string[];
  /** Agence de rattachement du fil, quand il en a une. */
  agencyId: string | null;
  shipmentId: string | null;
  trackingNumber: string | null;
  kind: InternalMessageKind;
  messages: InternalMessage[];
  createdAt: Date;
  updatedAt: Date;
  /** Auteur du dernier message, pour la liste (« … : ok, je m'en occupe »). */
  lastAuthorName: string | null;
};

export type InternalParticipant = {
  id: string;
  fullName: string;
  role: string;
  agency: string | null;
};

/** Vue renvoyée à l'appelant : le nom de chacun, et son propre compteur. */
export type InternalThreadView = InternalThread & {
  participants: InternalParticipant[];
  /** Messages non lus **pour l'appelant**. */
  unread: number;
};

export type TeamMemberLite = {
  id: string;
  fullName: string;
  role: string;
  agencyId: string | null;
  agencyName: string | null;
  isActive: boolean;
};

/** Dates de dernière lecture, par membre. Jamais renvoyé tel quel. */
type Reads = Record<string, Date | string>;

type StoredThread = InternalThread & { reads: Reads };

@Injectable()
export class TeamMessagingService {
  private readonly logger = new Logger(TeamMessagingService.name);

  constructor(
    private readonly firestore: FirestoreService,
    private readonly users: UsersService,
    private readonly agencies: AgenciesService,
    private readonly shipments: ShipmentsService,
    private readonly push?: PushService,
  ) {}

  private get store(): DocumentStore<StoredThread> {
    return documentStore<StoredThread>(
      COLLECTIONS.internalThreads,
      this.firestore.ready,
      () => this.firestore.client,
    );
  }

  // --- Annuaire -----------------------------------------------------------

  /**
   * Annuaire des collègues joignables.
   *
   * On n'expose **que** ce qu'il faut pour choisir un destinataire : nom,
   * rôle, agence. Jamais l'e-mail personnel ni les permissions — un annuaire
   * n'est pas un annuaire d'accès.
   */
  async colleagues(
    actor: { memberId: string | null },
    query: ListColleaguesQueryDto = {},
  ) {
    const members = await this.team();
    const needle = (query.search ?? '').trim().toLowerCase();

    return members
      .filter((member) => member.isActive)
      .filter((member) => member.id !== actor.memberId)
      .filter((member) => !query.agencyId || member.agencyId === query.agencyId)
      .filter(
        (member) =>
          !needle ||
          member.fullName.toLowerCase().includes(needle) ||
          (member.agencyName ?? '').toLowerCase().includes(needle) ||
          member.role.toLowerCase().includes(needle),
      )
      .slice(0, query.limit ?? 200)
      .map((member) => ({
        id: member.id,
        fullName: member.fullName,
        role: member.role,
        agencyId: member.agencyId,
        agencyName: member.agencyName,
      }));
  }

  // --- Lecture ------------------------------------------------------------

  /** Conversations de l'appelant, la plus récemment active d'abord. */
  async listMine(actor: { memberId: string | null }) {
    const memberId = this.requireMember(actor);
    const directory = this.directory(await this.team());

    const all = await this.store.list();
    return all
      .filter((thread) => thread.participantIds.includes(memberId))
      .sort((a, b) => time(b.updatedAt) - time(a.updatedAt))
      .map((thread) => this.view(thread, memberId, directory));
  }

  /** Une conversation ; 404 si l'appelant n'y participe pas. */
  async read(id: string, actor: { memberId: string | null }) {
    const memberId = this.requireMember(actor);
    const thread = await this.owned(id, memberId);
    return this.view(thread, memberId, this.directory(await this.team()));
  }

  /** Conversations avec du neuf : la pastille du menu. */
  async unreadCount(actor: { memberId: string | null }): Promise<number> {
    if (!actor.memberId) return 0;
    const all = await this.store.list();
    return all.filter(
      (thread) =>
        thread.participantIds.includes(actor.memberId!) &&
        this.unreadFor(thread, actor.memberId!) > 0,
    ).length;
  }

  // --- Écriture -----------------------------------------------------------

  /**
   * Ouvre une conversation (directe ou de groupe) et y place le premier
   * message.
   *
   * Une conversation directe **existante** est réutilisée : deux collègues qui
   * se reparlent ne se retrouvent pas avec dix fils « Bonjour » côte à côte.
   */
  async open(
    actor: {
      memberId: string | null;
      fullName: string | null;
      agencyId: string | null;
    },
    dto: CreateInternalThreadDto,
  ) {
    const memberId = this.requireMember(actor);
    const body = dto.message.trim();
    if (body.length === 0) {
      throw new BadRequestException('Écrivez un message avant d’envoyer.');
    }

    const members = await this.team();
    const known = this.directory(members);
    if (!known.has(memberId)) {
      throw new ForbiddenException('Votre fiche équipe est introuvable.');
    }

    const requested = dto.participantIds?.length
      ? dto.participantIds
      : dto.recipientId
        ? [dto.recipientId]
        : [];

    // On ne parle qu'à des collègues réels et actifs : un identifiant inventé
    // dans le formulaire ne doit pas créer un fil fantôme.
    const recipients = Array.from(new Set(requested))
      .filter((id) => id !== memberId)
      .filter((id) => known.get(id)?.isActive === true);

    if (recipients.length === 0) {
      throw new BadRequestException(
        'Choisissez au moins un collègue en activité à joindre.',
      );
    }

    const direct = recipients.length === 1 && !dto.subject?.trim();

    if (direct) {
      const existing = (await this.store.list()).find(
        (thread) =>
          thread.direct &&
          thread.participantIds.length === 2 &&
          thread.participantIds.includes(memberId) &&
          thread.participantIds.includes(recipients[0]),
      );
      if (existing) {
        return this.append(existing, { ...actor, memberId }, body, dto.kind);
      }
    }

    const now = new Date();
    const thread: StoredThread = {
      id: newId(),
      subject:
        dto.subject?.trim() ||
        recipients
          .map((id) => known.get(id)?.fullName ?? 'Collègue')
          .join(', '),
      direct,
      participantIds: [memberId, ...recipients],
      agencyId: actor.agencyId ?? known.get(recipients[0])?.agencyId ?? null,
      shipmentId: dto.shipmentId ?? null,
      trackingNumber: await this.trackingOf(dto.shipmentId),
      kind: dto.kind ?? (dto.shipmentId ? 'SHIPMENT' : 'MESSAGE'),
      messages: [
        {
          id: newId(),
          authorId: memberId,
          authorName: actor.fullName ?? 'Équipe',
          body,
          createdAt: now,
        },
      ],
      reads: { [memberId]: now },
      createdAt: now,
      updatedAt: now,
      lastAuthorName: actor.fullName ?? 'Équipe',
    };

    await this.store.put(thread.id, thread as unknown as Record<string, unknown>);
    this.alert(thread, memberId);
    return this.view(thread, memberId, known);
  }

  /** Répond dans une conversation dont l'appelant est participant. */
  async reply(
    id: string,
    actor: { memberId: string | null; fullName: string | null },
    message: string,
  ) {
    const memberId = this.requireMember(actor);
    const thread = await this.owned(id, memberId);

    const body = message.trim();
    if (body.length === 0) {
      throw new BadRequestException('Écrivez un message avant d’envoyer.');
    }

    return this.append(thread, { ...actor, memberId }, body);
  }

  /**
   * Quitter une conversation.
   *
   * L'appelant seul est retiré ; les autres continuent. Le fil n'est pas
   * supprimé pour autant : il garde la trace du dossier.
   */
  async leave(id: string, actor: { memberId: string | null }) {
    const memberId = this.requireMember(actor);
    const thread = await this.owned(id, memberId);

    const participantIds = thread.participantIds.filter(
      (participant) => participant !== memberId,
    );

    await this.store.put(id, {
      ...thread,
      participantIds,
      updatedAt: new Date(),
    } as unknown as Record<string, unknown>);

    return { left: true, remaining: participantIds.length };
  }

  /**
   * Marque le fil comme lu par l'appelant.
   *
   * Séparé de la lecture pour que la pastille du menu puisse être remise à zéro
   * sans recharger la conversation.
   */
  async markRead(id: string, actor: { memberId: string | null }) {
    const memberId = this.requireMember(actor);
    const thread = await this.owned(id, memberId);

    await this.store.put(id, {
      ...thread,
      reads: { ...thread.reads, [memberId]: new Date() },
    } as unknown as Record<string, unknown>);

    return { read: true, unread: 0 };
  }

  // --- Interne ------------------------------------------------------------

  private requireMember(actor: { memberId: string | null }): string {
    if (!actor.memberId) {
      throw new ForbiddenException('Messagerie réservée au personnel.');
    }
    return actor.memberId;
  }

  private async owned(id: string, memberId: string): Promise<StoredThread> {
    const thread = await this.store.get(id);
    // 404 et pas 403 : l'existence même du fil n'est pas une information que
    // l'appelant a le droit d'obtenir.
    if (!thread || !thread.participantIds.includes(memberId)) {
      throw new NotFoundException('Conversation introuvable.');
    }
    return thread;
  }

  private async append(
    thread: StoredThread,
    actor: { memberId: string; fullName: string | null },
    body: string,
    kind?: InternalMessageKind,
  ): Promise<InternalThreadView> {
    const now = new Date();
    const message: InternalMessage = {
      id: newId(),
      authorId: actor.memberId,
      authorName: actor.fullName ?? 'Équipe',
      body,
      createdAt: now,
    };

    const next: StoredThread = {
      ...thread,
      kind: kind ?? thread.kind,
      messages: [...thread.messages, message],
      reads: { ...thread.reads, [actor.memberId]: now },
      updatedAt: now,
      lastAuthorName: message.authorName,
    };

    await this.store.put(next.id, next as unknown as Record<string, unknown>);
    this.alert(next, actor.memberId);
    return this.view(next, actor.memberId, this.directory(await this.team()));
  }

  /** Prévient le téléphone des autres participants, sans retarder l'envoi. */
  private alert(thread: StoredThread, authorId: string): void {
    void this.push?.toMembers(
      thread.participantIds.filter((id) => id !== authorId),
      teamMessageAlert(thread.id, thread.lastAuthorName ?? brandShort()),
    );
  }

  private view(
    thread: StoredThread,
    memberId: string,
    directory: Map<string, TeamMemberLite>,
  ): InternalThreadView {
    const { reads: _reads, ...rest } = thread;
    return {
      ...rest,
      participants: thread.participantIds.map((id) => {
        const member = directory.get(id);
        return {
          id,
          fullName: member?.fullName ?? 'Membre',
          role: member?.role ?? 'AGENT',
          agency: member?.agencyName ?? null,
        };
      }),
      unread: this.unreadFor(thread, memberId),
    };
  }

  private unreadFor(thread: StoredThread, memberId: string): number {
    const since = thread.reads?.[memberId];
    const at = since ? new Date(since) : null;
    return thread.messages.filter(
      (message) =>
        message.authorId !== memberId && (!at || new Date(message.createdAt) > at),
    ).length;
  }

  private directory(members: TeamMemberLite[]) {
    return new Map(members.map((member) => [member.id, member]));
  }

  /**
   * Annuaire interne complet (nom, rôle, agence).
   *
   * Une seule lecture pour tout le service : la messagerie n'a pas besoin de
   * paginer un annuaire de quelques dizaines de personnes, et cela évite de
   * recalculer l'agence de chacun message par message.
   */
  private async team(): Promise<TeamMemberLite[]> {
    const [page, agencies] = await Promise.all([
      this.users.findAll({ pageSize: 500 } as never),
      this.agencies.findAll({ pageSize: 100 } as never).catch(() => null),
    ]);

    const agencyName = new Map(
      (agencies?.data ?? []).map((agency) => [
        agency.id,
        `${agency.code} — ${agency.city}`,
      ]),
    );

    return page.data.map((member) => ({
      id: member.id,
      fullName: member.fullName,
      role: member.role,
      agencyId: member.agencyId,
      agencyName: member.agencyId
        ? (agencyName.get(member.agencyId) ?? null)
        : null,
      isActive: member.isActive !== false,
    }));
  }

  /** Numéro de suivi d'un colis, pour l'afficher dans le fil. */
  private async trackingOf(shipmentId: string | undefined): Promise<string | null> {
    if (!shipmentId) return null;
    try {
      const shipment = await this.shipments.findOne(shipmentId);
      return shipment?.trackingNumber ?? null;
    } catch (cause) {
      // Un colis introuvable n'empêche pas d'écrire à un collègue : le fil
      // reste un message, simplement sans référence de colis.
      this.logger.warn(
        `Colis ${shipmentId} introuvable pour un message interne : ${
          cause instanceof Error ? cause.message : 'erreur inconnue'
        }`,
      );
      return null;
    }
  }
}

function time(value: Date | string | null | undefined): number {
  if (!value) return 0;
  return value instanceof Date ? value.getTime() : new Date(value).getTime();
}
