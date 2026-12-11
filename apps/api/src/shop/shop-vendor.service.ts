import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { FirestoreService } from '../firebase/firestore.service.js';
import { COLLECTIONS } from '../firebase/firestore.helpers.js';
import { documentStore } from '../common/document-store.js';
import { newId } from '../firebase/firestore.utils.js';
import {
  ReviewVendorDto,
  UpdateVendorDto,
  VendorApplicationDto,
  type VendorStatus,
} from './shop.dto.js';

/**
 * Boutiques des fournisseurs.
 *
 * Le principe : **un fournisseur gère son catalogue, la plateforme garde les
 * commandes**. Une commande reste un document unique dans `shop_orders` ; on y
 * range, par article, l'identifiant de la boutique vendeuse, son nom au moment
 * de l'achat et la part de commission. Le fournisseur ne voit donc jamais la
 * commande elle-même : il reçoit une vue « à préparer », sans le nom, le
 * téléphone ni l'adresse du client (`vendorOrders`). C'est la décision prise
 * pour cette plateforme : toute la relation client passe par l'opérateur.
 *
 * Trois garde-fous tenus ici :
 *  - une boutique n'est visible qu'après validation (`status = ACTIVE`) ;
 *  - un fournisseur ne touche que **sa** boutique (`ownerUid`) ;
 *  - une commission absente vaut le taux par défaut, jamais un prix modifié.
 */

export type VendorRecord = {
  id: string;
  /** Compte Firebase du propriétaire : la seule personne qui gère la boutique. */
  ownerUid: string;
  ownerEmail: string | null;
  name: string;
  slug: string;
  status: VendorStatus;
  description: string;
  logoUrl: string | null;
  contactName: string;
  phone: string;
  email: string | null;
  city: string;
  country: string | null;
  /** Où le client retire les articles de cette boutique. */
  pickupInfo: string;
  currency: string;
  /** Boutique fermée par son fournisseur : catalogue masqué, données gardées. */
  open: boolean;
  /** Taux de commission en points de base (500 = 5 %). */
  commissionBps: number;
  /** Motif de la dernière décision de la direction. */
  reviewNote: string;
  reviewedAt: Date | null;
  reviewedBy: string | null;
  createdAt: Date;
  updatedAt: Date;
};

/** Ce que la vitrine affiche d'une boutique. */
export type PublicVendor = {
  id: string;
  name: string;
  slug: string;
  description: string;
  logoUrl: string | null;
  city: string;
  country: string | null;
  pickupInfo: string;
  currency: string;
};

/**
 * Membre de l'équipe d'une boutique.
 *
 * Distinct de l'équipe boutique globale (`shop_staff`, côté opérateur) : ici,
 * c'est le **vendeur** qui compose son équipe. On n'ajoute pas de nouveau
 * compte — on rattache une fiche `users` existante (membre du personnel) à la
 * boutique, avec des droits bornés.
 */
export type VendorMemberRecord = {
  id: string;
  vendorId: string;
  /** Fiche `users` du membre rattaché : la source de vérité des droits réels. */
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

/** Commission par défaut quand la direction n'a rien fixé : 5 %. */
export const DEFAULT_COMMISSION_BPS = 500;

/** Réglages de la place de marché (un seul document, `marketplace`). */
export type MarketplaceSettings = {
  /** Une boutique devient-elle visible sans validation ? Jamais par défaut. */
  autoApprove: boolean;
  /** Taux appliqué aux nouvelles boutiques (points de base). */
  defaultCommissionBps: number;
};

export const DEFAULT_MARKETPLACE_SETTINGS: MarketplaceSettings = {
  autoApprove: false,
  defaultCommissionBps: DEFAULT_COMMISSION_BPS,
};

/** Caractères acceptés dans une adresse de boutique. */
export function normaliseSlug(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

/** Commission en centimes, arrondie au centime inférieur. */
export function commissionOf(totalCents: number, bps: number): number {
  if (!Number.isFinite(totalCents) || totalCents <= 0) return 0;
  if (!Number.isFinite(bps) || bps <= 0) return 0;
  return Math.floor((totalCents * Math.min(bps, 10_000)) / 10_000);
}

@Injectable()
export class ShopVendorService {
  constructor(private readonly firestore: FirestoreService) {}

  private get vendors() {
    return documentStore<VendorRecord>(
      COLLECTIONS.shopVendors,
      this.firestore.ready,
      () => this.firestore.client,
    );
  }

  private get settingsStore() {
    return documentStore<MarketplaceSettings & { id: string }>(
      COLLECTIONS.shopSettings,
      this.firestore.ready,
      () => this.firestore.client,
    );
  }

  private get membersStore() {
    return documentStore<VendorMemberRecord>(
      COLLECTIONS.shopVendorMembers,
      this.firestore.ready,
      () => this.firestore.client,
    );
  }

  // ------------------------------------------------------------------ équipe

  /** Équipe d'une boutique, telle que son propriétaire la voit. */
  async listMembers(vendorId: string): Promise<VendorMemberRecord[]> {
    const items = await this.membersStore.list().catch(() => [] as VendorMemberRecord[]);
    return items
      .filter((item) => item.vendorId === vendorId)
      .sort((a, b) =>
        a.role === b.role ? a.createdAt.getTime() - b.createdAt.getTime() : a.role === 'MANAGER' ? -1 : 1,
      );
  }

  /** Rattache une fiche `users` à la boutique, ou met à jour ses droits. */
  async addMember(
    vendorId: string,
    dto: {
      memberId: string;
      role?: 'MANAGER' | 'PREPARER' | 'SUPPORT';
      canManageProducts?: boolean;
      canManageOrders?: boolean;
      canManageSettings?: boolean;
      note?: string;
    },
  ): Promise<VendorMemberRecord> {
    const memberId = (dto.memberId ?? '').trim();
    if (!memberId) {
      throw new BadRequestException('Choisissez un membre du personnel à rattacher.');
    }
    const items = await this.membersStore.list().catch(() => [] as VendorMemberRecord[]);
    const existing = items.find(
      (item) => item.vendorId === vendorId && item.memberId === memberId,
    );

    const now = new Date();
    const record: VendorMemberRecord = {
      id: existing?.id ?? newId(),
      vendorId,
      memberId,
      role: dto.role ?? existing?.role ?? 'PREPARER',
      canManageProducts: dto.canManageProducts ?? existing?.canManageProducts ?? true,
      canManageOrders: dto.canManageOrders ?? existing?.canManageOrders ?? true,
      canManageSettings: dto.canManageSettings ?? existing?.canManageSettings ?? false,
      note: (dto.note ?? existing?.note ?? '').slice(0, 200),
      active: true,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    await this.membersStore.put(record.id, record as unknown as Record<string, unknown>, {
      merge: false,
    });
    return record;
  }

  async updateMember(
    vendorId: string,
    id: string,
    dto: {
      role?: 'MANAGER' | 'PREPARER' | 'SUPPORT';
      canManageProducts?: boolean;
      canManageOrders?: boolean;
      canManageSettings?: boolean;
      note?: string;
      active?: boolean;
    },
  ): Promise<VendorMemberRecord> {
    const existing = await this.membersStore.get(id);
    if (!existing || existing.vendorId !== vendorId) {
      throw new NotFoundException('Membre d’équipe introuvable.');
    }
    const patch: Record<string, unknown> = { updatedAt: new Date() };
    for (const [key, value] of Object.entries(dto)) {
      if (value !== undefined) patch[key] = value;
    }
    await this.membersStore.put(id, patch, { merge: true });
    return { ...existing, ...(patch as Partial<VendorMemberRecord>), id };
  }

  async removeMember(vendorId: string, id: string): Promise<{ deleted: true }> {
    const existing = await this.membersStore.get(id);
    if (!existing || existing.vendorId !== vendorId) {
      throw new NotFoundException('Membre d’équipe introuvable.');
    }
    await this.membersStore.remove(id);
    return { deleted: true };
  }

  // --------------------------------------------------------------- réglages

  async readMarketplaceSettings(): Promise<MarketplaceSettings> {
    const stored = await this.settingsStore.get('marketplace').catch(() => null);
    return {
      autoApprove: stored?.autoApprove ?? DEFAULT_MARKETPLACE_SETTINGS.autoApprove,
      defaultCommissionBps:
        typeof stored?.defaultCommissionBps === 'number' &&
        Number.isFinite(stored.defaultCommissionBps)
          ? Math.min(Math.max(0, Math.round(stored.defaultCommissionBps)), 10_000)
          : DEFAULT_MARKETPLACE_SETTINGS.defaultCommissionBps,
    };
  }

  async updateMarketplaceSettings(
    patch: Partial<MarketplaceSettings>,
  ): Promise<MarketplaceSettings> {
    const current = await this.readMarketplaceSettings();
    const next: MarketplaceSettings = {
      autoApprove: patch.autoApprove ?? current.autoApprove,
      defaultCommissionBps:
        patch.defaultCommissionBps === undefined
          ? current.defaultCommissionBps
          : Math.min(Math.max(0, Math.round(patch.defaultCommissionBps)), 10_000),
    };
    await this.settingsStore.put('marketplace', { ...next, updatedAt: new Date() }, { merge: true });
    return next;
  }

  // ------------------------------------------------------------- lecture

  /** Toutes les boutiques, pour la direction. */
  async list(): Promise<VendorRecord[]> {
    const items = await this.vendors.list().catch(() => [] as VendorRecord[]);
    return items.sort((a, b) => {
      // Les demandes en attente d'abord : c'est ce qu'il y a à faire.
      const rank = (status: VendorStatus) => (status === 'PENDING' ? 0 : status === 'ACTIVE' ? 1 : 2);
      return rank(a.status) - rank(b.status) || a.name.localeCompare(b.name);
    });
  }

  async get(id: string): Promise<VendorRecord> {
    const vendor = await this.vendors.get(id).catch(() => null);
    if (!vendor) throw new NotFoundException('Boutique introuvable.');
    return vendor;
  }

  async findByOwner(uid: string): Promise<VendorRecord | null> {
    if (!uid) return null;
    const items = await this.vendors.list().catch(() => [] as VendorRecord[]);
    return items.find((item) => item.ownerUid === uid) ?? null;
  }

  /** Lève un refus explicite quand l'appelant ne possède pas la boutique. */
  async requireOwned(uid: string): Promise<VendorRecord> {
    const vendor = await this.findByOwner(uid);
    if (!vendor) {
      throw new NotFoundException(
        'Aucune boutique n’est rattachée à ce compte. Créez la vôtre depuis l’espace fournisseur.',
      );
    }
    return vendor;
  }

  /** Boutiques visibles sur la vitrine : validées et ouvertes. */
  async publicVendors(): Promise<PublicVendor[]> {
    const items = await this.vendors.list().catch(() => [] as VendorRecord[]);
    return items
      .filter((item) => item.status === 'ACTIVE' && item.open !== false)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(toPublicVendor);
  }

  /** Une boutique publique par adresse, ou `null` si elle n'est pas visible. */
  async publicVendorBySlug(slug: string): Promise<PublicVendor | null> {
    const wanted = normaliseSlug(slug);
    if (!wanted) return null;
    const items = await this.vendors.list().catch(() => [] as VendorRecord[]);
    const match = items.find(
      (item) => item.slug === wanted && item.status === 'ACTIVE' && item.open !== false,
    );
    return match ? toPublicVendor(match) : null;
  }

  /** Identifiants des boutiques visibles : borne du catalogue public. */
  async visibleVendorIds(): Promise<Set<string>> {
    const items = await this.vendors.list().catch(() => [] as VendorRecord[]);
    return new Set(
      items
        .filter((item) => item.status === 'ACTIVE' && item.open !== false)
        .map((item) => item.id),
    );
  }

  // ----------------------------------------------------------- inscription

  /**
   * Création de la boutique par le fournisseur lui-même.
   *
   * Le statut de départ dépend du réglage de la place de marché, mais il est
   * `PENDING` par défaut : sans validation, une boutique n'apparaît pas dans
   * la vitrine et ses articles n'y sont pas listés non plus.
   */
  async apply(uid: string, email: string | null, dto: VendorApplicationDto): Promise<VendorRecord> {
    const existing = await this.findByOwner(uid);
    if (existing) {
      throw new ConflictException('Ce compte possède déjà une boutique.');
    }

    const slug = normaliseSlug(dto.slug);
    if (slug.length < 2) {
      throw new BadRequestException(
        'Adresse de boutique invalide : utilisez des lettres, des chiffres et des tirets.',
      );
    }
    const items = await this.vendors.list().catch(() => [] as VendorRecord[]);
    if (items.some((item) => item.slug === slug)) {
      throw new ConflictException('Cette adresse de boutique est déjà prise.');
    }

    const settings = await this.readMarketplaceSettings();
    const now = new Date();
    const record: Omit<VendorRecord, 'id'> = {
      ownerUid: uid,
      ownerEmail: email,
      name: dto.name.trim(),
      slug,
      status: settings.autoApprove ? 'ACTIVE' : 'PENDING',
      description: dto.description?.trim() ?? '',
      logoUrl: dto.logoUrl?.trim() || null,
      contactName: dto.contactName?.trim() ?? '',
      phone: dto.phone?.trim() ?? '',
      email: dto.email?.trim().toLowerCase() || email,
      city: dto.city?.trim() ?? '',
      country: dto.country?.trim().toUpperCase() || null,
      pickupInfo: '',
      currency: dto.currency ?? 'USD',
      open: true,
      commissionBps: settings.defaultCommissionBps,
      reviewNote: '',
      reviewedAt: settings.autoApprove ? now : null,
      reviewedBy: settings.autoApprove ? 'automatique' : null,
      createdAt: now,
      updatedAt: now,
    };

    const id = newId();
    await this.vendors.put(id, record as unknown as Record<string, unknown>, { merge: false });
    return { id, ...record };
  }

  /** Mise à jour par le propriétaire : jamais le statut ni la commission. */
  async updateOwn(uid: string, dto: UpdateVendorDto): Promise<VendorRecord> {
    const vendor = await this.requireOwned(uid);
    return this.applyPatch(vendor, {
      name: dto.name,
      description: dto.description,
      logoUrl: dto.logoUrl,
      contactName: dto.contactName,
      phone: dto.phone,
      email: dto.email,
      city: dto.city,
      country: dto.country,
      pickupInfo: dto.pickupInfo,
      currency: dto.currency,
      open: dto.open,
    });
  }

  /** Décision de la direction : valider, suspendre, remettre en attente. */
  async review(id: string, reviewer: string, dto: ReviewVendorDto): Promise<VendorRecord> {
    const vendor = await this.get(id);
    return this.applyPatch(vendor, {
      status: dto.status,
      commissionBps: dto.commissionBps,
      reviewNote: dto.note ?? '',
      reviewedAt: new Date(),
      reviewedBy: reviewer,
    });
  }

  /**
   * Applique un changement partiel.
   *
   * Une valeur `undefined` garde l'existant ; une chaîne vide efface. La
   * validation porte sur le résultat (adresse unique, taux borné) et non sur
   * l'entrée seule : renommer une boutique ne doit pas la faire disparaître du
   * catalogue.
   */
  private async applyPatch(
    vendor: VendorRecord,
    patch: Record<string, unknown>,
  ): Promise<VendorRecord> {
    const clean: Record<string, unknown> = { updatedAt: new Date() };

    const stringFields: [keyof VendorRecord, number][] = [
      ['name', 80],
      ['description', 400],
      ['contactName', 120],
      ['phone', 32],
      ['city', 120],
      ['pickupInfo', 400],
    ];
    for (const [field, max] of stringFields) {
      const value = patch[field];
      if (typeof value === 'string') clean[field] = value.trim().slice(0, max);
    }

    if (typeof patch.logoUrl === 'string') clean.logoUrl = patch.logoUrl.trim() || null;
    if (typeof patch.email === 'string') clean.email = patch.email.trim().toLowerCase() || null;
    if (typeof patch.country === 'string') {
      clean.country = patch.country.trim().toUpperCase().slice(0, 40) || null;
    }
    if (typeof patch.currency === 'string') clean.currency = patch.currency;
    if (typeof patch.open === 'boolean') clean.open = patch.open;

    if (typeof patch.status === 'string') {
      const status = patch.status as VendorStatus;
      if (status === 'PENDING') {
        // Une boutique suspendue peut revenir en attente ; une boutique
        // validée aussi (retour en file de relecture).
        clean.status = status;
      } else {
        clean.status = status;
      }
    }

    if (typeof patch.commissionBps === 'number' && Number.isFinite(patch.commissionBps)) {
      clean.commissionBps = Math.min(Math.max(0, Math.round(patch.commissionBps)), 10_000);
    }
    if (typeof patch.reviewNote === 'string') {
      clean.reviewNote = patch.reviewNote.trim().slice(0, 300);
    }
    if (patch.reviewedAt instanceof Date) clean.reviewedAt = patch.reviewedAt;
    if (typeof patch.reviewedBy === 'string') clean.reviewedBy = patch.reviewedBy.slice(0, 200);

    if (typeof clean.name === 'string' && clean.name.length < 2) {
      throw new BadRequestException('Le nom de la boutique doit faire au moins deux caractères.');
    }

    await this.vendors.put(vendor.id, clean, { merge: true });
    return { ...vendor, ...(clean as Partial<VendorRecord>), id: vendor.id };
  }

  /**
   * Vérifie qu'un appelant peut gérer une boutique donnée.
   *
   * Deux cas seulement : la direction (permission `settings.manage`) ou le
   * propriétaire. Aucun autre membre du personnel ne voit le catalogue d'un
   * fournisseur sans passer par la direction.
   */
  assertCanManage(vendor: VendorRecord, uid: string, isOperator: boolean): void {
    if (isOperator) return;
    if (vendor.ownerUid === uid) return;
    throw new ForbiddenException('Cette boutique appartient à un autre fournisseur.');
  }
}

/** Projection publique : jamais l'identifiant du propriétaire ni la commission. */
export function toPublicVendor(vendor: VendorRecord): PublicVendor {
  return {
    id: vendor.id,
    name: vendor.name,
    slug: vendor.slug,
    description: vendor.description ?? '',
    logoUrl: vendor.logoUrl ?? null,
    city: vendor.city ?? '',
    country: vendor.country ?? null,
    pickupInfo: vendor.pickupInfo ?? '',
    currency: vendor.currency ?? 'USD',
  };
}
