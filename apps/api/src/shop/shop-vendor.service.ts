import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { FirestoreService } from '../firebase/firestore.service.js';
import { FirebaseAccountsService } from '../firebase/firebase-accounts.service.js';
import { COLLECTIONS } from '../firebase/firestore.helpers.js';
import { MailerService, type MailCategory } from '../notifications/mailer.service.js';
import type { Mail } from '../notifications/mail-layout.js';
import { publicSiteUrl } from '../common/public-site.js';
import { FxService } from '../payments/fx.service.js';
import { toGatewayMinor } from '../payments/gateway-countries.js';
import {
  MonerailsService,
  settledCheckout,
  settledStatus,
} from '../payments/monerails.service.js';
import {
  shopReceivedEmail,
  shopReviewEmail,
  shopToReviewEmail,
  subscriptionReminderEmail,
  subscriptionResultEmail,
  vendorInviteEmail,
} from '../notifications/notification-templates.js';
import { documentStore } from '../common/document-store.js';
import { newId } from '../firebase/firestore.utils.js';
import { randomBytes } from 'node:crypto';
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
 * de l'achat et la part de commission. Le fournisseur ne voit que les commandes
 * payées (ou à encaisser au retrait) contenant un de ses articles, avec de quoi
 * joindre le client ; le statut global reste à l'opérateur.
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
  /** Bannière de la vitrine (photo de couverture), ou rien. */
  bannerUrl: string | null;
  /** Accent visuel `#RRGGBB` de la vitrine, ou rien. */
  accentColor: string | null;
  /** Abonnement manuel (échéance, paiement en attente, historique). */
  subscription?: VendorSubscription;
  /** Dernier rappel envoyé (`échéance:étape`). */
  subscriptionReminder?: string | null;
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
  bannerUrl?: string | null;
  accentColor?: string | null;
  city: string;
  country: string | null;
  pickupInfo: string;
  currency: string;
  /**
   * Adresse de contact publiée par la boutique.
   *
   * Distincte de `ownerEmail` : c'est celle que le vendeur accepte de voir
   * affichée au public, et c'est là que partent les questions des clients.
   */
  email?: string | null;
};

/**
 * Membre de l'équipe d'une boutique.
 *
 * Distinct de l'équipe boutique globale (`shop_staff`, côté opérateur) : ici,
 * c'est le **vendeur** qui compose son équipe. On n'ajoute pas de nouveau
 * compte — on rattache une fiche `users` existante (membre du personnel) à la
 * boutique, avec des droits bornés.
 */
/**
 * Invitation d'un membre d'équipe.
 *
 * Le propriétaire saisit le nom et l'e-mail du futur membre ; l'API garde une
 * invitation portant un **code court** (huit caractères, sans voyelles
 * confondables). Le collègue ouvre la page d'activation, saisit ce code, choisit
 * son mot de passe : son compte Firebase est créé et le code est consommé.
 *
 * Pourquoi un code plutôt qu'un lien signé : il se dicte au téléphone et
 * s'écrit sur un bout de papier au comptoir, ce qui correspond à l'usage réel
 * d'une boutique. Le code expire (sept jours) et n'ouvre qu'une fois.
 */
export type VendorInviteRecord = {
  id: string;
  vendorId: string;
  /** Code à dicter au membre, en majuscules sans tirets. */
  code: string;
  email: string;
  fullName: string;
  role: 'MANAGER' | 'PREPARER' | 'SUPPORT';
  canManageProducts: boolean;
  canManageOrders: boolean;
  canManageSettings: boolean;
  /** Date d'expiration (ISO) : passé ce délai, le code ne vaut plus rien. */
  expiresAt: string;
  usedAt: Date | null;
  createdAt: Date;
};

/** Alphabet sans I, O, 0 et 1 : un code se lit au téléphone sans hésitation. */
const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Code à huit caractères, tiré au sort (crypto, pas Math.random). */
export function inviteCode(): string {
  const bytes = randomBytes(8);
  return Array.from(bytes, (byte) => INVITE_ALPHABET[byte % INVITE_ALPHABET.length]).join('');
}

export type VendorMemberRecord = {
  id: string;
  vendorId: string;
  /** Fiche `users` du membre rattaché : la source de vérité des droits réels. */
  memberId: string;
  /**
   * Compte Firebase du membre, quand il en a un.
   *
   * Les premiers rattachements pointaient vers une fiche `users` sans compte :
   * le membre figurait dans l'équipe mais ne pouvait pas se connecter. Depuis
   * l'invitation par code, on note aussi l'`uid` et l'e-mail de connexion, et
   * c'est cet uid qui ouvre le back-office.
   */
  memberUid?: string | null;
  memberEmail?: string | null;
  /**
   * Code d'accès initial (huit caractères), remis au membre pour sa première
   * connexion. Vide une fois le mot de passe choisi : il ne sert qu'une fois.
   */
  inviteCode?: string | null;
  /** Vrai tant que le membre n'a pas choisi son propre mot de passe. */
  pendingActivation?: boolean;
  /** Devise de la boutique au moment du rattachement (factures, clients). */
  invitedAt?: Date | null;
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

/**
 * Abonnement manuel d'une boutique : le vendeur envoie une référence de
 * paiement (virement ou Mobile Money), l'administration la valide. Zéro
 * passerelle automatique, zéro clé API.
 */
export type VendorSubscription = {
  /** Date d'échéance, `YYYY-MM-DD`. Absente tant que rien n'a été payé. */
  paidUntil?: string;
  /** Paiement en attente de validation (référence manuelle ou Mobile Money). */
  pending?: {
    reference: string;
    at: string;
    /** D'où vient la tentative : dépôt manuel ou push MonéRails. */
    source?: 'manual' | 'monerails' | null;
    /** Identifiant de collection MonéRails (pour le webhook). */
    collectionId?: string | null;
    /** Page de paiement à rouvrir, hors du Congo. */
    url?: string | null;
  } | null;
  /**
   * Demandes Mobile Money dont l'issue n'est pas encore connue.
   *
   * Un vendeur qui relance la demande, ou dépose une référence entre-temps,
   * peut quand même valider la première : ce paiement doit être reconnu.
   */
  openCollections?: string[] | null;
  /** Dernières validations (les plus récentes en tête, 10 max). */
  history?: { at: string; reference: string; paidUntil: string }[];
};

/** Configuration globale de l'abonnement, posée par la direction. */
export type SubscriptionConfig = {
  /** Montant mensuel en centimes (affiché au vendeur, converti en unités). */
  amountCents: number;
  currency: string;
  /** Mode d'emploi de paiement affiché au vendeur (compte, canal, message). */
  instructions: string;
  /** Faux = l'abonnement n'est pas encore demandé (carte masquée). */
  active: boolean;
  /** Ferme la vitrine d'une boutique impayée ; elle rouvre au paiement. */
  enforce: boolean;
  trialDays: number;
  graceDays: number;
  /** Jour d'activation : les boutiques déjà là ont l'essai à partir de lui. */
  since: string | null;
};

export const DEFAULT_SUBSCRIPTION_CONFIG: SubscriptionConfig = {
  amountCents: 0,
  currency: 'USD',
  instructions: '',
  active: false,
  enforce: false,
  trialDays: 30,
  graceDays: 5,
  since: null,
};

/** Où en est une boutique : échéance, fermeture, et si elle est déjà fermée. */
export function subscriptionTerms(
  vendor: Pick<VendorRecord, 'createdAt' | 'subscription'>,
  config: SubscriptionConfig,
  today = todayIso(),
): { trial: boolean; dueOn: string; closesOn: string; blocked: boolean } {
  const paidUntil = vendor.subscription?.paidUntil;
  const created = new Date(vendor.createdAt).toISOString().slice(0, 10);
  const start = config.since && config.since > created ? config.since : created;
  const dueOn = paidUntil ?? addDays(start, config.trialDays);
  const closesOn = addDays(dueOn, config.graceDays);
  return {
    trial: !paidUntil && today <= dueOn,
    dueOn,
    closesOn,
    blocked: config.active && config.enforce && config.amountCents > 0 && today > closesOn,
  };
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function addDays(iso: string, days: number): string {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Ajoute un mois à une date ISO, en restant sur le même jour du mois. */
function addOneMonth(iso: string): string {
  const base = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(base.getTime())) return todayIso();
  const month = base.getUTCMonth();
  base.setUTCMonth(month + 1);
  // 31 janvier + 1 mois : certains calendriers débordent, on borne au
  // dernier jour du mois cible.
  if (base.getUTCMonth() !== (month + 1) % 12) {
    base.setUTCDate(0);
  }
  return base.toISOString().slice(0, 10);
}

/** Un mois de plus, à partir de l'échéance en cours si elle n'est pas passée. */
function creditMonth(sub: VendorSubscription, reference: string): VendorSubscription {
  const today = todayIso();
  const paidUntil = addOneMonth(sub.paidUntil && sub.paidUntil > today ? sub.paidUntil : today);
  return {
    ...sub,
    paidUntil,
    history: [
      { at: new Date().toISOString(), reference: reference.slice(0, 80), paidUntil },
      ...(sub.history ?? []),
    ].slice(0, 10),
  };
}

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
  constructor(
    private readonly firestore: FirestoreService,
    // Création du compte du membre invité (API REST Identity Toolkit).
    private readonly accounts: FirebaseAccountsService,
      /**
     * Mail local (SMTP de la plateforme) : validations, invitations,
     * abonnement. Facultatif — sans transport, les actions continuent sans
     * e-mail.
     */
    @Optional() private readonly mailer?: MailerService,
    /** Passerelle Mobile Money (MonéRails) pour l'abonnement en ligne. */
    @Optional() private readonly monerails?: MonerailsService,
    @Optional() private readonly fx?: FxService,
  ) {}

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

  private get inviteStore() {
    return documentStore<VendorInviteRecord>(
      COLLECTIONS.shopVendorInvites,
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
  /**
   * Boutique d'un **membre d'équipe** (pas le propriétaire).
   *
   * Le propriétaire est retrouvé par `ownerUid` ; un membre rattaché par
   * l'invitation l'est par son `uid` de connexion. Les deux ouvrent le même
   * back-office — c'est la promesse faite au vendeur : « chacun voit son
   * tableau de bord ».
   */
  async findByMember(uid: string): Promise<{ vendor: VendorRecord; member: VendorMemberRecord } | null> {
    if (!uid) return null;
    const members = await this.membersStore.list().catch(() => [] as VendorMemberRecord[]);
    const link = members.find(
      (item) => item.active !== false && item.memberUid === uid && item.pendingActivation !== true,
    );
    if (!link) return null;
    const vendor = await this.vendors.get(link.vendorId).catch(() => null);
    return vendor ? { vendor, member: link } : null;
  }

  /** Membre d'équipe rattaché à un compte de connexion. */
  async memberForUid(uid: string): Promise<{ vendor: VendorRecord; member: VendorMemberRecord } | null> {
    return this.findByMember(uid);
  }

  /**
   * Crée (ou renouvelle) une invitation d'équipe.
   *
   * Renvoyer un code pour la même adresse **remplace** l'ancien : deux codes
   * valides pour un même futur membre seraient une porte ouverte, et le
   * propriétaire qui « renvoie l'invitation » attend justement que l'ancien
   * cesse de fonctionner.
   */
  async createInvite(
    vendorId: string,
    dto: {
      email: string;
      fullName?: string;
      role?: 'MANAGER' | 'PREPARER' | 'SUPPORT';
      canManageProducts?: boolean;
      canManageOrders?: boolean;
      canManageSettings?: boolean;
    },
  ): Promise<VendorInviteRecord> {
    const email = (dto.email ?? '').trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      throw new BadRequestException('Indiquez l’adresse e-mail du collègue.');
    }

    // Un membre déjà rattaché n'a pas besoin d'un code : on le dit, plutôt que
    // de créer une seconde invitation qui échouerait à l'activation.
    const members = await this.membersStore.list().catch(() => [] as VendorMemberRecord[]);
    if (
      members.some(
        (item) =>
          item.vendorId === vendorId &&
          (item.memberEmail ?? '').toLowerCase() === email &&
          item.pendingActivation !== true,
      )
    ) {
      throw new ConflictException('Cette personne fait déjà partie de l’équipe.');
    }

    const invites = await this.inviteStore.list().catch(() => [] as VendorInviteRecord[]);
    for (const stale of invites.filter(
      (item) => item.vendorId === vendorId && item.email === email && !item.usedAt,
    )) {
      await this.inviteStore.remove(stale.id);
    }

    const now = new Date();
    const record: VendorInviteRecord = {
      id: newId(),
      vendorId,
      code: inviteCode(),
      email,
      fullName: (dto.fullName ?? '').trim().slice(0, 80),
      role: dto.role ?? 'PREPARER',
      canManageProducts: dto.canManageProducts !== false,
      canManageOrders: dto.canManageOrders !== false,
      canManageSettings: dto.canManageSettings === true,
      expiresAt: new Date(now.getTime() + 7 * 24 * 3600 * 1000).toISOString(),
      usedAt: null,
      createdAt: now,
    };
    await this.inviteStore.put(record.id, record as unknown as Record<string, unknown>, {
      merge: false,
    });
    // Identification : le membre reçoit son code d'accès par e-mail local.
    const shop = await this.get(vendorId).catch(() => null);
    if (this.mailer && shop) {
      void this.mailer
        .send({
          to: record.email,
          ...vendorInviteEmail({
            fullName: record.fullName,
            vendorName: shop.name,
            code: record.code,
            expiresAt: record.expiresAt,
          }),
          category: 'shop',
        })
        .catch(() => undefined);
    }
    return record;
  }

  /** Invitations en cours d'une boutique (jamais l'historique consommé). */
  async listInvites(vendorId: string): Promise<VendorInviteRecord[]> {
    const invites = await this.inviteStore.list().catch(() => [] as VendorInviteRecord[]);
    return invites
      .filter((item) => item.vendorId === vendorId && !item.usedAt)
      .sort((a, b) => a.email.localeCompare(b.email));
  }

  /** Annule une invitation : le code cesse immédiatement de fonctionner. */
  async cancelInvite(vendorId: string, id: string): Promise<{ deleted: true }> {
    const invite = await this.inviteStore.get(id).catch(() => null);
    if (!invite || invite.vendorId !== vendorId) {
      throw new NotFoundException('Invitation introuvable.');
    }
    await this.inviteStore.remove(id);
    return { deleted: true };
  }

  /**
   * Invitation correspondant à un code, encore valable.
   *
   * Sert à l'écran d'activation : avant de créer un compte, on veut afficher
   * « Bienvenue chez PAULE SHOP » plutôt que « code invalide ».
   */
  async inviteByCode(code: string): Promise<VendorInviteRecord> {
    const wanted = (code ?? '').trim().toUpperCase();
    const invites = await this.inviteStore.list().catch(() => [] as VendorInviteRecord[]);
    const invite = invites.find((item) => item.code.toUpperCase() === wanted && !item.usedAt);
    if (!invite || new Date(invite.expiresAt).getTime() < Date.now()) {
      throw new NotFoundException(
        'Code inconnu ou expiré. Demandez un nouveau code au responsable de la boutique.',
      );
    }
    return invite;
  }

  /**
   * Active une invitation : le membre rejoint l'équipe avec un compte.
   *
   * Écrit le rattachement (`memberUid`), marque l'invitation consommée, et
   * renvoie la boutique pour que le front redirige vers le tableau de bord.
   */
  async redeemInvite(input: {
    code: string;
    uid: string;
    email: string;
    password: string;
    fullName?: string;
  }): Promise<{ vendor: VendorRecord; member: VendorMemberRecord; invite: VendorInviteRecord }> {
    const invite = await this.inviteByCode(input.code);

    const email = input.email.trim().toLowerCase();
    if (email !== invite.email) {
      throw new BadRequestException(
        `Cette invitation est nominative : connectez-vous avec ${invite.email}.`,
      );
    }

    // Création du compte Firebase.
    //
    // Si l'adresse a déjà un compte, on **s'arrête** : sans identifiant de ce
    // compte, on écrirait un rattachement vide (`memberUid` inconnu) et la
    // personne ne pourrait jamais se connecter. Le message dit quoi faire —
    // se connecter, puis demander un rattachement par e-mail au propriétaire.
    let uid = '';
    try {
      const created = await this.accounts.createAccount({
        email,
        password: input.password,
        displayName: input.fullName || invite.fullName,
      });
      uid = created.uid;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (/EMAIL_EXISTS/i.test(message)) {
        throw new ConflictException(
          'Un compte existe déjà avec cette adresse. Connectez-vous, puis demandez au propriétaire de vous rattacher à l’équipe par e-mail.',
        );
      }
      throw error;
    }
    if (!uid) {
      throw new BadRequestException(
        'Le compte n’a pas pu être créé : réessayez dans un instant.',
      );
    }

    const attached = await this.attachMember(invite, uid, email);
    return { ...attached, invite };
  }

  /**
   * Rattache un compte **déjà connecté** via un code.
   *
   * Cas courant : la personne avait déjà un compte NATAPHIL (cliente, ou
   * ancienne employée) et reçoit un code d'équipe. Créer un second compte avec
   * la même adresse est impossible ; ici, l'identité est celle de la session
   * Firebase, donc le code ne peut pas être détourné par quelqu'un d'autre.
   */
  async redeemInviteForAccount(input: {
    code: string;
    uid: string;
    email: string | null;
  }): Promise<{ vendor: VendorRecord; member: VendorMemberRecord }> {
    const invite = await this.inviteByCode(input.code);
    const email = (input.email ?? '').trim().toLowerCase();
    if (!email || email !== invite.email) {
      throw new BadRequestException(
        `Cette invitation est nominative : connectez-vous avec ${invite.email}.`,
      );
    }
    return this.attachMember(invite, input.uid, email);
  }

  /** Écrit le rattachement et consomme le code — un seul chemin d'écriture. */
  private async attachMember(
    invite: VendorInviteRecord,
    uid: string,
    email: string,
  ): Promise<{ vendor: VendorRecord; member: VendorMemberRecord }> {
    const now = new Date();
    const member: Omit<VendorMemberRecord, 'id'> = {
      vendorId: invite.vendorId,
      memberId: uid,
      memberUid: uid,
      memberEmail: email,
      role: invite.role,
      canManageProducts: invite.canManageProducts,
      canManageOrders: invite.canManageOrders,
      canManageSettings: invite.canManageSettings,
      note: '',
      active: true,
      pendingActivation: false,
      inviteCode: null,
      createdAt: now,
      updatedAt: now,
    } as Omit<VendorMemberRecord, 'id'>;
    const id = newId();
    await this.membersStore.put(id, member as unknown as Record<string, unknown>, {
      merge: false,
    });
    await this.inviteStore.put(
      invite.id,
      { usedAt: now, updatedAt: now } as unknown as Record<string, unknown>,
      { merge: true },
    );
    const vendor = await this.vendors.get(invite.vendorId);
    if (!vendor) {
      throw new NotFoundException('Boutique introuvable pour cette invitation.');
    }
    return { vendor, member: { id, ...member } };
  }

  async listMembers(vendorId: string): Promise<VendorMemberRecord[]> {
    const items = await this.membersStore.list().catch(() => [] as VendorMemberRecord[]);
    return items
      .filter((item) => item.vendorId === vendorId)
      .sort((a, b) =>
        a.role === b.role ? a.createdAt.getTime() - b.createdAt.getTime() : a.role === 'MANAGER' ? -1 : 1,
      );
  }

  /** Comptes à prévenir : le propriétaire et son équipe, selon leurs droits. */
  async teamUids(vendorId: string, forOrders = false): Promise<string[]> {
    const [vendor, members] = await Promise.all([this.get(vendorId), this.listMembers(vendorId)]);
    return [
      vendor.ownerUid,
      ...members
        .filter((member) => !forOrders || member.canManageOrders)
        .map((member) => member.memberUid),
    ].filter((uid): uid is string => Boolean(uid));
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
      memberUid?: string | null;
      memberEmail?: string | null;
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
      memberUid: dto.memberUid ?? existing?.memberUid ?? null,
      memberEmail: dto.memberEmail?.toLowerCase() ?? existing?.memberEmail ?? null,
      pendingActivation: false,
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
    // Liste fermée : recopier l'objet reçu laissait écrire `vendorId` ou
    // `memberUid`, donc entrer dans la boutique d'un autre.
    if (dto.role !== undefined) patch.role = dto.role;
    if (dto.canManageProducts !== undefined) patch.canManageProducts = dto.canManageProducts;
    if (dto.canManageOrders !== undefined) patch.canManageOrders = dto.canManageOrders;
    if (dto.canManageSettings !== undefined) patch.canManageSettings = dto.canManageSettings;
    if (dto.note !== undefined) patch.note = dto.note.slice(0, 200);
    if (dto.active !== undefined) patch.active = dto.active;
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

  // ------------------------------------------------- abonnement (manuel)

  private get subscriptionStore() {
    return documentStore<SubscriptionConfig & { id: string }>(
      COLLECTIONS.shopSettings,
      this.firestore.ready,
      () => this.firestore.client,
    );
  }

  /** Configuration globale de l'abonnement (doc `subscription`). */
  async readSubscriptionConfig(): Promise<SubscriptionConfig> {
    const stored = await this.subscriptionStore.get('subscription').catch(() => null);
    return {
      amountCents:
        typeof stored?.amountCents === 'number' && Number.isFinite(stored.amountCents)
          ? Math.min(Math.max(0, Math.round(stored.amountCents)), 100_000_000)
          : DEFAULT_SUBSCRIPTION_CONFIG.amountCents,
      currency:
        typeof stored?.currency === 'string'
          ? stored.currency
          : DEFAULT_SUBSCRIPTION_CONFIG.currency,
      instructions:
        typeof stored?.instructions === 'string' ? stored.instructions.slice(0, 600) : '',
      active: stored?.active === true,
      enforce: stored?.enforce === true,
      trialDays: stored?.trialDays ?? DEFAULT_SUBSCRIPTION_CONFIG.trialDays,
      graceDays: stored?.graceDays ?? DEFAULT_SUBSCRIPTION_CONFIG.graceDays,
      since: stored?.since ?? null,
    };
  }

  async updateSubscriptionConfig(patch: Partial<SubscriptionConfig>): Promise<SubscriptionConfig> {
    const current = await this.readSubscriptionConfig();
    const next: SubscriptionConfig = {
      amountCents:
        patch.amountCents === undefined
          ? current.amountCents
          : Math.min(Math.max(0, Math.round(patch.amountCents)), 100_000_000),
      currency: patch.currency ?? current.currency,
      instructions: (patch.instructions ?? current.instructions).slice(0, 600),
      active: patch.active ?? current.active,
      enforce: patch.enforce ?? current.enforce,
      trialDays: patch.trialDays ?? current.trialDays,
      graceDays: patch.graceDays ?? current.graceDays,
      since: current.since,
    };
    // Activer (ou réactiver) la fermeture ne doit surprendre personne : l'essai
    // des boutiques existantes part de ce jour-là, pas de leur création.
    if (next.active && next.enforce && !(current.active && current.enforce)) next.since = todayIso();
    await this.subscriptionStore.put('subscription', { ...next, updatedAt: new Date() }, { merge: true });
    return next;
  }

  /** État d'abonnement d'un vendeur (propriétaire), avec la configuration. */
  async subscriptionForOwner(uid: string): Promise<{
    config: SubscriptionConfig;
    status: 'none' | 'current' | 'due' | 'pending';
    terms: ReturnType<typeof subscriptionTerms>;
    paidUntil?: string;
    pending?: NonNullable<VendorSubscription['pending']>;
    history?: { at: string; reference: string; paidUntil: string }[];
  }> {
    const config = await this.readSubscriptionConfig();
    const vendor = await this.refreshSubscription(await this.requireOwned(uid));
    const sub = vendor.subscription ?? {};
    const today = todayIso();
    const status: 'none' | 'current' | 'due' | 'pending' = !config.active
      ? 'none'
      : sub.pending
        ? 'pending'
        : sub.paidUntil && sub.paidUntil >= today
          ? 'current'
          : 'due';
    return {
      config,
      status,
      terms: subscriptionTerms(vendor, config),
      paidUntil: sub.paidUntil,
      pending: sub.pending ?? undefined,
      history: sub.history,
    };
  }

  /** Relit un paiement en ligne resté en attente (webhook perdu, page fermée). */
  private async refreshSubscription(vendor: VendorRecord): Promise<VendorRecord> {
    const pending = vendor.subscription?.pending;
    const id = pending?.collectionId;
    if (!id || !this.monerails?.configured) return vendor;
    try {
      const status = pending.url
        ? settledCheckout((await this.monerails.getCheckout(id)).status)
        : settledStatus((await this.monerails.getCollection(id)).status);
      if (!status) return vendor;
      await this.applySubscriptionOutcome(vendor.id, id, status);
      return await this.get(vendor.id);
    } catch {
      return vendor;
    }
  }

  /** Le propriétaire dépose la référence de son paiement. */
  async submitSubscriptionPayment(
    uid: string,
    reference: string,
  ): Promise<{ status: 'pending'; pending: NonNullable<VendorSubscription['pending']> }> {
    const config = await this.readSubscriptionConfig();
    if (!config.active) throw new BadRequestException('Abonnement non configuré.');
    const vendor = await this.requireOwned(uid);
    const pending = {
      reference: reference.trim().slice(0, 80),
      at: new Date().toISOString(),
      source: 'manual' as const,
      collectionId: null,
    };
    await this.writeSubscription(vendor.id, (sub) => ({ ...sub, pending }));
    return { status: 'pending', pending };
  }

  /** Vue administration : configuration + toutes les boutiques. */
  async adminSubscriptionView(): Promise<{
    config: SubscriptionConfig;
    shops: Array<{
      id: string;
      name: string;
      slug: string;
      status: VendorStatus;
      ownerEmail: string | null;
      dueOn: string;
      blocked: boolean;
      paidUntil?: string;
      pending?: NonNullable<VendorSubscription['pending']>;
    }>;
  }> {
    const config = await this.readSubscriptionConfig();
    const vendors = await this.list();
    return {
      config,
      shops: vendors.map((vendor) => ({
        id: vendor.id,
        name: vendor.name,
        slug: vendor.slug,
        status: vendor.status,
        ownerEmail: vendor.ownerEmail,
        dueOn: subscriptionTerms(vendor, config).dueOn,
        blocked: subscriptionTerms(vendor, config).blocked,
        paidUntil: vendor.subscription?.paidUntil,
        pending: vendor.subscription?.pending ?? undefined,
      })),
    };
  }

  /**
   * Modifie l'abonnement en une transaction.
   *
   * `mutate` renvoie `null` quand il n'y a rien à faire. Les champs effacés
   * sont écrits à `null` : Firestore fusionne en profondeur, une clé simplement
   * absente y resterait — un paiement validé redevenait « en attente ».
   */
  private async writeSubscription(
    vendorId: string,
    mutate: (sub: VendorSubscription) => VendorSubscription | null,
  ): Promise<VendorSubscription | null> {
    return this.vendors.transact(vendorId ? [vendorId] : [], (docs) => {
      const writes = new Map<string, Record<string, unknown>>();
      const vendor = docs.get(vendorId);
      const next = vendor ? mutate(vendor.subscription ?? {}) : null;
      if (next) {
        writes.set(vendorId, {
          subscription: {
            ...(next.paidUntil ? { paidUntil: next.paidUntil } : {}),
            pending: next.pending ?? null,
            openCollections: (next.openCollections ?? []).slice(-10),
            history: (next.history ?? []).slice(0, 10),
          },
          updatedAt: new Date(),
        });
      }
      return { writes, result: next };
    });
  }

  /** Validation ou refus d'un paiement en attente. */
  async validateSubscriptionPayment(
    vendorId: string,
    action: 'validate' | 'reject',
    reference?: string,
  ): Promise<{ paidUntil?: string }> {
    const vendor = await this.get(vendorId);
    const pending = vendor.subscription?.pending;
    const config = await this.readSubscriptionConfig();
    if (action === 'reject') {
      await this.writeSubscription(vendorId, (sub) => ({ ...sub, pending: null }));
      this.sendToOwner(
        vendor,
        subscriptionResultEmail({
          shopName: vendor.name,
          approved: false,
          amountCents: config.amountCents,
          currency: config.currency,
          reference: pending?.reference,
        }),
      );
      return {};
    }
    if (!pending && !reference) {
      throw new BadRequestException('Aucun paiement en attente pour cette boutique.');
    }
    const next = await this.writeSubscription(vendorId, (sub) => {
      // Relu dans la transaction : deux clics sur « Valider » ne doivent pas
      // offrir deux mois.
      if (pending && sub.pending?.reference !== pending.reference) return null;
      return { ...creditMonth(sub, reference ?? pending?.reference ?? ''), pending: null };
    });
    if (!next) throw new ConflictException('Ce paiement vient déjà d’être traité.');
    this.notifySubscriptionPaid(vendor, next, config, reference ?? pending?.reference);
    return { paidUntil: next.paidUntil };
  }

  private notifySubscriptionPaid(
    vendor: VendorRecord,
    sub: VendorSubscription,
    config: SubscriptionConfig,
    reference: string | undefined,
  ): void {
    this.sendToOwner(
      vendor,
      subscriptionResultEmail({
        shopName: vendor.name,
        approved: true,
        paidUntil: sub.paidUntil,
        amountCents: config.amountCents,
        currency: config.currency,
        reference,
      }),
    );
  }

  /**
   * Paiement d'abonnement par Mobile Money : push USSD au numéro du vendeur.
   * La validation arrive par le webhook — le dépôt manuel reste disponible
   * en secours.
   */
  async paySubscriptionOnline(
    uid: string,
    phone: string,
    country = 'CG',
    site = publicSiteUrl(),
  ): Promise<{
    status: 'pending';
    message: string | null;
    ussdCode: string | null;
    url: string | null;
  }> {
    const config = await this.readSubscriptionConfig();
    if (!config.active) throw new BadRequestException('Abonnement non configuré.');
    if (!this.monerails?.accepting) {
      throw new BadRequestException(
        'Paiement Mobile Money indisponible pour le moment : déposez la référence manuellement.',
      );
    }
    if (config.amountCents < 100) {
      throw new BadRequestException('Le montant de l’abonnement n’est pas encore défini.');
    }
    const vendor = await this.requireOwned(uid);
    const collection = await this.requestSubscriptionPayment(
      vendor,
      config,
      phone.trim(),
      country,
      site,
    );
    await this.writeSubscription(vendor.id, (sub) => ({
      ...sub,
      pending: {
        reference: collection.id,
        url: collection.url,
        at: new Date().toISOString(),
        source: 'monerails',
        collectionId: collection.id,
      },
      openCollections: [...(sub.openCollections ?? []), collection.id],
    }));
    return {
      status: 'pending',
      message: collection.message,
      ussdCode: collection.ussdCode,
      url: collection.url,
    };
  }

  /** Même règle que les commandes : téléphone au Congo, page de paiement ailleurs. */
  private async requestSubscriptionPayment(
    vendor: VendorRecord,
    config: SubscriptionConfig,
    phone: string,
    country: string,
    site: string,
  ): Promise<{ id: string; message: string | null; ussdCode: string | null; url: string | null }> {
    if (!this.fx && config.currency !== 'XAF') {
      throw new BadRequestException(
        'Le paiement Mobile Money de l’abonnement n’est ouvert qu’en francs CFA (XAF). Déposez une référence de virement en secours.',
      );
    }
    const quote = this.fx
      ? await this.fx.quote(config.amountCents, config.currency, country)
      : { country: 'CG', currency: 'XAF', amount: Math.round(config.amountCents / 100) };
    const clientReference = `sub-${vendor.id}`.slice(0, 64);
    // Chaque essai a sa clé : un nouvel envoi relance une vraie demande.
    const idempotencyKey = `sub-${vendor.id}-${newId()}`;
    if (quote.country !== 'CG') {
      const session = await this.monerails!.createCheckout({
        amountMinor: toGatewayMinor(quote.amount, quote.currency),
        currency: quote.currency,
        country: quote.country,
        title: `Abonnement ${vendor.name}`,
        clientReference,
        returnUrl: `${site}/fournisseur/reglages`,
        idempotencyKey,
      });
      return { id: session.id, message: null, ussdCode: null, url: session.url };
    }
    if (phone.length < 6) {
      throw new BadRequestException('Indiquez votre numéro Mobile Money pour payer maintenant.');
    }
    const collection = await this.monerails!.createCollection({
      amountMinor: quote.amount,
      currency: quote.currency,
      phone,
      customerName: vendor.name,
      description: `Abonnement ${vendor.name}`.slice(0, 500),
      clientReference,
      metadata: { vendor_id: vendor.id },
      idempotencyKey,
    });
    return { ...collection, url: null };
  }

  /**
   * Issue d'une collection d'abonnement (webhook, statut relu via l'API) :
   * validé → échéance +1 mois et mail ; échec → tentative levée, le dépôt
   * manuel reste possible.
   */
  async applySubscriptionOutcome(
    vendorId: string,
    collectionId: string,
    status: 'PAID' | 'FAILED' | 'EXPIRED',
  ): Promise<void> {
    const vendor = await this.get(vendorId).catch(() => null);
    if (!vendor) return;
    let credited = false;
    const next = await this.writeSubscription(vendorId, (sub) => {
      const isPending = sub.pending?.collectionId === collectionId;
      // Idempotence : une demande déjà soldée n'est plus dans la liste, un
      // webhook rejoué ne crédite donc jamais deux fois.
      if (!isPending && !sub.openCollections?.includes(collectionId)) return null;
      const settled: VendorSubscription = {
        ...sub,
        pending: isPending ? null : sub.pending,
        openCollections: (sub.openCollections ?? []).filter((id) => id !== collectionId),
      };
      credited = status === 'PAID';
      return credited ? creditMonth(settled, collectionId) : settled;
    });
    if (next && credited) {
      this.notifySubscriptionPaid(vendor, next, await this.readSubscriptionConfig(), collectionId);
    }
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

  /**
   * Qui agit, et sur quelle boutique ?
   *
   * Trois cas : le propriétaire (`ownerUid`), un membre actif de son équipe
   * (`memberUid`, invité par code), ou personne. Le drapeau `isOwner` borne ce
   * que l'équipe ne peut pas faire : gérer l'équipe, changer les réglages,
   * fermer la boutique.
   */
  async access(uid: string): Promise<{
    vendor: VendorRecord;
    member: VendorMemberRecord | null;
    isOwner: boolean;
    canManageProducts: boolean;
    canManageOrders: boolean;
    canManageSettings: boolean;
  }> {
    const owned = await this.findByOwner(uid);
    if (owned) {
      return {
        vendor: owned,
        member: null,
        isOwner: true,
        canManageProducts: true,
        canManageOrders: true,
        canManageSettings: true,
      };
    }
    const joined = await this.findByMember(uid);
    if (!joined) {
      throw new NotFoundException(
        'Aucune boutique n’est rattachée à ce compte. Créez la vôtre depuis l’espace fournisseur.',
      );
    }
    return {
      vendor: joined.vendor,
      member: joined.member,
      isOwner: false,
      canManageProducts: joined.member.canManageProducts !== false,
      canManageOrders: joined.member.canManageOrders !== false,
      canManageSettings: joined.member.canManageSettings === true,
    };
  }

  /** Lève un refus si l'appelant n'est ni propriétaire ni membre actif. */
  async requireAccess(uid: string) {
    return this.access(uid);
  }

  /** Réservé au propriétaire : équipe, réglages, ouverture de la boutique. */
  async requireOwner(uid: string): Promise<VendorRecord> {
    const vendor = await this.findByOwner(uid);
    if (!vendor) {
      throw new ForbiddenException(
        'Seul le propriétaire de la boutique peut modifier ces éléments.',
      );
    }
    return vendor;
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
    return (await this.selling())
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(toPublicVendor);
  }

  /** Une boutique publique par adresse, ou `null` si elle n'est pas visible. */
  async publicVendorBySlug(slug: string): Promise<PublicVendor | null> {
    const wanted = normaliseSlug(slug);
    if (!wanted) return null;
    const match = (await this.selling()).find((item) => item.slug === wanted);
    return match ? { ...toPublicVendor(match), email: match.email ?? null } : null;
  }

  /** Une boutique publique par identifiant (utilisé par la messagerie). */
  async publicVendorById(id: string): Promise<PublicVendor | null> {
    if (!id) return null;
    const match = (await this.selling()).find((item) => item.id === id);
    return match ? { ...toPublicVendor(match), email: match.email ?? null } : null;
  }

  /** Identifiants des boutiques visibles : borne du catalogue public. */
  async visibleVendorIds(): Promise<Set<string>> {
    return new Set((await this.selling()).map((item) => item.id));
  }

  /** Boutiques qui vendent : validées, ouvertes, abonnement en règle. */
  private async selling(): Promise<VendorRecord[]> {
    const [items, config] = await Promise.all([
      this.vendors.list().catch(() => [] as VendorRecord[]),
      this.readSubscriptionConfig(),
    ]);
    return items.filter(
      (item) =>
        item.status === 'ACTIVE' &&
        item.open !== false &&
        !subscriptionTerms(item, config).blocked,
    );
  }

  /**
   * Rappels d'abonnement : cinq jours avant l'échéance, le jour même, puis à la
   * fermeture. Chaque étape n'est écrite qu'une fois par échéance.
   */
  async remindSubscriptions(): Promise<number> {
    const config = await this.readSubscriptionConfig();
    if (!config.active || config.amountCents <= 0) return 0;
    const today = todayIso();
    let sent = 0;
    for (const vendor of await this.vendors.list()) {
      if (vendor.status !== 'ACTIVE') continue;
      const terms = subscriptionTerms(vendor, config, today);
      const stage = terms.blocked
        ? 'closed'
        : today >= terms.dueOn
          ? 'due'
          : today >= addDays(terms.dueOn, -5)
            ? 'soon'
            : null;
      if (!stage) continue;
      const mark = `${terms.dueOn}:${stage}`;
      // Marqué avant l'envoi : deux serveurs ne relancent pas deux fois.
      const fresh = await this.vendors.transact([vendor.id], (docs) => {
        const isNew = docs.get(vendor.id)?.subscriptionReminder !== mark;
        return {
          writes: new Map<string, Record<string, unknown>>(
            isNew ? [[vendor.id, { subscriptionReminder: mark }]] : [],
          ),
          result: isNew,
        };
      });
      if (!fresh) continue;
      this.sendToOwner(
        vendor,
        subscriptionReminderEmail({
          shopName: vendor.name,
          stage,
          dueOn: terms.dueOn,
          closesOn: config.enforce ? terms.closesOn : null,
          amountCents: config.amountCents,
          currency: config.currency,
        }),
      );
      sent += 1;
    }
    return sent;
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
      bannerUrl: null,
      accentColor: null,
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
    const created = { id, ...record };
    this.sendToOwner(
      created,
      shopReceivedEmail({ name: created.name, approved: created.status === 'ACTIVE' }),
    );
    if (created.status === 'PENDING') {
      void this.mailer?.sendToTeam(shopToReviewEmail(created)).catch(() => undefined);
    }
    return created;
  }

  /** Mise à jour par le propriétaire : jamais le statut ni la commission. */
  async updateOwn(uid: string, dto: UpdateVendorDto): Promise<VendorRecord> {
    const vendor = await this.requireOwned(uid);
    return this.applyPatch(vendor, {
      name: dto.name,
      description: dto.description,
      logoUrl: dto.logoUrl,
      bannerUrl: dto.bannerUrl,
      accentColor: dto.accentColor,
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

  /** Efface la fiche. Les contrôles sont dans `ShopService.deleteVendor`. */
  async remove(id: string): Promise<void> {
    await this.vendors.remove(id);
  }

  /** Décision de la direction : valider, suspendre, remettre en attente. */
  async review(id: string, reviewer: string, dto: ReviewVendorDto): Promise<VendorRecord> {
    const vendor = await this.get(id);
    const updated = await this.applyPatch(vendor, {
      status: dto.status,
      commissionBps: dto.commissionBps,
      reviewNote: dto.note ?? '',
      reviewedAt: new Date(),
      reviewedBy: reviewer,
    });
    // Le fournisseur doit savoir, à chaque décision, où en est sa boutique.
    if (dto.status === 'ACTIVE' || dto.status === 'SUSPENDED') {
      this.sendToOwner(
        updated,
        shopReviewEmail({
          name: updated.name,
          approved: dto.status === 'ACTIVE',
          note: dto.note ?? null,
        }),
      );
    }
    return updated;
  }

  /**
   * Envoie un e-mail au propriétaire de la boutique (compte, puis contact
   * publié en secours). Sans transport configuré, l'action continue : le mail
   * est un complément, jamais un frein.
   */
  sendToOwner(vendor: VendorRecord, mail: Mail, category: MailCategory = 'shop'): void {
    const to = vendor.ownerEmail ?? vendor.email;
    if (!this.mailer || !to) return;
    void this.mailer.send({ to, ...mail, category }).catch(() => undefined);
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
    if (typeof patch.bannerUrl === 'string') clean.bannerUrl = patch.bannerUrl.trim() || null;
    if (typeof patch.accentColor === 'string') {
      const color = patch.accentColor.trim();
      clean.accentColor = /^#[0-9a-fA-F]{6}$/.test(color) ? color.toLowerCase() : null;
    }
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
    bannerUrl: vendor.bannerUrl ?? null,
    accentColor: vendor.accentColor ?? null,
    city: vendor.city ?? '',
    country: vendor.country ?? null,
    pickupInfo: vendor.pickupInfo ?? '',
    currency: vendor.currency ?? 'USD',
  };
}
