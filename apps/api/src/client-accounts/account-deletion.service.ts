import {
  ConflictException,
  ForbiddenException,
  HttpStatus,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PushService } from '../notifications/push.service.js';
import { documentStore } from '../common/document-store.js';
import { FirebaseAccountsService } from '../firebase/firebase-accounts.service.js';
import { FirebaseAuthService } from '../firebase/auth.service.js';
import { COLLECTIONS } from '../firebase/firestore.helpers.js';
import { FirestoreService } from '../firebase/firestore.service.js';
import { newId, patchOne, readAll } from '../firebase/firestore.utils.js';
import { MailerService } from '../notifications/mailer.service.js';
import { accountDeletedEmail } from '../notifications/notification-templates.js';
import { ShopVendorService } from '../shop/shop-vendor.service.js';
import type { ShopConversation } from '../shop/shop-messages.service.js';
import type { OrderRecord } from '../shop/shop.service.js';
import type { SupportThread } from '../support/support.service.js';
import type { CustomerAccountDoc, DeliveryRequestDoc } from './client-accounts.service.js';

/** Raison d'un refus : l'écran la traduit dans la langue du client. */
export type DeletionBlock =
  | 'REAUTH_REQUIRED'
  | 'ACCOUNT_STAFF'
  | 'ACCOUNT_SHOP'
  | 'ACCOUNT_PARCELS'
  | 'ACCOUNT_ORDERS';

const MESSAGES: Record<DeletionBlock, string> = {
  REAUTH_REQUIRED: 'Saisissez votre mot de passe pour confirmer la suppression.',
  ACCOUNT_STAFF:
    'Ce compte appartient au personnel : seul un super administrateur peut le retirer.',
  ACCOUNT_SHOP: 'Ce compte gère une boutique. Écrivez-nous pour la fermer d’abord.',
  ACCOUNT_PARCELS:
    'Un colis est encore en route. Vous pourrez supprimer votre compte après sa livraison.',
  ACCOUNT_ORDERS:
    'Une commande est encore en cours. Vous pourrez supprimer votre compte ensuite.',
};

/** Au-delà, un téléphone laissé déverrouillé suffirait à effacer un compte. */
const RECENT_LOGIN_SECONDS = 5 * 60;
const CLOSED_SHIPMENTS = new Set(['DELIVERED', 'RETURNED', 'CANCELLED']);
const CLOSED_ORDERS = new Set(['DELIVERED', 'CANCELLED']);

type ShipmentLite = { senderId?: string; recipientId?: string; status: string };

/**
 * Suppression d'un compte client par son titulaire.
 *
 * Ce qui part : la connexion, l'e-mail, l'adresse, les demandes de livraison,
 * les échanges avec le support et l'identité dans les messages aux boutiques.
 *
 * Ce qui reste, parce que la loi l'impose au transporteur et au vendeur : les
 * dossiers de colis (avec le nom et le téléphone de l'expéditeur) et les
 * factures de commandes. Sans aucun colis, il ne reste ni nom ni téléphone.
 */
@Injectable()
export class AccountDeletionService {
  private readonly logger = new Logger(AccountDeletionService.name);

  constructor(
    private readonly firestore: FirestoreService,
    private readonly auth: FirebaseAuthService,
    private readonly logins: FirebaseAccountsService,
    private readonly vendors: ShopVendorService,
    private readonly mailer: MailerService,
    private readonly push?: PushService,
  ) {}

  async deleteOwn(user: {
    uid: string;
    email?: string | null;
    authTime?: number;
  }): Promise<{ deleted: true }> {
    const { uid } = user;
    if (!this.firestore.ready) {
      throw new ServiceUnavailableException(
        'La suppression de compte est momentanément indisponible.',
      );
    }
    if (!user.authTime || Date.now() / 1000 - user.authTime > RECENT_LOGIN_SECONDS) {
      throw new ForbiddenException(refusal('REAUTH_REQUIRED', HttpStatus.FORBIDDEN));
    }
    if (await this.auth.findMember(uid)) block('ACCOUNT_STAFF');
    if ((await this.vendors.findByOwner(uid)) || (await this.vendors.findByMember(uid))) {
      block('ACCOUNT_SHOP');
    }

    const db = this.firestore.client;
    const email = user.email?.trim().toLowerCase() || null;
    const [customers, shipments, orders] = await Promise.all([
      readAll<CustomerAccountDoc>(db, COLLECTIONS.customers),
      readAll<ShipmentLite>(db, COLLECTIONS.shipments),
      readAll<OrderRecord>(db, COLLECTIONS.shopOrders),
    ]);
    const customer = customers.find((item) => item.uid === uid) ?? null;
    const parcels = customer
      ? shipments.filter(
          (item) => item.senderId === customer.id || item.recipientId === customer.id,
        )
      : [];
    if (parcels.some((item) => !CLOSED_SHIPMENTS.has(item.status))) block('ACCOUNT_PARCELS');

    // Le téléphone ne compte pas ici : un numéro partagé en famille bloquerait
    // la suppression à cause de la commande de quelqu'un d'autre.
    const ownOrders = orders.filter((order) =>
      order.claimedUid
        ? order.claimedUid === uid
        : email !== null && (order.email ?? '').trim().toLowerCase() === email,
    );
    if (
      ownOrders.some(
        (order) =>
          !CLOSED_ORDERS.has(order.status) &&
          order.paymentStatus !== 'FAILED' &&
          order.paymentStatus !== 'EXPIRED',
      )
    ) {
      block('ACCOUNT_ORDERS');
    }

    // La connexion d'abord : si Firebase refuse, rien n'est encore effacé. Si la
    // suite échoue, le client relance — un compte déjà supprimé est accepté.
    await this.logins.deleteAccount(uid);

    if (customer) {
      const kept = parcels.length > 0;
      await patchOne(db, COLLECTIONS.customers, customer.id, {
        fullName: kept ? customer.fullName : 'Compte supprimé',
        phone: kept ? customer.phone : '',
        searchKey: kept ? `${customer.fullName} ${customer.phone}`.toLowerCase() : '',
        email: null,
        address: null,
        city: null,
        taxId: null,
        emailVerification: null,
        uid: null,
        isActive: false,
        deletedAt: new Date(),
        deletedUid: uid,
        updatedAt: new Date(),
      });
    }
    await this.eraseExchanges(uid);
    await this.push?.forgetUser(uid);
    for (const order of ownOrders) {
      if (order.claimedUid) await patchOne(db, COLLECTIONS.shopOrders, order.id, { claimedUid: null });
    }

    await this.trace(customer?.id ?? uid);
    if (email) {
      void this.mailer
        .send({ to: email, ...accountDeletedEmail(), category: 'account', retry: false })
        .catch(() => undefined);
    }
    this.logger.log(`Compte client supprimé par son titulaire (${uid}).`);
    return { deleted: true };
  }

  /** Demandes, support et messages aux boutiques. */
  private async eraseExchanges(uid: string): Promise<void> {
    const store = <T extends { id: string }>(name: string) =>
      documentStore<T>(name, true, () => this.firestore.client);

    const requests = store<DeliveryRequestDoc & { id: string }>(COLLECTIONS.deliveryRequests);
    for (const item of await requests.list()) {
      if (item.uid === uid) await requests.remove(item.id);
    }

    const threads = store<SupportThread>(COLLECTIONS.supportThreads);
    for (const thread of await threads.list()) {
      if (thread.uid !== uid) continue;
      // Une réclamation porte sur un colis : elle suit le sort de son dossier.
      if (!thread.claim) await threads.remove(thread.id);
      else await threads.put(thread.id, { uid: '' }, { merge: true });
    }

    const conversations = store<ShopConversation>(COLLECTIONS.shopConversations);
    for (const item of await conversations.list()) {
      if (item.clientUid !== uid) continue;
      await conversations.put(
        item.id,
        {
          clientUid: '',
          clientName: 'Compte supprimé',
          clientEmail: null,
          messages: item.messages.map((message) =>
            message.author === 'CLIENT'
              ? { ...message, authorName: 'Compte supprimé' }
              : message,
          ),
        },
        { merge: true },
      );
    }
  }

  private async trace(target: string): Promise<void> {
    const id = newId();
    await this.firestore.client
      .collection(COLLECTIONS.audit)
      .doc(id)
      .set({
        id,
        action: 'customer.delete',
        target,
        fields: [],
        actorId: null,
        actorName: null,
        actorRole: null,
        createdAt: new Date(),
      })
      .catch(() => undefined);
  }
}

function refusal(code: DeletionBlock, statusCode: HttpStatus) {
  return { statusCode, code, message: MESSAGES[code] };
}

function block(code: DeletionBlock): never {
  throw new ConflictException(refusal(code, HttpStatus.CONFLICT));
}
