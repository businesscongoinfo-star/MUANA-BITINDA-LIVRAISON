import { CARGO_CATEGORIES, type CargoCategory } from '../common/cargo.js';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  Length,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Matches,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

/**
 * Boutique : produits publiés et commandes.
 *
 * Les prix sont en **centimes** (entier) : un prix flottant finit toujours par
 * afficher 12,000000001 sur une facture. La devise accompagne le prix parce
 * qu'une boutique transfrontalière ne peut pas supposer une seule monnaie.
 */

export const SHOP_CURRENCIES = ['USD', 'EUR', 'CDF', 'XAF', 'XOF', 'NGN'] as const;

/**
 * Un champ vidé dans un formulaire arrive en chaîne vide : il **efface** la
 * valeur. Sans cette exception, `@IsEmail` refusait tout l'enregistrement.
 */
const notEmpty = (_: object, value: unknown): boolean => value !== '';

/** Suites données par l'équipe à une commande. */
export const ORDER_STATUSES = [
  'NEW',
  'CONFIRMED',
  'PREPARING',
  'READY',
  'DELIVERED',
  'CANCELLED',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export class CreateProductDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  /** Description libre affichée sur la fiche produit. */
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100_000_000)
  priceCents!: number;

  @IsOptional()
  @IsIn(SHOP_CURRENCIES)
  currency?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  imageUrl?: string;

  /**
   * Photos supplémentaires (galerie de la fiche article).
   *
   * La première photo reste `imageUrl` : les écrans qui n'affichent qu'une
   * vignette (liste du catalogue, panier, e-mail) n'ont pas à connaître la
   * galerie.
   */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(8)
  @IsString({ each: true })
  @MaxLength(500, { each: true })
  images?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(80)
  sku?: string;

  /** Rayon du catalogue (« Café », « Emballage »…), libre. */
  @IsOptional()
  @IsString()
  @MaxLength(60)
  category?: string;

  /**
   * Catégorie de marchandise, qui décide du supplément d'expédition.
   *
   * Distincte du rayon (`category`, libre) : le rayon sert à ranger la
   * vitrine, la catégorie cargo sert à calculer les frais. Deux articles du
   * même rayon peuvent avoir des tarifs de transport différents.
   */
  @IsOptional()
  @IsIn(CARGO_CATEGORIES as unknown as string[])
  cargoCategory?: CargoCategory;

  /** Prix barré, pour afficher une promotion (facultatif). */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100_000_000)
  compareAtCents?: number | null;

  /** Poids en grammes, utile pour le fret (facultatif). */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10_000_000)
  weightGrams?: number | null;

  /** Mots-clés de recherche, séparés par des virgules. */
  @IsOptional()
  @IsString()
  @MaxLength(300)
  tags?: string;

  /** Stock restant ; `null` = stock non suivi (service, précommande). */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  stock?: number | null;

  /** L'équipe peut enregistrer un brouillon et publier plus tard. */
  @IsOptional()
  @IsBoolean()
  published?: boolean;

  /** Ordre d'affichage dans la vitrine (croissant). */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  sortOrder?: number;

  /**
   * Boutique vendeuse. Absent = article de la plateforme elle-même ; posé par
   * l'API (jamais choisi par le fournisseur) quand l'article est créé depuis
   * l'espace fournisseur.
   */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  vendorId?: string;
}

export class UpdateProductDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100_000_000)
  priceCents?: number;

  @IsOptional()
  @IsIn(SHOP_CURRENCIES)
  currency?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  imageUrl?: string;

  /**
   * Photos supplémentaires (galerie de la fiche article).
   *
   * La première photo reste `imageUrl` : les écrans qui n'affichent qu'une
   * vignette (liste du catalogue, panier, e-mail) n'ont pas à connaître la
   * galerie.
   */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(8)
  @IsString({ each: true })
  @MaxLength(500, { each: true })
  images?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(80)
  sku?: string;

  /** Rayon du catalogue (« Café », « Emballage »…), libre. */
  @IsOptional()
  @IsString()
  @MaxLength(60)
  category?: string;

  /** Catégorie de marchandise ; `null` = revenir à « non précisée ». */
  @IsOptional()
  @IsIn(CARGO_CATEGORIES as unknown as string[])
  cargoCategory?: CargoCategory | null;

  /** Prix barré, pour afficher une promotion (facultatif). */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100_000_000)
  compareAtCents?: number | null;

  /** Poids en grammes, utile pour le fret (facultatif). */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10_000_000)
  weightGrams?: number | null;

  /** Mots-clés de recherche, séparés par des virgules. */
  @IsOptional()
  @IsString()
  @MaxLength(300)
  tags?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  stock?: number | null;

  @IsOptional()
  @IsBoolean()
  published?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  sortOrder?: number;

  /** Rattachement à une boutique (voir `CreateProductDto.vendorId`). */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  vendorId?: string | null;
}

/** Une ligne de commande : le produit et la quantité, rien de plus. */
export class OrderLineDto {
  @IsString()
  @MinLength(6)
  @MaxLength(64)
  productId!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(999)
  quantity!: number;
}

export class CreateOrderDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  fullName!: string;

  @IsString()
  @MinLength(6)
  @MaxLength(32)
  phone!: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(160)
  email?: string;

  /** Langue du site, pour écrire au client dans la sienne. */
  @IsOptional()
  @IsIn(['fr', 'en', 'pt'])
  locale?: string;

  /** Mobile Money maintenant, ou paiement au retrait (défaut). */
  @IsOptional()
  @IsIn(['ONLINE', 'RETRAIT'])
  paymentMethod?: 'ONLINE' | 'RETRAIT';

  /** Numéro Mobile Money du client (requis pour `ONLINE`). */
  @IsOptional()
  @IsString()
  @MaxLength(24)
  paymentPhone?: string;

  /** Pays depuis lequel le client paie (défaut : Congo). */
  @IsOptional()
  @IsString()
  @Length(2, 2)
  paymentCountry?: string;

  /** Montant affiché au client dans sa devise : refusé s'il a changé depuis. */
  @IsOptional()
  @IsInt()
  @Min(1)
  paymentAmount?: number;

  /** Bureau de retrait souhaité (identifiant d'agence publiée). */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  pickupAgencyId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  address?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  city?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2)
  country?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;

  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => OrderLineDto)
  lines!: OrderLineDto[];

  /**
   * Clé d'idempotence produite par le navigateur.
   *
   * C'est elle qui rend la commande rejouable depuis le hors-ligne : si la
   * même clé arrive deux fois (envoi rejoué au retour du réseau), la commande
   * existante est renvoyée au lieu d'en créer une seconde.
   */
  @IsOptional()
  @IsString()
  @MaxLength(80)
  clientKey?: string;

  /** Champ piège anti-robot, comme le formulaire de devis. */
  @IsOptional()
  @IsString()
  @MaxLength(120)
  company?: string;
}

export class ListOrdersQueryDto {
  @IsOptional()
  @IsIn(ORDER_STATUSES)
  status?: OrderStatus;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  search?: string;
}

export class UpdateOrderDto {
  @IsOptional()
  @IsIn(ORDER_STATUSES)
  status?: OrderStatus;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  internalNote?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  totalCents?: number;
}

/**
 * Réglages de la boutique.
 *
 * Ces valeurs vivent en base (`shop_settings/shop`) : changer un horaire de
 * retrait ou un frais de livraison ne doit pas demander un redéploiement. Un
 * champ absent garde sa valeur actuelle — la mise à jour est partielle.
 */
export class ShopSettingsDto {
  /** Ouverture de la boutique (bandeau + bouton commander). */
  @IsOptional() @IsBoolean() enabled?: boolean;

  /** Phrase d'accroche affichée en tête de la vitrine. */
  @IsOptional() @IsString() @MaxLength(240) tagline?: string;

  @IsOptional() @IsString() @MaxLength(2000) intro?: string;

  /** Devise par défaut proposée à la création d'un article. */
  @IsOptional() @IsIn(SHOP_CURRENCIES) defaultCurrency?: string;

  /** Frais de livraison à domicile, en centimes (0 = offerte). */
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(100_000_000)
  deliveryFeeCents?: number;

  /** Montant à partir duquel la livraison est offerte (0 = jamais). */
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(100_000_000)
  freeDeliveryFromCents?: number;

  /** Où les clients peuvent retirer (texte libre, bureaux publiés). */
  @IsOptional() @IsString() @MaxLength(400) pickupInfo?: string;

  /** Délai de préparation annoncé (« 24 h », « 2 jours ouvrés »). */
  @IsOptional() @IsString() @MaxLength(120) preparationDelay?: string;

  /** Horaires de retrait. */
  @IsOptional() @IsString() @MaxLength(200) pickupHours?: string;

  /** Message affiché quand une commande est confirmée. */
  @IsOptional() @IsString() @MaxLength(400) confirmationMessage?: string;

  /** Téléphone WhatsApp de la boutique (bouton flottant). */
  @IsOptional() @IsString() @MaxLength(32) whatsapp?: string;

  /** Adresse de contact boutique (reçus, questions). */
  @IsOptional() @ValidateIf(notEmpty) @IsEmail() @MaxLength(160) email?: string;

  /** Conditions de vente affichées à la commande. */
  @IsOptional() @IsString() @MaxLength(4000) terms?: string;

  /** Le paiement en ligne est-il ouvert ? (non branché : reste `false`). */
  @IsOptional() @IsBoolean() onlinePaymentEnabled?: boolean;

  /** Mention affichée à la place du paiement en ligne. */
  @IsOptional() @IsString() @MaxLength(400) paymentNote?: string;
}

/** Rôles qu'un responsable de boutique peut donner à un membre. */
export const SHOP_STAFF_ROLES = ['MANAGER', 'PREPARER', 'SUPPORT'] as const;
export type ShopStaffRole = (typeof SHOP_STAFF_ROLES)[number];

/**
 * Membre de l'équipe boutique.
 *
 * On ne crée pas de compte : on accorde un droit sur le compte existant. La
 * fiche porte le rôle boutique ; les permissions globales restent celles du
 * compte, gérées dans « Équipe ».
 */
export class ShopStaffDto {
  @IsString() @MinLength(1) @MaxLength(64) memberId!: string;

  @IsIn(SHOP_STAFF_ROLES as unknown as string[]) role!: ShopStaffRole;

  /** Peut publier et modifier les articles. */
  @IsOptional() @IsBoolean() canManageProducts?: boolean;

  /** Peut traiter les commandes (statut, note interne). */
  @IsOptional() @IsBoolean() canManageOrders?: boolean;

  /** Peut changer les réglages de la boutique. */
  @IsOptional() @IsBoolean() canManageSettings?: boolean;

  @IsOptional() @IsString() @MaxLength(200) note?: string;
}

/**
 * Mise à jour d'un membre de l'équipe boutique.
 *
 * `@IsIn` est appliqué directement ici : le helper `IsIn(SHOP_STAFF_ROLES)` de
 * `UpdateProductDto` fonctionne parce que le décorateur reçoit un tableau de
 * chaînes, et la liste des rôles en est un.
 */
export class UpdateShopStaffDto {
  @IsOptional() @IsIn(SHOP_STAFF_ROLES as unknown as string[]) role?: ShopStaffRole;
  @IsOptional() @IsBoolean() canManageProducts?: boolean;
  @IsOptional() @IsBoolean() canManageOrders?: boolean;
  @IsOptional() @IsBoolean() canManageSettings?: boolean;
  @IsOptional() @IsString() @MaxLength(200) note?: string;
  @IsOptional() @IsBoolean() active?: boolean;
}

/**
 * Plateformes vers lesquelles le catalogue peut être poussé.
 *
 * Le connecteur est **décrit** et **testé**, pas encore synchronisé : pousser
 * un catalogue chez un tiers exige un accord explicite et des identifiants ;
 * l'emplacement est prêt, la synchronisation reste à activer.
 */
export const SHOP_CHANNELS = [
  'facebook',
  'instagram',
  'whatsapp',
  'shopify',
  'chariow',
  'youcan',
  'google',
] as const;
export type ShopChannel = (typeof SHOP_CHANNELS)[number];

export const SHOP_CHANNEL_STATUSES = ['DISCONNECTED', 'READY', 'ERROR'] as const;
export type ShopChannelStatus = (typeof SHOP_CHANNEL_STATUSES)[number];

export class ShopChannelDto {
  @IsIn(SHOP_CHANNELS as unknown as string[]) channel!: ShopChannel;

  /** Identifiant public côté plateforme (boutique, catalogue, pixel). */
  @IsOptional() @IsString() @MaxLength(200) shopId?: string;

  /**
   * Adresse du flux produits publié par la boutique.
   *
   * Chez Shopify, Chariow, YouCan et Meta, on colle cette URL dans leur
   * écran d'import : c'est ce qui rend le catalogue visible depuis leurs
   * outils publicitaires, sans synchronisation propriétaire.
   */
  @IsOptional() @IsString() @MaxLength(300) feedUrl?: string;

  /**
   * Jeton ou clé d'API.
   *
   * Jamais renvoyé en clair : la lecture d'un connecteur dit seulement s'il y
   * en a un. Écrit ici, il remplace l'ancien ; champ vide le conserve.
   */
  @IsOptional() @IsString() @MaxLength(2000) token?: string;

  @IsOptional() @IsString() @MaxLength(200) accountName?: string;

  @IsOptional() @IsString() @MaxLength(500) note?: string;

  @IsOptional() @IsBoolean() enabled?: boolean;
}

/**
 * Boutique d'un fournisseur (face « place de marché »).
 *
 * La boutique est créée par son fournisseur, puis **validée** par la
 * direction : c'est cette validation qui décide de son apparition dans la
 * vitrine publique. Un compte fraîchement créé ne peut donc rien vendre tant
 * que personne ne l'a examiné — et cette décision laisse une trace
 * (`reviewedAt`, `reviewedBy`).
 *
 * La commission est un taux en points de base (500 = 5 %) : un pourcentage
 * flottant finit par produire des centimes perdus sur une facture.
 */
export const VENDOR_STATUSES = ['PENDING', 'ACTIVE', 'SUSPENDED'] as const;
export type VendorStatus = (typeof VENDOR_STATUSES)[number];

export class VendorApplicationDto {
  /** Nom commercial affiché sur la vitrine et dans le flux produits. */
  @IsString() @MinLength(2) @MaxLength(80) name!: string;

  /** Adresse de la boutique : `monsieur-cafe`. */
  @IsString() @MinLength(2) @MaxLength(40) slug!: string;

  /** Responsable, pour joindre le fournisseur sans ouvrir son dossier. */
  @IsOptional() @IsString() @MaxLength(120) contactName?: string;

  @IsOptional() @IsString() @MaxLength(32) phone?: string;

  @IsOptional() @IsEmail() @MaxLength(160) email?: string;

  @IsOptional() @IsString() @MaxLength(120) city?: string;

  @IsOptional() @IsString() @MaxLength(40) country?: string;

  /** Ce que le fournisseur vend, en une phrase. */
  @IsOptional() @IsString() @MaxLength(400) description?: string;

  /** Devise de ses prix (le panier refuse de mélanger deux devises). */
  @IsOptional() @IsIn(SHOP_CURRENCIES) currency?: string;

  /** Logo ou photo de la boutique. */
  @IsOptional() @IsString() @MaxLength(500) logoUrl?: string;
}

/** Droits d'un membre d'équipe : la liste fermée des champs acceptés. */
class VendorMemberRightsDto {
  @IsOptional() @IsIn(SHOP_STAFF_ROLES as unknown as string[]) role?: ShopStaffRole;
  @IsOptional() @IsBoolean() canManageProducts?: boolean;
  @IsOptional() @IsBoolean() canManageOrders?: boolean;
  @IsOptional() @IsBoolean() canManageSettings?: boolean;
}

/** Invitation d'un collègue par e-mail (code d'accès). */
export class CreateVendorInviteDto extends VendorMemberRightsDto {
  @IsEmail({}, { message: 'Indiquez l’adresse e-mail du collègue.' })
  @MaxLength(160)
  email!: string;

  @IsOptional() @IsString() @MaxLength(80) fullName?: string;
}

/** Rattachement d'un compte existant, par e-mail ou par fiche. */
export class AddVendorMemberDto extends VendorMemberRightsDto {
  @IsOptional() @IsString() @MaxLength(64) memberId?: string;
  @IsOptional() @IsString() @MaxLength(160) email?: string;
  @IsOptional() @IsString() @MaxLength(200) note?: string;
}

/**
 * Droits d'un membre déjà rattaché.
 *
 * Classe validée, pas un type en ligne : les champs inconnus (`vendorId`,
 * `memberUid`) sont refusés. Les accepter permettait de déplacer un membre
 * vers la boutique de quelqu'un d'autre.
 */
export class UpdateVendorMemberDto extends VendorMemberRightsDto {
  @IsOptional() @IsString() @MaxLength(200) note?: string;
  @IsOptional() @IsBoolean() active?: boolean;
}

/** Réglages de la place de marché. */
export class MarketplaceSettingsDto {
  @IsOptional() @IsBoolean() autoApprove?: boolean;

  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(10_000)
  defaultCommissionBps?: number;
}

/** Réglages qu'un fournisseur modifie lui-même sur sa boutique. */
export class UpdateVendorDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(80) name?: string;
  @IsOptional() @IsString() @MaxLength(400) description?: string;
  @IsOptional() @IsString() @MaxLength(500) logoUrl?: string;
  @IsOptional() @IsString() @MaxLength(500) bannerUrl?: string;
  @IsOptional() @ValidateIf(notEmpty) @Matches(/^#[0-9a-fA-F]{6}$/) accentColor?: string;
  @IsOptional() @IsString() @MaxLength(120) contactName?: string;
  @IsOptional() @IsString() @MaxLength(32) phone?: string;
  @IsOptional() @ValidateIf(notEmpty) @IsEmail() @MaxLength(160) email?: string;
  @IsOptional() @IsString() @MaxLength(120) city?: string;
  @IsOptional() @IsString() @MaxLength(40) country?: string;
  @IsOptional() @IsString() @MaxLength(400) pickupInfo?: string;
  @IsOptional() @IsIn(SHOP_CURRENCIES) currency?: string;

  /** Fermer temporairement sa boutique sans perdre son catalogue. */
  @IsOptional() @IsBoolean() open?: boolean;
}

/** Décision de la direction sur une boutique. */
export class ReviewVendorDto {
  @IsIn(VENDOR_STATUSES as unknown as string[]) status!: VendorStatus;

  /** Taux de commission en points de base (500 = 5 %). */
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(10_000)
  commissionBps?: number;

  /** Motif, repris dans le message affiché au fournisseur. */
  @IsOptional() @IsString() @MaxLength(300) note?: string;
}

/** Filtres de la liste des boutiques (administration). */
export class ListVendorsQueryDto {
  @IsOptional() @IsIn(VENDOR_STATUSES as unknown as string[]) status?: VendorStatus;

  @IsOptional() @IsString() @MaxLength(80) search?: string;
}

/** Filtres de la liste des commandes : par boutique, par fournisseur. */
export class ListOrdersFilterDto extends ListOrdersQueryDto {
  /** Ne garder que les commandes contenant un article de cette boutique. */
  @IsOptional() @IsString() @MaxLength(64) vendorId?: string;
}

/**
 * Message d'un client vers une boutique.
 *
 * `vendorSlug` (l'adresse publique de la boutique) est la seule identité
 * acceptée : un identifiant interne deviné ne permet pas de s'adresser à une
 * boutique non validée. `subject?` n'est qu'une aide à la lecture du fil.
 */
export class StartShopConversationDto {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  vendorSlug?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  vendorId?: string;

  /** Article dont on parle (facultatif, vérifié comme appartenant à la boutique). */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  productId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  subject?: string;

  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  message!: string;

  /** Nom affiché côté boutique, quand la fiche client n'en a pas encore. */
  @IsOptional()
  @IsString()
  @MaxLength(120)
  clientName?: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(160)
  clientEmail?: string;
}

/** Rattachement d'une commande passée sans compte (référence + téléphone). */
export class ClaimShopOrderDto {
  @IsString()
  @MinLength(4)
  @MaxLength(40)
  reference!: string;

  @IsString()
  @MinLength(4)
  @MaxLength(32)
  phone!: string;
}

/** Message du client dans une conversation existante. */
export class ClientReplyDto {
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  message!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  clientName?: string;
}

/** Réponse de la boutique dans une conversation. */
export class VendorReplyDto {
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  message!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  authorName?: string;
}

/** Paiement d'abonnement manuel : le vendeur indique la référence reçue. */
export class PaySubscriptionDto {
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  reference!: string;
}

/** Configuration globale de l'abonnement, posée par l'administration. */
export class SubscriptionConfigDto {
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100_000_000)
  amountCents?: number;

  @IsOptional()
  @IsIn(SHOP_CURRENCIES)
  currency?: string;

  @IsOptional()
  @IsString()
  @MaxLength(600)
  instructions?: string;

  @IsOptional()
  @IsBoolean()
  active?: boolean;

  /** Ferme la vitrine des boutiques en retard, une fois le délai passé. */
  @IsOptional()
  @IsBoolean()
  enforce?: boolean;

  /** Jours offerts à une nouvelle boutique. */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(365)
  trialDays?: number;

  /** Jours accordés après l'échéance avant la fermeture. */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(60)
  graceDays?: number;
}

/** Validation ou refus d'un paiement en attente, côté administration. */
export class SubscriptionActionDto {
  @IsString()
  @MinLength(1)
  vendorId!: string;

  @IsIn(['validate', 'reject'])
  action!: 'validate' | 'reject';

  @IsOptional()
  @IsString()
  @MaxLength(80)
  reference?: string;
}


/** Paiement d'abonnement par Mobile Money (push USSD au numéro du vendeur). */
export class PaySubscriptionOnlineDto {
  /** Demandé au Congo seulement : ailleurs, la page de paiement le demande. */
  @IsOptional()
  @IsString()
  @MaxLength(24)
  phone?: string;

  @IsOptional()
  @IsString()
  @Length(2, 2)
  country?: string;
}

/** État d'une commande pour le client qui attend la confirmation. */
export class OrderStatusQueryDto {
  @IsString()
  @MaxLength(32)
  reference!: string;

  @IsString()
  @MaxLength(32)
  phone!: string;
}
