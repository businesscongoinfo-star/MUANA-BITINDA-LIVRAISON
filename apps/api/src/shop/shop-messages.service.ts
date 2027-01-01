import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PushService } from '../notifications/push.service.js';
import { shopMessageAlert } from '../notifications/push-texts.js';
import { FirestoreService } from '../firebase/firestore.service.js';
import { COLLECTIONS } from '../firebase/firestore.helpers.js';
import { documentStore } from '../common/document-store.js';
import { newId } from '../firebase/firestore.utils.js';
import { composeMail } from '../notifications/mail-layout.js';
import { MailerService } from '../notifications/mailer.service.js';
import { publicSiteUrl } from '../common/public-site.js';
import { ShopService } from './shop.service.js';
import { ShopVendorService } from './shop-vendor.service.js';

/**
 * Messagerie **client ↔ boutique**.
 *
 * Le problème réglé : un client qui veut poser une question sur un article
 * (« est-ce que ça taille grand ? », « vous en avez en bleu ? ») n'avait aucun
 * chemin dans le site. Il appelait le numéro du vendeur, ou il n'achetait pas.
 *
 * Trois règles, et elles suffisent à protéger les deux côtés :
 *
 * 1. **Une conversation appartient à un client et à une boutique.** Toute
 *    lecture est bornée par ces deux identifiants ; un identifiant deviné
 *    répond 404, jamais le contenu d'une conversation d'autrui.
 * 2. **On ne lit que ses propres filiales.** Côté boutique, l'appelant doit
 *    avoir accès à la dite boutique (`ownersUid` ou membre d'équipe actif).
 * 3. **Un message non lu se compte, il ne s'invente pas.** `unreadForClient`
 *    et `unreadForVendor` sont recalculés à partir de l'horodatage de lecture
 *    de chacun, jamais d'un compteur manipulable depuis le formulaire.
 */

export type ShopMessageAuthor = 'CLIENT' | 'SHOP';

export type ShopMessage = {
  id: string;
  author: ShopMessageAuthor;
  authorName: string;
  body: string;
  createdAt: Date;
};

export type ShopConversation = {
  id: string;
  vendorId: string;
  vendorName: string;
  vendorSlug: string;
  vendorEmail: string | null;
  /** Compte Firebase du client (borne d'accès, jamais exposé au vendeur). */
  clientUid: string;
  clientName: string;
  clientEmail: string | null;
  /** Article dont on parle, quand la question porte sur un article précis. */
  productId: string | null;
  productName: string | null;
  subject: string;
  messages: ShopMessage[];
  createdAt: Date;
  updatedAt: Date;
  lastAuthor: ShopMessageAuthor | null;
  lastMessage: string | null;
  lastMessageAt: Date | null;
  /**
   * Dernier message lu de chaque côté, **par identifiant** et non par date.
   *
   * Deux écritures peuvent tomber dans la même milliseconde ; une borne en
   * horodatage rendait alors un message non lu impossible à distinguer d'un
   * message déjà lu. L'identifiant du dernier message vu est, lui, sans
   * ambiguïté — c'est aussi ce qu'un écran de messagerie affiche (« lu
   * jusqu'ici »).
   */
  clientReadId: string | null;
  vendorReadId: string | null;
};

/** Vue client : sans les champs internes de la boutique. */
export type ClientConversationView = Omit<
  ShopConversation,
  'clientUid' | 'vendorReadId' | 'vendorId' | 'vendorEmail'
> & {
  vendorId: string;
  unread: number;
};

/** Vue boutique : l'auteur d'un message est son compte, pas un champ libre. */
export type VendorConversationView = Omit<
  ShopConversation,
  'clientUid' | 'clientReadId' | 'vendorEmail'
> & {
  unread: number;
};

const MAX_BODY = 2000;
const MAX_MESSAGES = 200;

@Injectable()
export class ShopMessagesService {
  private readonly logger = new Logger(ShopMessagesService.name);

  constructor(
    private readonly firestore: FirestoreService,
    private readonly shop: ShopService,
    private readonly vendors: ShopVendorService,
    private readonly mailer: MailerService,
    private readonly push?: PushService,
  ) {}

  private get conversations() {
    return documentStore<ShopConversation>(
      COLLECTIONS.shopConversations,
      this.firestore.ready,
      () => this.firestore.client,
    );
  }

  // ---------------------------------------------------------------- lecture

  /** Conversations du client connecté, de la plus récente à la plus ancienne. */
  async forClient(uid: string): Promise<ClientConversationView[]> {
    const items = await this.conversations.list().catch(() => [] as ShopConversation[]);
    return items
      .filter((item) => item.clientUid === uid)
      .sort(byRecent)
      .map((item) => ({
        id: item.id,
        vendorId: item.vendorId,
        vendorName: item.vendorName,
        vendorSlug: item.vendorSlug,
        clientName: item.clientName,
        clientEmail: item.clientEmail,
        productId: item.productId,
        productName: item.productName,
        subject: item.subject,
        messages: item.messages ?? [],
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
        lastAuthor: item.lastAuthor,
        lastMessage: item.lastMessage,
        lastMessageAt: item.lastMessageAt,
        clientReadId: item.clientReadId,
        unread: unread(item.messages, item.clientReadId, 'SHOP'),
      }));
  }

  /** Conversations d'une boutique, pour son équipe (une seule boutique). */
  async forVendor(uid: string): Promise<VendorConversationView[]> {
    const { vendor } = await this.vendors.access(uid);
    const items = await this.conversations.list().catch(() => [] as ShopConversation[]);
    return items
      .filter((item) => item.vendorId === vendor.id)
      .sort(byRecent)
      .map((item) => ({
        id: item.id,
        vendorId: item.vendorId,
        vendorName: item.vendorName,
        vendorSlug: item.vendorSlug,
        clientName: item.clientName,
        clientEmail: item.clientEmail,
        productId: item.productId,
        productName: item.productName,
        subject: item.subject,
        messages: item.messages ?? [],
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
        lastAuthor: item.lastAuthor,
        lastMessage: item.lastMessage,
        lastMessageAt: item.lastMessageAt,
        vendorReadId: item.vendorReadId,
        unread: unread(item.messages, item.vendorReadId, 'CLIENT'),
      }));
  }

  /** Total de messages non lus côté client : alimente le badge du menu. */
  async unreadForClient(uid: string): Promise<number> {
    const rows = await this.forClient(uid);
    return rows.reduce((sum, row) => sum + row.unread, 0);
  }

  /** Détail d'une conversation pour son client. */
  async clientConversation(uid: string, id: string): Promise<ClientConversationView> {
    const found = await this.requireClient(uid, id);
    return {
      id: found.id,
      vendorId: found.vendorId,
      vendorName: found.vendorName,
      vendorSlug: found.vendorSlug,
      clientName: found.clientName,
      clientEmail: found.clientEmail,
      productId: found.productId,
      productName: found.productName,
      subject: found.subject,
      messages: found.messages ?? [],
      createdAt: found.createdAt,
      updatedAt: found.updatedAt,
      lastAuthor: found.lastAuthor,
      lastMessage: found.lastMessage,
      lastMessageAt: found.lastMessageAt,
      clientReadId: found.clientReadId,
      unread: unread(found.messages, found.clientReadId, 'SHOP'),
    };
  }

  // -------------------------------------------------------------- écriture

  /**
   * Ouvre une conversation avec une boutique, ou reprend celle qui existe.
   *
   * Reprendre plutôt que dupliquer : un client qui repose la question sur le
   * même article doit retrouver la réponse déjà donnée, pas deux fils à
   * moitié remplis. La clé est donc (boutique, article) pour un même client ;
   * une question générale (sans article) a sa propre clé.
   */
  async startClientConversation(
    uid: string,
    input: {
      vendorSlug?: string;
      vendorId?: string;
      productId?: string;
      subject?: string;
      message: string;
      clientName?: string;
      clientEmail?: string | null;
    },
  ): Promise<ClientConversationView> {
    const body = cleanBody(input.message);

    // La boutique est retrouvée par son adresse publique : un identifiant
    // reçu du navigateur ne suffit jamais à en ouvrir une non validée.
    const vendor = input.vendorSlug
      ? await this.vendors.publicVendorBySlug(input.vendorSlug)
      : input.vendorId
        ? await this.vendors.publicVendorById(input.vendorId)
        : null;
    if (!vendor) {
      throw new NotFoundException('Boutique introuvable ou fermée.');
    }

    // Article éventuel : il doit appartenir à **cette** boutique et être
    // publié. Une question ne peut donc pas servir à sonder un brouillon.
    let productId: string | null = null;
    let productName: string | null = null;
    if (input.productId) {
      const product = await this.shop
        .listProducts()
        .then((all) => all.find((item) => item.id === input.productId))
        .catch(() => null);
      if (!product || !product.published || product.vendorId !== vendor.id) {
        throw new NotFoundException('Article introuvable dans cette boutique.');
      }
      productId = product.id;
      productName = product.name;
    }

    const now = new Date();
    const existing = (await this.conversations.list().catch(() => [] as ShopConversation[])).find(
      (item) =>
        item.clientUid === uid &&
        item.vendorId === vendor.id &&
        (item.productId ?? null) === productId,
    );

    if (existing) {
      return this.appendClient(existing.id, uid, {
        body,
        clientName: input.clientName,
        clientEmail: input.clientEmail,
      });
    }

    const record: ShopConversation = {
      id: newId(),
      vendorId: vendor.id,
      vendorName: vendor.name,
      vendorSlug: vendor.slug,
      vendorEmail: vendor.email ?? null,
      clientUid: uid,
      clientName: (input.clientName ?? '').trim().slice(0, 120) || 'Client',
      clientEmail: input.clientEmail?.trim().toLowerCase() || null,
      productId,
      productName,
      subject: (input.subject ?? '').trim().slice(0, 120) || productName || `Question à ${vendor.name}`,
      messages: [
        {
          id: newId(),
          author: 'CLIENT',
          authorName: (input.clientName ?? '').trim().slice(0, 120) || 'Client',
          body,
          createdAt: now,
        },
      ],
      createdAt: now,
      updatedAt: now,
      lastAuthor: 'CLIENT',
      lastMessage: body,
      lastMessageAt: now,
      clientReadId: null,
      vendorReadId: null,
    };

    record.clientReadId = record.messages[0].id;
    await this.conversations.put(record.id, record as unknown as Record<string, unknown>, {
      merge: false,
    });
    await this.notifyVendor(record);
    return this.clientConversation(uid, record.id);
  }

  /** Message du client dans sa propre conversation. */
  async appendClient(
    id: string,
    uid: string,
    input: { body?: string; message?: string; clientName?: string; clientEmail?: string | null },
  ): Promise<ClientConversationView> {
    const body = cleanBody(input.body ?? input.message ?? '');
    const found = await this.requireClient(uid, id);
    const updated = await this.pushMessage(found, {
      author: 'CLIENT',
      authorName:
        (input.clientName ?? '').trim().slice(0, 120) ||
        found.clientName ||
        'Client',
      body,
    });
    // Le client qui vient d'écrire a tout lu par définition.
    await this.conversations.put(
      updated.id,
      { clientReadId: updated.messages.at(-1)?.id ?? null } as unknown as Record<
        string,
        unknown
      >,
      { merge: true },
    );
    await this.notifyVendor(updated);
    return this.clientConversation(uid, id);
  }

  /** Réponse de la boutique. */
  async replyVendor(
    uid: string,
    id: string,
    input: { message: string; authorName?: string | null },
  ): Promise<VendorConversationView> {
    const body = cleanBody(input.message);
    const { vendor, member } = await this.vendors.access(uid);
    const found = await this.requireVendor(vendor.id, id);
    const authorName =
      (input.authorName ?? '').trim().slice(0, 120) ||
      vendor.contactName ||
      member?.memberEmail ||
      vendor.name;

    const updated = await this.pushMessage(found, {
      author: 'SHOP',
      authorName,
      body,
    });
    await this.conversations.put(
      updated.id,
      { vendorReadId: updated.messages.at(-1)?.id ?? null } as unknown as Record<
        string,
        unknown
      >,
      { merge: true },
    );
    await this.notifyClient(updated, body, authorName);

    const rows = await this.forVendor(uid);
    const row = rows.find((item) => item.id === id);
    if (!row) throw new NotFoundException('Conversation introuvable.');
    return row;
  }

  /** Marque une conversation comme lue (côté client). */
  async markClientRead(uid: string, id: string): Promise<{ unread: number }> {
    const found = await this.requireClient(uid, id);
    await this.conversations.put(
      found.id,
      { clientReadId: found.messages.at(-1)?.id ?? null } as unknown as Record<
        string,
        unknown
      >,
      { merge: true },
    );
    return { unread: 0 };
  }

  /** Marque une conversation comme lue (côté boutique). */
  async markVendorRead(uid: string, id: string): Promise<{ unread: number }> {
    const { vendor } = await this.vendors.access(uid);
    const found = await this.requireVendor(vendor.id, id);
    await this.conversations.put(
      found.id,
      { vendorReadId: found.messages.at(-1)?.id ?? null } as unknown as Record<
        string,
        unknown
      >,
      { merge: true },
    );
    return { unread: 0 };
  }

  // -------------------------------------------------------------- interne

  private async pushMessage(
    found: ShopConversation,
    message: { author: ShopMessageAuthor; authorName: string; body: string },
  ): Promise<ShopConversation> {
    const now = new Date();
    const messages = [
      ...(found.messages ?? []),
      {
        id: newId(),
        author: message.author,
        authorName: message.authorName,
        body: message.body,
        createdAt: now,
      },
    ].slice(-MAX_MESSAGES);

    const updated: ShopConversation = {
      ...found,
      messages,
      updatedAt: now,
      lastAuthor: message.author,
      lastMessage: message.body,
      lastMessageAt: now,
    };
    await this.conversations.put(
      updated.id,
      {
        messages,
        updatedAt: now,
        lastAuthor: message.author,
        lastMessage: message.body,
        lastMessageAt: now,
      },
      { merge: true },
    );
    return updated;
  }

  private async requireClient(uid: string, id: string): Promise<ShopConversation> {
    const found = await this.conversations.get(id).catch(() => null);
    // 404 et non 403 : ne pas confirmer l'existence d'une conversation d'autrui.
    if (!found || found.clientUid !== uid) {
      throw new NotFoundException('Conversation introuvable.');
    }
    return found;
  }

  private async requireVendor(vendorId: string, id: string): Promise<ShopConversation> {
    const found = await this.conversations.get(id).catch(() => null);
    if (!found || found.vendorId !== vendorId) {
      throw new NotFoundException('Conversation introuvable.');
    }
    return found;
  }

  private async alertVendor(conversation: ShopConversation): Promise<void> {
    if (!this.push) return;
    await this.push.toUsers(
      await this.vendors.teamUids(conversation.vendorId).catch(() => []),
      shopMessageAlert(conversation.id, '/fournisseur/messages'),
    );
  }

  /** Courriel à la boutique : une question qui dort est une vente perdue. */
  private async notifyVendor(conversation: ShopConversation): Promise<void> {
    void this.alertVendor(conversation);
    try {
      const email = conversation.vendorEmail;
      if (!email) return;
      const link = `${publicSiteUrl()}/fournisseur/messages`;
      await this.mailer.send({
        to: email,
        ...composeMail({
          subject: `Nouveau message client : ${conversation.vendorName}`,
          title: `${conversation.clientName} vous a écrit`,
          paragraphs: ['Une réponse rapide aide souvent à conclure la vente.'],
          quote: conversation.lastMessage ?? '',
          button: { label: 'Répondre au client', href: link },
        }),
        category: 'shop',
      });
    } catch (cause) {
      // Un e-mail manquant ne doit pas perdre le message : il est en base.
      this.logger.warn(`Notification boutique non envoyée : ${String(cause)}`);
    }
  }

  /** Courriel au client : la réponse de la boutique doit se voir hors du site. */
  private async notifyClient(
    conversation: ShopConversation,
    body: string,
    authorName: string,
  ): Promise<void> {
    void this.push?.toUsers(
      [conversation.clientUid],
      shopMessageAlert(conversation.id, '/compte/espace/messages', conversation.vendorName),
    );
    if (!conversation.clientEmail) return;
    try {
      const link = `${publicSiteUrl()}/compte/espace/messages`;
      await this.mailer.send({
        to: conversation.clientEmail,
        ...composeMail({
          subject: `Réponse de ${conversation.vendorName}`,
          to: conversation.clientName,
          paragraphs: [`${authorName} (${conversation.vendorName}) vous a répondu.`],
          quote: body,
          button: { label: 'Lire la conversation', href: link },
        }),
        category: 'shop',
      });
    } catch (cause) {
      this.logger.warn(`Notification client non envoyée : ${String(cause)}`);
    }
  }
}

/**
 * Messages non lus d'un côté : ceux de l'autre camp après son dernier message lu.
 *
 * La borne est un **identifiant de message**, pas un horodatage : deux
 * écritures dans la même milliseconde rendaient sinon un message non lu
 * indistinguable d'un message déjà lu. Un identifiant inconnu (message purgé)
 * retombe sur « tout est non lu » — on préfère un badge en trop à une réponse
 * que le client ne verrait jamais.
 */
function unread(
  messages: ShopMessage[],
  readId: string | null | undefined,
  from: ShopMessageAuthor,
): number {
  const list = messages ?? [];
  if (!readId) return list.filter((message) => message.author === from).length;
  const index = list.findIndex((message) => message.id === readId);
  if (index < 0) return list.filter((message) => message.author === from).length;
  return list.slice(index + 1).filter((message) => message.author === from).length;
}

function byRecent(a: ShopConversation, b: ShopConversation): number {
  return (
    new Date(b.lastMessageAt ?? b.updatedAt).getTime() -
    new Date(a.lastMessageAt ?? a.updatedAt).getTime()
  );
}

function cleanBody(value: string): string {
  const body = (value ?? '').trim();
  if (body.length < 1) {
    throw new BadRequestException('Écrivez un message avant d’envoyer.');
  }
  if (body.length > MAX_BODY) {
    throw new BadRequestException(
      `Message trop long : ${MAX_BODY} caractères au maximum.`,
    );
  }
  return body;
}
