import { Injectable, NotFoundException } from '@nestjs/common';
import { FirestoreService } from '../firebase/firestore.service.js';
import { COLLECTIONS } from '../firebase/firestore.helpers.js';
import { documentStore } from '../common/document-store.js';
import { newId } from '../firebase/firestore.utils.js';
import {
  type ShopChannel,
  type ShopChannelDto,
  type ShopChannelStatus,
  type ShopSettingsDto,
  type UpdateShopStaffDto,
  type ShopStaffDto,
} from './shop.dto.js';

/**
 * Réglages, équipe et connexions de la boutique.
 *
 * Trois objets séparés des articles parce qu'ils changent à un autre rythme :
 * un article se publie tous les jours, la devise par défaut et les horaires de
 * retrait se règlent une fois. Les tenir dans `shop_products` aurait obligé à
 * décrire un document spécial au milieu des produits.
 *
 * Sécurité : le jeton d'une plateforme n'est **jamais** renvoyé. La lecture
 * dit seulement s'il existe (`hasToken`), de quoi savoir si la connexion est
 * configurée sans pouvoir l'exfiltrer depuis un navigateur compromis.
 */

export type ShopSettings = {
  enabled: boolean;
  tagline: string;
  intro: string;
  defaultCurrency: string;
  deliveryFeeCents: number;
  freeDeliveryFromCents: number;
  pickupInfo: string;
  preparationDelay: string;
  pickupHours: string;
  confirmationMessage: string;
  whatsapp: string;
  email: string;
  terms: string;
  onlinePaymentEnabled: boolean;
  paymentNote: string;
};

export type ShopStaffRecord = {
  id: string;
  memberId: string;
  role: 'MANAGER' | 'PREPARER' | 'SUPPORT';
  canManageProducts: boolean;
  canManageOrders: boolean;
  canManageSettings: boolean;
  note: string;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
};

export type ShopChannelRecord = {
  id: string;
  channel: ShopChannel;
  status: ShopChannelStatus;
  shopId: string;
  feedUrl: string;
  token: string | null;
  accountName: string;
  note: string;
  enabled: boolean;
  /** Dernier essai de connexion, pour dater un échec. */
  lastCheckAt: Date | null;
  lastCheckMessage: string | null;
  createdAt: Date;
  updatedAt: Date;
};

/** Ce que l'écran d'administration voit d'une connexion : sans le jeton. */
export type ShopChannelView = Omit<ShopChannelRecord, 'token'> & { hasToken: boolean };

export const DEFAULT_SHOP_SETTINGS: ShopSettings = {
  enabled: true,
  tagline: 'Commandez en ligne, retirez au bureau ou faites-vous livrer.',
  intro:
    'Les articles sont préparés par notre équipe à Brazzaville. Vous êtes appelé pour confirmer le retrait ou la livraison.',
  defaultCurrency: 'USD',
  deliveryFeeCents: 0,
  freeDeliveryFromCents: 0,
  pickupInfo: 'Retrait à l’agence centrale de Brazzaville, du lundi au samedi.',
  preparationDelay: '24 h',
  pickupHours: 'Lundi – samedi, 8h – 18h',
  confirmationMessage:
    'Nous vous appelons pour confirmer votre commande. Gardez votre référence.',
  whatsapp: '',
  email: '',
  terms: '',
  // Le paiement en ligne n'est pas branché : la mention le dit clairement.
  onlinePaymentEnabled: false,
  paymentNote:
    'Le paiement en ligne et le Mobile Money seront bientôt disponibles. Votre commande est enregistrée et l’équipe vous contacte pour le règlement ; aucun paiement n’est encaissé sur le site.',
};

function text(value: unknown, max: number, fallback = ''): string {
  return typeof value === 'string' ? value.slice(0, max) : fallback;
}

@Injectable()
export class ShopSettingsService {
  constructor(private readonly firestore: FirestoreService) {}

  private get settingsStore() {
    return documentStore<ShopSettings & { id: string }>(
      COLLECTIONS.shopSettings,
      this.firestore.ready,
      () => this.firestore.client,
    );
  }

  private get staffStore() {
    return documentStore<ShopStaffRecord>(
      COLLECTIONS.shopStaff,
      this.firestore.ready,
      () => this.firestore.client,
    );
  }

  private get channelsStore() {
    return documentStore<ShopChannelRecord>(
      COLLECTIONS.shopChannels,
      this.firestore.ready,
      () => this.firestore.client,
    );
  }

  // -------------------------------------------------------------- réglages

  async read(): Promise<ShopSettings> {
    const stored = await this.settingsStore.get('shop').catch(() => null);
    if (!stored) return { ...DEFAULT_SHOP_SETTINGS };

    // Lecture champ par champ : un document écrit par une version antérieure
    // n'a pas les nouveaux champs, et une valeur absente ne doit pas casser
    // l'affichage d'un réglage voisin.
    return {
      enabled: stored.enabled ?? DEFAULT_SHOP_SETTINGS.enabled,
      tagline: text(stored.tagline, 240, DEFAULT_SHOP_SETTINGS.tagline),
      intro: text(stored.intro, 2000, DEFAULT_SHOP_SETTINGS.intro),
      defaultCurrency: text(
        stored.defaultCurrency,
        3,
        DEFAULT_SHOP_SETTINGS.defaultCurrency,
      ),
      deliveryFeeCents: numberOr(stored.deliveryFeeCents, 0),
      freeDeliveryFromCents: numberOr(stored.freeDeliveryFromCents, 0),
      pickupInfo: text(stored.pickupInfo, 400, DEFAULT_SHOP_SETTINGS.pickupInfo),
      preparationDelay: text(
        stored.preparationDelay,
        120,
        DEFAULT_SHOP_SETTINGS.preparationDelay,
      ),
      pickupHours: text(stored.pickupHours, 200, DEFAULT_SHOP_SETTINGS.pickupHours),
      confirmationMessage: text(
        stored.confirmationMessage,
        400,
        DEFAULT_SHOP_SETTINGS.confirmationMessage,
      ),
      whatsapp: text(stored.whatsapp, 32),
      email: text(stored.email, 160),
      terms: text(stored.terms, 4000),
      onlinePaymentEnabled: stored.onlinePaymentEnabled ?? false,
      paymentNote: text(stored.paymentNote, 400, DEFAULT_SHOP_SETTINGS.paymentNote),
    };
  }

  async update(dto: ShopSettingsDto): Promise<ShopSettings> {
    const current = await this.read();
    const patch: Record<string, unknown> = { updatedAt: new Date() };

    for (const [key, value] of Object.entries(dto)) {
      if (value !== undefined) patch[key] = value;
    }

    await this.settingsStore.put('shop', patch, { merge: true });
    return { ...current, ...(patch as Partial<ShopSettings>) };
  }

  // ---------------------------------------------------------------- équipe

  async listStaff(): Promise<ShopStaffRecord[]> {
    const items = await this.staffStore.list().catch(() => [] as ShopStaffRecord[]);
    return items.sort((a, b) => (a.role === 'MANAGER' ? -1 : b.role === 'MANAGER' ? 1 : 0));
  }

  /** Ajoute un membre, ou met à jour son rôle s'il est déjà rattaché. */
  async addStaff(dto: ShopStaffDto): Promise<ShopStaffRecord> {
    const existing = (await this.staffStore.list().catch(() => [] as ShopStaffRecord[])).find(
      (item) => item.memberId === dto.memberId,
    );

    const now = new Date();
    const record: ShopStaffRecord = {
      id: existing?.id ?? newId(),
      memberId: dto.memberId,
      role: dto.role,
      canManageProducts: dto.canManageProducts ?? true,
      canManageOrders: dto.canManageOrders ?? true,
      // Un membre ajouté ne peut pas changer les réglages de la boutique par
      // défaut : c'est un droit qui se donne explicitement.
      canManageSettings: dto.canManageSettings ?? dto.role === 'MANAGER',
      note: text(dto.note, 200),
      active: true,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    await this.staffStore.put(record.id, record as unknown as Record<string, unknown>, {
      merge: false,
    });
    return record;
  }

  async updateStaff(id: string, dto: UpdateShopStaffDto): Promise<ShopStaffRecord> {
    const existing = await this.staffStore.get(id);
    if (!existing) throw new NotFoundException('Membre introuvable.');

    const patch: Record<string, unknown> = { updatedAt: new Date() };
    if (dto.role !== undefined) patch.role = dto.role;
    if (dto.canManageProducts !== undefined) patch.canManageProducts = dto.canManageProducts;
    if (dto.canManageOrders !== undefined) patch.canManageOrders = dto.canManageOrders;
    if (dto.canManageSettings !== undefined) patch.canManageSettings = dto.canManageSettings;
    if (dto.note !== undefined) patch.note = text(dto.note, 200);
    if (dto.active !== undefined) patch.active = dto.active;

    await this.staffStore.put(id, patch, { merge: true });
    return { ...existing, ...(patch as Partial<ShopStaffRecord>), id };
  }

  async removeStaff(id: string): Promise<{ deleted: true }> {
    const existing = await this.staffStore.get(id);
    if (!existing) throw new NotFoundException('Membre introuvable.');
    await this.staffStore.remove(id);
    return { deleted: true };
  }

  /**
   * Droits boutique d'un membre, pour l'affichage.
   *
   * Un administrateur (`settings.manage`) n'a pas besoin de figurer dans
   * l'équipe boutique : l'API le laisse déjà tout faire. Cette liste sert à
   * savoir qui d'autre a le droit de publier ou de traiter une commande.
   */
  async staffFor(memberId: string): Promise<ShopStaffRecord | null> {
    const items = await this.staffStore.list().catch(() => [] as ShopStaffRecord[]);
    return items.find((item) => item.memberId === memberId && item.active) ?? null;
  }

  // ------------------------------------------------------------- plateformes

  async listChannels(): Promise<ShopChannelView[]> {
    const items = await this.channelsStore.list().catch(() => [] as ShopChannelRecord[]);
    return items
      .sort((a, b) => a.channel.localeCompare(b.channel))
      .map(({ token, ...rest }) => ({ ...rest, hasToken: Boolean(token) }));
  }

  /**
   * Enregistre une plateforme.
   *
   * Le statut est recalculé, pas saisi : un connecteur est `READY` dès qu'il a
   * un identifiant de boutique ou un jeton, sinon `DISCONNECTED`. Laisser
   * l'utilisateur choisir « connecté » sans identifiant donnerait un tableau de
   * bord qui ment.
   */
  async saveChannel(dto: ShopChannelDto): Promise<ShopChannelView> {
    const items = await this.channelsStore.list().catch(() => [] as ShopChannelRecord[]);
    const existing = items.find((item) => item.channel === dto.channel);
    const now = new Date();

    // Un champ texte vide efface la valeur ; un champ absent la conserve. Le
    // jeton suit la même règle (`token` non fourni = on garde l'ancien).
    const nextToken =
      dto.token === undefined ? (existing?.token ?? null) : dto.token.trim() || null;
    const shopId = dto.shopId === undefined ? (existing?.shopId ?? '') : dto.shopId.trim();
    const hasProof = Boolean(shopId) || Boolean(nextToken);

    const record: ShopChannelRecord = {
      id: existing?.id ?? newId(),
      channel: dto.channel,
      status: (hasProof ? 'READY' : 'DISCONNECTED') as ShopChannelStatus,
      shopId,
      feedUrl:
        dto.feedUrl === undefined
          ? (existing?.feedUrl ?? '')
          : dto.feedUrl.trim(),
      token: nextToken,
      accountName:
        dto.accountName === undefined
          ? (existing?.accountName ?? '')
          : dto.accountName.trim(),
      note: dto.note === undefined ? (existing?.note ?? '') : dto.note.trim(),
      enabled: dto.enabled ?? existing?.enabled ?? true,
      lastCheckAt: existing?.lastCheckAt ?? null,
      lastCheckMessage: existing?.lastCheckMessage ?? null,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    await this.channelsStore.put(record.id, record as unknown as Record<string, unknown>, {
      merge: false,
    });
    const { token: _token, ...rest } = record;
    return { ...rest, hasToken: Boolean(record.token) };
  }

  /**
   * Vérifie qu'un connecteur est exploitable.
   *
   * On ne contacte pas les plateformes : aucune n'expose une vérification sans
   * identifiants réels, et un faux « test réussi » ferait croire à une
   * synchronisation qui n'existe pas. On contrôle donc ce qui est vérifiable
   * ici — présence des identifiants, forme de l'adresse du flux — et on écrit
   * la date du contrôle pour que l'écran puisse dater l'état.
   */
  async testChannel(channel: ShopChannel, publicUrl: string): Promise<ShopChannelView> {
    const items = await this.channelsStore.list().catch(() => [] as ShopChannelRecord[]);
    const existing = items.find((item) => item.channel === channel);
    if (!existing) throw new NotFoundException('Plateforme non configurée.');

    const problems: string[] = [];
    if (!existing.shopId && !existing.token) {
      problems.push('ni identifiant de boutique ni jeton');
    }
    const feed = existing.feedUrl || `${publicUrl.replace(/\/$/, '')}/boutique/flux.xml`;
    if (!/^https:\/\/.+/i.test(feed)) {
      problems.push('adresse du flux invalide (https attendu)');
    }

    const message = problems.length
      ? `Configuration incomplète : ${problems.join(', ')}.`
      : 'Identifiants enregistrés. Le flux produits est prêt à être importé par la plateforme.';
    const status: ShopChannelStatus = problems.length ? 'ERROR' : 'READY';

    const checkedAt = new Date();
    await this.channelsStore.put(
      existing.id,
      { status, lastCheckAt: checkedAt, lastCheckMessage: message, updatedAt: checkedAt },
      { merge: true },
    );

    const { token: _token, ...rest } = {
      ...existing,
      status,
      lastCheckAt: checkedAt,
      lastCheckMessage: message,
    };
    return { ...rest, hasToken: Boolean(existing.token) };
  }
}

function numberOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}
