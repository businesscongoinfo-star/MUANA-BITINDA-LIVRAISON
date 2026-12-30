import {
  ConflictException,
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { FirestoreService } from '../firebase/firestore.service.js';
import type { CargoCategory } from '../common/cargo.js';
import { COLLECTIONS, byDateDesc, searchKey } from '../firebase/firestore.helpers.js';
import { newId } from '../firebase/firestore.utils.js';
import { createHash } from 'node:crypto';
import { documentStore } from '../common/document-store.js';
import {
  CreateOrderDto,
  CreateProductDto,
  ListOrdersFilterDto,
  ListOrdersQueryDto,
  UpdateOrderDto,
  UpdateProductDto,
  type OrderStatus,
} from './shop.dto.js';
import { ShopSettingsService } from './shop-settings.service.js';
import { ShopVendorService, commissionOf, type VendorRecord } from './shop-vendor.service.js';
import { MailerService } from '../notifications/mailer.service.js';
import {
  newOrderVendorEmail,
  orderJustificationEmail,
  paymentFailedEmail,
  paymentRequestEmail,
} from '../notifications/notification-templates.js';
import { publicSiteUrl } from '../common/public-site.js';
import { FxService, type PaymentQuote } from '../payments/fx.service.js';
import { toGatewayMinor } from '../payments/gateway-countries.js';
import {
  MonerailsService,
  settledCheckout,
  settledStatus,
} from '../payments/monerails.service.js';
import { buildInvoicePdf, invoiceNumber } from './shop-invoice-pdf.js';

export type ProductRecord = {
  id: string;
  name: string;
  description: string | null;
  priceCents: number;
  currency: string;
  imageUrl: string | null;
  /** Galerie : photos suivantes (la première reste `imageUrl`). */
  images: string[];
  sku: string | null;
  /** Rayon du catalogue, libre (« Café », « Emballage »…). */
  category: string | null;
  /**
   * Catégorie de marchandise (`COSMETICS`, `MEDICINES`…) : elle décide du
   * supplément d'expédition. `null` = non précisée, traitée comme `OTHER`.
   */
  cargoCategory: CargoCategory | null;
  /** Prix barré (promotion), en centimes. */
  compareAtCents: number | null;
  /** Poids en grammes, pour le fret. */
  weightGrams: number | null;
  /** Mots-clés de recherche, séparés par des virgules. */
  tags: string | null;
  /**
   * Boutique vendeuse (`shop_vendors`), ou `null` pour un article de la
   * plateforme elle-même. C'est ce champ qui décide qui prépare la commande et
   * à qui la commission est due.
   */
  vendorId: string | null;
  /** `null` = stock non suivi (service, précommande). */
  stock: number | null;
  published: boolean;
  sortOrder: number;
  createdAt: Date;
  updatedAt: Date;
};

export type OrderLineRecord = {
  productId: string;
  name: string;
  unitPriceCents: number;
  quantity: number;
  lineTotalCents: number;
  /**
   * Boutique vendeuse, figée à l'achat. Un article peut changer de boutique
   * (ou être retiré) : la commande, elle, doit rester lisible telle qu'elle a
   * été passée.
   */
  vendorId: string | null;
  vendorName: string | null;
  /** Part de l'opérateur sur cette ligne, en centimes (commission). */
  commissionCents: number;
};

export type OrderRecord = {
  id: string;
  reference: string;
  status: OrderStatus;
  fullName: string;
  phone: string;
  email: string | null;
  pickupAgencyId: string | null;
  address: string | null;
  city: string | null;
  country: string | null;
  note: string | null;
  lines: OrderLineRecord[];
  currency: string;
  totalCents: number;
  /** Somme des commissions de toutes les lignes (recette de la plateforme). */
  commissionCents: number;
  /**
   * Avancement de chaque boutique sur cette commande : `vendorId` →
   * `NEW`/`PREPARING`/`READY`. C'est ce que voit un fournisseur ; le statut
   * global de la commande reste celui de l'opérateur.
   */
  vendorStatus: Record<string, OrderStatus>;
  /**
   * Quantités retirées du stock par cette commande (`productId` → quantité).
   *
   * Remis à `null` une fois rendues au stock (annulation, paiement échoué) :
   * c'est ce qui empêche de les rendre deux fois. Absent sur les anciennes
   * commandes, qui ne rendent donc rien.
   */
  stockHeld?: Record<string, number> | null;
  internalNote: string | null;
  clientKey: string | null;
  /** Mobile Money en ligne, ou paiement au retrait (défaut historique). */
  paymentMethod?: 'ONLINE' | 'RETRAIT';
  /**
   * État du paiement : `COD` = à encaisser au retrait (commandes classiques),
   * `PENDING` = push Mobile Money en attente, `PAID` confirmé, `FAILED` /
   * `EXPIRED` non reçus. Les commandes d'avant la passerelle n'ont pas le
   * champ : traitées comme `COD`.
   */
  paymentStatus?: 'PENDING' | 'PAID' | 'COD' | 'FAILED' | 'EXPIRED';
  paymentPhone?: string | null;
  paymentCollectionId?: string | null;
  /** Ce que paie le client dans sa devise, taux et frais figés. */
  payment?: OrderPayment | null;
  /**
   * Compte client qui a **revendiqué** cette commande.
   *
   * Une commande passée sans compte (le cas courant) n'a que l'e-mail et le
   * téléphone saisis. Quand le client crée son compte ensuite, il la rattache
   * avec sa référence et les 4 derniers chiffres de son téléphone : c'est ce
   * `uid` qui la fait apparaître dans son historique, même s'il a commandé
   * avec une autre adresse e-mail.
   */
  claimedUid?: string | null;
  createdAt: Date;
  updatedAt: Date;
};

/** Part d'une boutique, par devise, en unités entières. */
export type VendorEarnings = Record<string, { available: number; pending: number }>;

/**
 * Paiement en ligne d'une commande. `PUSH` : demande sur le téléphone
 * (Congo) ; `CHECKOUT` : page de paiement hébergée (autres pays).
 */
export type OrderPayment = PaymentQuote & {
  channel: 'PUSH' | 'CHECKOUT';
  url: string | null;
};

/** Ce que la vitrine voit d'un article : jamais le document brut. */
export type PublicProduct = {
  id: string;
  name: string;
  description: string | null;
  priceCents: number;
  currency: string;
  imageUrl: string | null;
  images: string[];
  category: string | null;
  /**
   * Catégorie de marchandise : elle décide du supplément d'expédition, donc
   * elle s'affiche sur la fiche produit (« Vivres et périssables · +10 % »).
   */
  cargoCategory: CargoCategory | null;
  compareAtCents: number | null;
  stock: number | null;
  /** `false` quand le stock est épuisé : le bouton commander se désactive. */
  available: boolean;
  /** Boutique vendeuse (affichée en badge sur la vitrine). */
  vendorId: string | null;
  vendorSlug: string | null;
  vendorName: string | null;
  /** Mots-clés de recherche saisis par le vendeur. */
  tags: string | null;
  /** Mise en ligne, pour le tri « nouveautés ». */
  createdAt: Date | null;
};

/**
 * Boutique : les articles publiés et les commandes reçues.
 *
 * Trois règles tenues ici :
 *  - **le prix affiché est celui du serveur** : une commande n'envoie que des
 *    identifiants et des quantités, jamais un montant — sinon un navigateur
 *    modifié paierait 1 centime ;
 *  - **pas de fausse disponibilité** : un article dépublié ou épuisé est
 *    refusé à la commande, avec un message clair ;
 *  - **commande rejouable** : la clé d'idempotence envoyée par le navigateur
 *    évite les doublons quand un envoi est rejoué au retour du réseau.
 */
@Injectable()
export class ShopService {
  private readonly logger = new Logger('Shop');

  constructor(
    private readonly firestore: FirestoreService,
    /**
     * Boutiques fournisseurs. Facultatif : sans ce service (tests unitaires du
     * catalogue, module monté sans place de marché), la boutique se comporte
     * comme avant — tous les articles publiés sont ceux de la plateforme.
     */
    private readonly vendors?: ShopVendorService,
    /**
     * Mail local (SMTP de la plateforme, aucun fournisseur payant) :
     * justificatif au client et alerte au fournisseur. Facultatif : sans
     * transport configuré, la commande passe sans e-mail.
     */
    @Optional() private readonly mailer?: MailerService,
    /** Passerelle Mobile Money (MonéRails) : sans clé, seul le retrait reste. */
    @Optional() private readonly monerails?: MonerailsService,
    /** Réglages de la vitrine : ouverture et frais de livraison. */
    @Optional() private readonly settings?: ShopSettingsService,
    /** Taux de change et frais par pays. */
    @Optional() private readonly fx?: FxService,
  ) {}

  /** Boutiques visibles ; vide quand la place de marché n'est pas branchée. */
  private async visibleVendors(): Promise<Map<string, { slug: string; name: string }>> {
    if (!this.vendors) return new Map();
    const [list, open] = await Promise.all([
      this.vendors.list().catch(() => []),
      this.vendors.visibleVendorIds(),
    ]);
    return new Map(
      list
        .filter((vendor) => open.has(vendor.id))
        .map((vendor) => [vendor.id, { slug: vendor.slug, name: vendor.name }]),
    );
  }

  private get products() {
    return documentStore<ProductRecord>(
      COLLECTIONS.shopProducts,
      this.firestore.ready,
      () => this.firestore.client,
    );
  }

  /**
   * Articles de démonstration.
   *
   * Sans base branchée, une boutique vide ne montrerait rien : on y dépose
   * trois articles d'exemple pour que la vitrine et l'écran d'administration
   * soient utilisables. Ils ne sont jamais écrits quand Firestore est
   * configuré — le catalogue réel est alors celui de l'équipe.
   */
  private async seedDemoCatalog(): Promise<void> {
    if (this.firestore.ready) return;
    const existing = await this.products.list().catch(() => [] as ProductRecord[]);
    if (existing.length > 0) return;

    const now = new Date();
    const base = {
      images: [] as string[],
      category: null,
      cargoCategory: null,
      compareAtCents: null,
      weightGrams: null,
      tags: null,
      vendorId: null,
    };
    const seed: Omit<ProductRecord, 'id' | 'createdAt' | 'updatedAt'>[] = [
      {
        ...base,
        name: 'Carton de café — 2 kg',
        description:
          'Échantillons de café conditionnés pour l’export, retrait au dépôt de Brazzaville.',
        priceCents: 3000,
        currency: 'USD',
        imageUrl: null,
        sku: 'CAFE-2KG',
        stock: 12,
        published: true,
        sortOrder: 1,
      },
      {
        ...base,
        name: 'Fût de groupage — 1 m³',
        description: 'Une place dans le prochain groupage aérien, pesée incluse.',
        priceCents: 18000,
        currency: 'USD',
        imageUrl: null,
        sku: 'GROUPAGE-1M3',
        stock: null,
        published: true,
        sortOrder: 2,
      },
      {
        ...base,
        name: 'Prise en charge à domicile',
        description: 'Enlèvement du colis à votre adresse, sur rendez-vous.',
        priceCents: 4500,
        currency: 'USD',
        imageUrl: null,
        sku: 'ENLEVEMENT',
        stock: null,
        published: true,
        sortOrder: 3,
      },
    ];

    for (const item of seed) {
      await this.products.put(
        newId(),
        { ...item, createdAt: now, updatedAt: now },
        { merge: false },
      );
    }
  }

  private get orders() {
    return documentStore<OrderRecord>(
      COLLECTIONS.shopOrders,
      this.firestore.ready,
      () => this.firestore.client,
    );
  }

  // ---------------------------------------------------------------- articles

  /**
   * Articles publiés, pour la vitrine.
   *
   * Le stock est traduit en `available` côté serveur : la vitrine n'a pas à
   * connaître la règle « stock null = illimité ».
   */
  async publicProducts(): Promise<PublicProduct[]> {
    await this.seedDemoCatalog();
    const [items, visible] = await Promise.all([
      this.products.list().catch(() => [] as ProductRecord[]),
      this.visibleVendors(),
    ]);

    return items
      .filter((item) => item.published)
      // Un article rattaché à une boutique non validée (ou fermée) n'est pas
      // en vente : le laisser passer contournerait la validation.
      .filter((item) => !item.vendorId || visible.has(item.vendorId))
      .sort(
        (a, b) =>
          (a.sortOrder ?? 0) - (b.sortOrder ?? 0) ||
          (a.name ?? '').localeCompare(b.name ?? ''),
      )
      .map((item) => ({
        id: item.id,
        name: item.name,
        description: item.description ?? null,
        priceCents: item.priceCents ?? 0,
        currency: item.currency ?? 'USD',
        imageUrl: item.imageUrl ?? null,
        images: Array.isArray(item.images) ? item.images : [],
        category: item.category ?? null,
        cargoCategory: item.cargoCategory ?? null,
        compareAtCents: item.compareAtCents ?? null,
        stock: item.stock ?? null,
        available: item.stock === null || item.stock === undefined || item.stock > 0,
        vendorId: item.vendorId ?? null,
        vendorSlug: item.vendorId ? (visible.get(item.vendorId)?.slug ?? null) : null,
        vendorName: item.vendorId ? (visible.get(item.vendorId)?.name ?? null) : null,
        tags: item.tags ?? null,
        createdAt: item.createdAt ?? null,
      }));
  }

  /** Tous les articles, publiés ou non : écran d'administration. */
  async listProducts(): Promise<ProductRecord[]> {
    await this.seedDemoCatalog();
    const items = await this.products.list().catch(() => [] as ProductRecord[]);
    return items.sort(
      (a, b) =>
        (a.sortOrder ?? 0) - (b.sortOrder ?? 0) ||
        (a.name ?? '').localeCompare(b.name ?? ''),
    );
  }

  /**
   * Flux produits lisible par les plateformes (Meta, Shopify, Chariow, YouCan).
   *
   * C'est le point d'intégration qui ne demande aucun identifiant : on publie
   * un flux au format Google Merchant, que toutes ces plateformes savent
   * importer pour créer un catalogue publicitaire. Une synchronisation
   * propriétaire exigerait des jetons et un accord par plateforme ; le flux,
   * lui, est immédiatement utilisable.
   *
   * Seuls les articles **publiés et en stock** y figurent : faire la publicité
   * d'un article épuisé coûte de l'argent sans vendre.
   */
  async productFeed(publicUrl: string): Promise<ProductFeedItem[]> {
    const products = await this.publicProducts();
    const base = publicUrl.replace(/\/$/, '');

    return products
      .filter((item) => item.available)
      .map((item) => ({
        id: item.id,
        title: item.name,
        description: item.description ?? item.name,
        link: `${base}/boutique/article/${encodeURIComponent(item.id)}`,
        imageLink: absoluteImage(item.imageUrl, base),
        additionalImageLinks: item.images
          .map((url) => absoluteImage(url, base))
          .filter((url): url is string => Boolean(url)),
        // `price` est le prix habituel, `sale_price` celui de la promotion :
        // deux montants identiques feraient ignorer la remise.
        price: feedPrice(isOnSale(item) ? item.compareAtCents! : item.priceCents, item.currency),
        salePrice: isOnSale(item) ? feedPrice(item.priceCents, item.currency) : undefined,
        availability: item.stock === 0 ? 'out_of_stock' : 'in_stock',
        brand: item.vendorName ?? 'NATAPHIL',
        condition: 'new',
        productType: item.category ?? undefined,
      }));
  }

  /**
   * Le même flux, en XML (RSS 2.0 + espace de noms `g:`).
   *
   * C'est le format que Meta Commerce, Shopify (import), Chariow et YouCan
   * acceptent sans développement : ils collent l'adresse et lisent le
   * catalogue. Un JSON propriétaire aurait obligé chaque plateforme à un
   * connecteur dédié.
   */
  async feedXml(publicUrl: string): Promise<string> {
    const items = await this.productFeed(publicUrl);
    const escape = (value: string) =>
      value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

    const entries = items
      .map((item) => {
        const lines = [
          `      <g:id>${escape(item.id)}</g:id>`,
          `      <title>${escape(item.title)}</title>`,
          `      <description>${escape(item.description)}</description>`,
          `      <link>${escape(item.link)}</link>`,
          item.imageLink ? `      <g:image_link>${escape(item.imageLink)}</g:image_link>` : '',
          ...item.additionalImageLinks.map(
            (url) => `      <g:additional_image_link>${escape(url)}</g:additional_image_link>`,
          ),
          `      <g:price>${escape(item.price)}</g:price>`,
          item.salePrice ? `      <g:sale_price>${escape(item.salePrice)}</g:sale_price>` : '',
          `      <g:availability>${item.availability}</g:availability>`,
          `      <g:condition>${item.condition}</g:condition>`,
          `      <g:brand>${escape(item.brand)}</g:brand>`,
          item.productType ? `      <g:product_type>${escape(item.productType)}</g:product_type>` : '',
        ];
        return `    <item>\n${lines.filter(Boolean).join('\n')}\n    </item>`;
      })
      .join('\n');

    return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">
  <channel>
    <title>NATAPHIL — Boutique</title>
    <link>${escape(publicUrl.replace(/\/$/, ''))}/boutique</link>
    <description>Catalogue publié de la boutique NATAPHIL.</description>
${entries}
  </channel>
</rss>`;
  }

  /** Nombre de produits publiés : affiché en tête du tableau de bord. */
  async stats(): Promise<{
    products: number;
    published: number;
    outOfStock: number;
    categories: string[];
    vendors: number;
    pendingVendors: number;
    commissionCents: number;
    /** Par devise : additionner des francs et des dollars ne veut rien dire. */
    commissions: Record<string, number>;
    vendorSalesCents: number;
  }> {
    const items = await this.products.list().catch(() => [] as ProductRecord[]);
    const categories = Array.from(
      new Set(items.map((item) => item.category).filter((value): value is string => Boolean(value))),
    ).sort();

    const vendors = this.vendors ? await this.vendors.list().catch(() => []) : [];
    // Une commande impayée ou annulée n'est ni une vente ni une commission.
    const orders = (await this.orders.list().catch(() => [] as OrderRecord[])).filter(isSale);

    return {
      products: items.length,
      published: items.filter((item) => item.published).length,
      outOfStock: items.filter(
        (item) => item.published && typeof item.stock === 'number' && item.stock <= 0,
      ).length,
      categories,
      vendors: vendors.filter((vendor) => vendor.status === 'ACTIVE').length,
      pendingVendors: vendors.filter((vendor) => vendor.status === 'PENDING').length,
      commissionCents: orders.reduce((sum, order) => sum + (order.commissionCents ?? 0), 0),
      commissions: orders.reduce<Record<string, number>>((totals, order) => {
        if (order.commissionCents) {
          totals[order.currency] = (totals[order.currency] ?? 0) + order.commissionCents;
        }
        return totals;
      }, {}),
      vendorSalesCents: orders.reduce(
        (sum, order) =>
          sum +
          order.lines
            .filter((line) => line.vendorId)
            .reduce((inner, line) => inner + line.lineTotalCents, 0),
        0,
      ),
    };
  }

  async createProduct(dto: CreateProductDto): Promise<ProductRecord> {
    assertPromotion(dto.compareAtCents, dto.priceCents);
    const now = new Date();
    const record: Omit<ProductRecord, 'id'> = {
      name: dto.name.trim(),
      description: dto.description?.trim() || null,
      priceCents: Math.round(dto.priceCents),
      currency: dto.currency ?? 'USD',
      imageUrl: dto.imageUrl?.trim() || null,
      images: cleanImages(dto.images),
      sku: dto.sku?.trim() || null,
      category: dto.category?.trim() || null,
      cargoCategory: dto.cargoCategory ?? null,
      compareAtCents: dto.compareAtCents ?? null,
      weightGrams: dto.weightGrams ?? null,
      tags: dto.tags?.trim() || null,
      vendorId: dto.vendorId?.trim() || null,
      stock: dto.stock === undefined ? null : dto.stock,
      published: dto.published ?? false,
      sortOrder: dto.sortOrder ?? 0,
      createdAt: now,
      updatedAt: now,
    };
    const id = newId();
    await this.products.put(id, record, { merge: false });
    return { id, ...record };
  }

  async updateProduct(id: string, dto: UpdateProductDto): Promise<ProductRecord> {
    const existing = await this.products.get(id);
    if (!existing) throw new NotFoundException('Article introuvable.');

    const patch: Record<string, unknown> = { updatedAt: new Date() };
    if (dto.name !== undefined) patch.name = dto.name.trim();
    if (dto.description !== undefined) patch.description = dto.description?.trim() || null;
    if (dto.priceCents !== undefined) patch.priceCents = Math.round(dto.priceCents);
    if (dto.currency !== undefined) patch.currency = dto.currency;
    if (dto.imageUrl !== undefined) patch.imageUrl = dto.imageUrl?.trim() || null;
    if (dto.images !== undefined) patch.images = cleanImages(dto.images);
    if (dto.sku !== undefined) patch.sku = dto.sku?.trim() || null;
    if (dto.category !== undefined) patch.category = dto.category?.trim() || null;
    if (dto.cargoCategory !== undefined) patch.cargoCategory = dto.cargoCategory;
    const price = dto.priceCents ?? existing.priceCents;
    if (dto.compareAtCents !== undefined) {
      assertPromotion(dto.compareAtCents, price);
      patch.compareAtCents = dto.compareAtCents;
    } else if (existing.compareAtCents && existing.compareAtCents <= price) {
      // Le nouveau prix a rejoint l'ancien prix barré : la promotion est finie.
      patch.compareAtCents = null;
    }
    if (dto.weightGrams !== undefined) patch.weightGrams = dto.weightGrams;
    if (dto.tags !== undefined) patch.tags = dto.tags?.trim() || null;
    if (dto.vendorId !== undefined) patch.vendorId = dto.vendorId?.trim() || null;
    if (dto.stock !== undefined) patch.stock = dto.stock;
    if (dto.published !== undefined) patch.published = dto.published;
    if (dto.sortOrder !== undefined) patch.sortOrder = dto.sortOrder;

    await this.products.put(id, patch, { merge: true });
    return { ...existing, ...(patch as Partial<ProductRecord>), id } as ProductRecord;
  }

  /**
   * Un article, s'il appartient bien à cette boutique.
   *
   * Sert aux routes fournisseur : un identifiant d'article reçu du navigateur
   * ne suffit pas, il doit être rattaché à la boutique du compte connecté.
   */
  async productForOwner(id: string, vendorId: string): Promise<ProductRecord | null> {
    const product = await this.products.get(id).catch(() => null);
    if (!product || product.vendorId !== vendorId) return null;
    return product;
  }

  async deleteProduct(id: string): Promise<{ deleted: true }> {
    const existing = await this.products.get(id);
    if (!existing) throw new NotFoundException('Article introuvable.');
    await this.products.remove(id);
    return { deleted: true };
  }

  // --------------------------------------------------------------- commandes

  /**
   * Dépose une commande.
   *
   * Les prix et les noms d'articles sont **relus en base** au moment de la
   * commande : le navigateur n'envoie que des identifiants et des quantités.
   * Une commande rejouée avec la même clé renvoie la commande existante.
   */
  async createOrder(
    dto: CreateOrderDto,
    site = publicSiteUrl(),
  ): Promise<{
    payment?: ReturnType<typeof publicPayment>;
    id: string | null;
    reference: string;
    accepted: boolean;
    replayed: boolean;
    totalCents: number;
    currency: string;
    /** Frais de livraison compris dans `totalCents`. */
    deliveryCents: number;
    lines: PublicOrderLine[];
    paymentStatus?: 'PENDING' | 'PAID' | 'COD' | 'FAILED' | 'EXPIRED';
    paymentHint?: { message: string | null; ussdCode: string | null } | null;
  }> {
    if (dto.company?.trim()) {
      this.logger.warn('Commande boutique ignorée : champ piège rempli.');
      return {
        id: null,
        reference: '',
        accepted: false,
        replayed: false,
        totalCents: 0,
        deliveryCents: 0,
        currency: 'USD',
        lines: [],
      };
    }

    if (!dto.lines?.length) {
      throw new BadRequestException('La commande ne contient aucun article.');
    }

    // Rejeu hors-ligne : la même clé ramène la même commande.
    if (dto.clientKey) {
      const all = await this.orders.list().catch(() => [] as OrderRecord[]);
      const previous = all.find((order) => order.clientKey === dto.clientKey);
      if (previous) return replayOf(previous);
    }

    const settings = await this.settings?.read().catch(() => null);
    if (settings && !settings.enabled) {
      throw new BadRequestException(
        'La boutique est momentanément fermée : les commandes reprendront à sa réouverture.',
      );
    }

    const catalogue = await this.products.list().catch(() => [] as ProductRecord[]);
    const byId = new Map(catalogue.map((item) => [item.id, item]));

    // Boutiques : la part de chaque fournisseur est figée à l'achat. Un article
    // d'une boutique non validée (ou fermée) est refusé comme un article
    // dépublié — la validation ne doit pas pouvoir être contournée par le
    // panier.
    const vendorList = this.vendors ? await this.vendors.list().catch(() => []) : [];
    const vendorById = new Map(vendorList.map((vendor) => [vendor.id, vendor]));

    const openVendors = this.vendors ? await this.vendors.visibleVendorIds() : new Set<string>();

    const lines: OrderLineRecord[] = [];
    for (const line of dto.lines) {
      const product = byId.get(line.productId);
      if (!product) {
        throw new BadRequestException('Un article de la commande n’existe plus.');
      }
      if (!product.published) {
        throw new BadRequestException(`« ${product.name} » n’est plus en vente.`);
      }
      const vendor = product.vendorId ? vendorById.get(product.vendorId) : null;
      if (product.vendorId) {
        if (!vendor || !openVendors.has(vendor.id)) {
          throw new BadRequestException(`« ${product.name} » n’est plus en vente.`);
        }
      }
      const lineTotalCents = product.priceCents * line.quantity;
      lines.push({
        productId: product.id,
        name: product.name,
        unitPriceCents: product.priceCents,
        quantity: line.quantity,
        lineTotalCents,
        vendorId: product.vendorId ?? null,
        vendorName: vendor?.name ?? null,
        commissionCents: vendor ? commissionOf(lineTotalCents, vendor.commissionBps) : 0,
      });
    }

    const currency = byId.get(lines[0].productId)?.currency ?? 'USD';
    const mixed = lines.some(
      (line) => (byId.get(line.productId)?.currency ?? 'USD') !== currency,
    );
    if (mixed) {
      // Deux devises dans un même panier obligeraient à un taux de change que
      // personne n'a fixé : on refuse plutôt que d'inventer un montant.
      throw new BadRequestException(
        'Le panier mélange plusieurs devises : commandez-les séparément.',
      );
    }

    const subtotalCents = lines.reduce((sum, line) => sum + line.lineTotalCents, 0);
    const commissionCents = lines.reduce((sum, line) => sum + line.commissionCents, 0);

    // Livraison à domicile = une adresse, sans bureau de retrait. Les frais sont
    // fixés dans une devise : une commande dans une autre devise n'est pas
    // convertie à un taux inventé, l'équipe les confirme à l'appel.
    const isDelivery = Boolean(dto.address?.trim()) && !dto.pickupAgencyId?.trim();
    const deliveryCents =
      isDelivery && settings && settings.defaultCurrency === currency
        ? deliveryFeeFor(subtotalCents, settings)
        : 0;
    const totalCents = subtotalCents + deliveryCents;

    // Mobile Money : tout ce qui peut être refusé l'est avant de réserver.
    const paymentMethod = dto.paymentMethod === 'ONLINE' ? ('ONLINE' as const) : ('RETRAIT' as const);
    const payPhone = dto.paymentPhone?.trim() ?? '';
    let payment: OrderPayment | null = null;
    if (paymentMethod === 'ONLINE') {
      if (!this.monerails?.configured) {
        throw new BadRequestException(
          'Paiement Mobile Money indisponible pour le moment : choisissez le paiement au retrait.',
        );
      }
      payment = await this.quotePayment(totalCents, currency, dto.paymentCountry ?? 'CG');
      if (payment.channel === 'PUSH' && payPhone.length < 6) {
        throw new BadRequestException('Indiquez votre numéro Mobile Money pour payer maintenant.');
      }
      if (dto.paymentAmount !== undefined && dto.paymentAmount !== payment.amount) {
        throw new ConflictException(
          'Le montant à payer vient de changer. Vérifiez le nouveau total avant de payer.',
        );
      }
    }

    const now = new Date();
    // Identifiant dérivé de la clé d'idempotence : deux envois simultanés de la
    // même commande visent le même document, un seul le crée.
    const clientKey = dto.clientKey?.trim() || null;
    const id = clientKey
      ? `ck-${createHash('sha256').update(clientKey).digest('hex').slice(0, 32)}`
      : newId();
    const reference = await this.nextReference(now);
    const stockHeld = await this.holdStock(lines);

    const record: Omit<OrderRecord, 'id'> = {
      reference,
      status: 'NEW',
      fullName: dto.fullName.trim(),
      phone: dto.phone.trim(),
      email: dto.email?.trim().toLowerCase() || null,
      pickupAgencyId: dto.pickupAgencyId?.trim() || null,
      address: dto.address?.trim() || null,
      city: dto.city?.trim() || null,
      country: dto.country?.trim().toUpperCase() || null,
      note: dto.note?.trim() || null,
      lines,
      currency,
      totalCents,
      commissionCents,
      // Chaque boutique démarre à `NEW` : seule l'équipe fait avancer la
      // commande côté client, le fournisseur ne fait que préparer.
      stockHeld,
      vendorStatus: Object.fromEntries(
        lines
          .filter((line) => line.vendorId)
          .map((line) => [line.vendorId as string, 'NEW' as OrderStatus]),
      ),
      internalNote: null,
      clientKey,
      claimedUid: null,
      paymentMethod,
      paymentStatus: paymentMethod === 'ONLINE' ? 'PENDING' : 'COD',
      paymentPhone: payment?.channel === 'PUSH' ? payPhone : null,
      paymentCollectionId: null,
      payment,
      createdAt: now,
      updatedAt: now,
    };

    let twin: OrderRecord | null;
    try {
      twin = await this.orders.transact([id], (docs) => {
        const existing = docs.get(id) ?? null;
        return {
          writes: new Map(existing ? [] : [[id, record as unknown as Record<string, unknown>]]),
          result: existing,
        };
      });
    } catch (error) {
      await this.returnStock(stockHeld);
      throw error;
    }
    if (twin) {
      await this.returnStock(stockHeld);
      return replayOf(twin);
    }

    // La commande est écrite AVANT la demande de paiement : l'inverse pouvait
    // encaisser un client dont la commande n'était pas enregistrée. Si la
    // passerelle refuse, on efface la commande et on rend le stock.
    let collection: Awaited<ReturnType<ShopService['requestPayment']>> | null = null;
    if (payment) {
      try {
        collection = await this.requestPayment(payment, {
          reference,
          phone: payPhone,
          customerName: dto.fullName,
          site,
        });
        payment = { ...payment, url: collection.url };
      } catch (error) {
        await this.orders.remove(id).catch(() => undefined);
        await this.returnStock(stockHeld);
        throw error;
      }
      record.paymentCollectionId = collection.id;
      record.payment = payment;
      await this.orders.put(id, { paymentCollectionId: collection.id, payment }, { merge: true });
    }

    // Tâche de fond : un échec de mail ne doit jamais faire échouer une
    // commande déjà enregistrée. Le retrait envoie tout de suite le
    // justificatif ; le Mobile Money attend la confirmation pour l'envoyer.
    if (paymentMethod === 'ONLINE') {
      void this.notifyPaymentRequested({ ...record, id }, collection);
    } else {
      void this.notifyOrderCreated({ ...record, id }, vendorById);
    }

    return {
      id,
      reference,
      accepted: true,
      replayed: false,
      totalCents,
      deliveryCents,
      currency,
      lines: lines.map(publicLine),
      paymentStatus: record.paymentStatus,
      paymentHint: collection
        ? { message: collection.message, ussdCode: collection.ussdCode }
        : null,
      payment: publicPayment(record),
    };
  }

  /** Devis de paiement ; sans service de change, francs CFA au Congo seulement. */
  private async quotePayment(
    totalCents: number,
    currency: string,
    country: string,
  ): Promise<OrderPayment> {
    if (this.fx) {
      const quote = await this.fx.quote(totalCents, currency, country);
      return { ...quote, channel: quote.country === 'CG' ? 'PUSH' : 'CHECKOUT', url: null };
    }
    if (currency !== 'XAF' || country !== 'CG') {
      throw new BadRequestException(
        'Le paiement Mobile Money n’est disponible qu’en francs CFA (XAF) : choisissez le paiement au retrait pour cette commande.',
      );
    }
    const amount = Math.round(totalCents / 100);
    return { country, currency, rate: 1, base: amount, fee: 0, amount, channel: 'PUSH', url: null };
  }

  /** Demande sur le téléphone au Congo, page de paiement ailleurs. */
  private async requestPayment(
    payment: OrderPayment,
    order: { reference: string; phone: string; customerName: string; site: string },
  ): Promise<{ id: string; message: string | null; ussdCode: string | null; url: string | null }> {
    const { reference } = order;
    if (payment.channel === 'CHECKOUT') {
      const session = await this.monerails!.createCheckout({
        amountMinor: toGatewayMinor(payment.amount, payment.currency),
        currency: payment.currency,
        country: payment.country,
        title: `Commande ${reference}`,
        clientReference: reference,
        returnUrl: `${order.site}/boutique/panier`,
        idempotencyKey: `order-${reference}`,
      });
      return { id: session.id, message: null, ussdCode: null, url: session.url };
    }
    const collection = await this.monerails!.createCollection({
      amountMinor: payment.amount,
      currency: payment.currency,
      phone: order.phone,
      customerName: order.customerName,
      description: `Commande ${reference}`,
      clientReference: reference,
      metadata: { order_reference: reference },
      idempotencyKey: `order-${reference}`,
    });
    return { ...collection, url: null };
  }

  /**
   * Issue d'une collection (webhook MonéRails, statut relu via l'API).
   *
   * `reference` commence par `sub-` pour un abonnement vendeur, sinon c'est
   * la référence de commande. Idempotent : un statut déjà appliqué ne bouge
   * plus rien.
   */
  async applyPaymentOutcome(
    reference: string,
    collectionId: string,
    status: 'PAID' | 'FAILED' | 'EXPIRED',
  ): Promise<void> {
    if (!reference) return;
    if (reference.startsWith('sub-')) {
      await this.vendors?.applySubscriptionOutcome(reference.slice(4), collectionId, status);
      return;
    }
    const items = await this.orders.list().catch(() => [] as OrderRecord[]);
    const order =
      items.find((item) => item.paymentCollectionId === collectionId) ??
      items.find((item) => item.reference === reference);
    if (!order) return;
    // Sur la page hébergée, un essai refusé n'est pas la fin : le client peut
    // recommencer tant que la page est ouverte. Seule sa clôture compte.
    if (
      status !== 'PAID' &&
      order.payment?.channel === 'CHECKOUT' &&
      order.paymentCollectionId !== collectionId
    ) {
      return;
    }

    // Relu dans la transaction : deux webhooks simultanés n'envoient qu'un reçu.
    const applied = await this.orders.transact([order.id], (docs) => {
      const current = docs.get(order.id);
      const before = current ? payableStatus(current) : null;
      // Un paiement arrivé après l'expiration a bien été encaissé : on ne
      // l'ignore pas, on le signale (l'article a pu être vendu entre-temps).
      const late = status === 'PAID' && (before === 'EXPIRED' || before === 'FAILED');
      const patch =
        current && (before === 'PENDING' || late)
          ? {
              paymentStatus: status,
              updatedAt: new Date(),
              ...(late
                ? {
                    internalNote: [LATE_PAYMENT_NOTE, current.internalNote]
                      .filter(Boolean)
                      .join('\n'),
                  }
                : {}),
            }
          : null;
      return {
        writes: new Map<string, Record<string, unknown>>(patch ? [[order.id, patch]] : []),
        result: patch ? { ...current!, ...patch } : null,
      };
    });
    if (!applied) return;
    const updated: OrderRecord = applied;
    if (status !== 'PAID') await this.releaseOrderStock(order.id);

    if (status === 'PAID') {
      // Le paiement est la lumière verte : justificatif au client, alerte au
      // fournisseur — la commande apparaît dans sa file de préparation.
      const vendorList = this.vendors ? await this.vendors.list().catch(() => []) : [];
      const vendorById = new Map(vendorList.map((vendor) => [vendor.id, vendor]));
      await this.notifyOrderCreated(updated, vendorById);
    } else if (this.mailer && updated.email) {
      void this.mailer
        .send({
          to: updated.email,
          ...paymentFailedEmail({
            reference: updated.reference,
            reason: status === 'EXPIRED' ? 'délai dépassé' : null,
          }),
        })
        .catch(() => undefined);
    }
  }

  /** État du paiement d'une commande, pour le client qui attend (référence + téléphone). */
  async orderPaymentStatus(
    reference: string,
    phone: string,
  ): Promise<{ paymentStatus: 'PENDING' | 'PAID' | 'COD' | 'FAILED' | 'EXPIRED' }> {
    const items = await this.orders.list().catch(() => [] as OrderRecord[]);
    const digits = (value: string) => value.replace(/\D/g, '');
    const order = items.find(
      (item) =>
        item.reference === reference &&
        (digits(item.phone) === digits(phone) ||
          digits(item.phone).slice(-4) === digits(phone).slice(-4)),
    );
    if (!order) throw new NotFoundException('Commande introuvable.');
    const status = payableStatus(order);
    if (status !== 'PENDING') return { paymentStatus: status };
    return { paymentStatus: (await this.refreshPayment(order)) ?? status };
  }

  /** Dernière relecture par commande : l'écran interroge toutes les 5 s. */
  private readonly paymentChecks = new Map<string, number>();

  /**
   * Relit le paiement auprès de MonéRails quand le webhook n'est pas passé.
   *
   * Un webhook perdu (API endormie, redéploiement) laissait un client qui avait
   * payé devant « en attente », et sa commande invisible du vendeur.
   */
  private async refreshPayment(
    order: OrderRecord,
  ): Promise<'PAID' | 'FAILED' | 'EXPIRED' | null> {
    const collectionId = order.paymentCollectionId;
    if (!collectionId || !this.monerails?.configured) return null;
    const now = Date.now();
    if (now - (this.paymentChecks.get(order.id) ?? 0) < 4_000) return null;
    if (this.paymentChecks.size > 500) this.paymentChecks.clear();
    this.paymentChecks.set(order.id, now);
    try {
      const status =
        order.payment?.channel === 'CHECKOUT'
          ? settledCheckout((await this.monerails.getCheckout(collectionId)).status)
          : settledStatus((await this.monerails.getCollection(collectionId)).status);
      if (status) await this.applyPaymentOutcome(order.reference, collectionId, status);
      return status;
    } catch (error) {
      this.logger.warn(
        `Relecture du paiement ${order.reference} impossible : ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return null;
    }
  }

  /**
   * Relit les paiements restés en attente plus d'une heure (webhook perdu,
   * page abandonnée) : sans cela, leur stock restait réservé indéfiniment.
   */
  async sweepPayments(): Promise<number> {
    const limit = Date.now() - 3_600_000;
    const stuck = (await this.orders.list())
      .filter(
        (order) =>
          payableStatus(order) === 'PENDING' && new Date(order.createdAt).getTime() < limit,
      )
      .slice(0, 20);
    let settled = 0;
    for (const order of stuck) if (await this.refreshPayment(order)) settled += 1;
    return settled;
  }

  /** Demande de paiement Mobile Money envoyée : le client valide sur son téléphone. */
  private async notifyPaymentRequested(
    record: OrderRecord,
    collection: { message: string | null; ussdCode: string | null } | null,
  ): Promise<void> {
    if (!this.mailer || !record.email || !collection) return;
    try {
      await this.mailer.send({
        to: record.email,
        ...paymentRequestEmail({
          reference: record.reference,
          message: collection.message,
          ussdCode: collection.ussdCode,
        }),
      });
    } catch (error) {
      this.logger.warn(
        `Échec du mail de paiement ${record.reference} : ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  /**
   * Envoie le justificatif de commande (PDF joint + résumé complet dans le
   * corps) au client, et l'alerte « nouvelle commande » au fournisseur.
   */
  private async notifyOrderCreated(
    record: OrderRecord,
    vendorById: Map<string, VendorRecord>,
  ): Promise<void> {
    if (!this.mailer) return;
    try {
      const vendorIds = [
        ...new Set(
          record.lines
            .map((line) => line.vendorId)
            .filter((id): id is string => Boolean(id)),
        ),
      ];
      const vendor = vendorIds.length === 1 ? (vendorById.get(vendorIds[0]) ?? null) : null;
      const deliveryCents = deliveryOf(record);
      const subtotalCents = record.totalCents - deliveryCents;

      if (record.email) {
        const pdf = buildInvoicePdf({
          number: invoiceNumber(record.reference),
          reference: record.reference,
          createdAt: record.createdAt,
          vendorName: vendor?.name ?? 'NATAPHIL GLOBAL LOGISTICS',
          vendorCity: vendor?.city ?? null,
          vendorPhone: vendor?.phone ?? null,
          vendorEmail: vendor?.email ?? null,
          customerName: record.fullName,
          customerPhone: record.phone,
          customerCity: record.city,
          customerAddress: record.address,
          lines: record.lines.map((line) => ({
            name: line.name,
            quantity: line.quantity,
            unitPriceCents: line.unitPriceCents,
            lineTotalCents: line.lineTotalCents,
          })),
          subtotalCents,
          deliveryCents,
          totalCents: record.totalCents,
          currency: record.currency,
          status: record.status,
          note: record.note,
          contactEmail: vendor?.email ?? null,
        });
        const mail = orderJustificationEmail({
          reference: record.reference,
          customerName: record.fullName,
          vendorName: vendor?.name ?? null,
          lines: record.lines,
          subtotalCents,
          deliveryCents,
          totalCents: record.totalCents,
          currency: record.currency,
          note: record.note,
          pickup: vendor ? (vendor.pickupInfo ?? null) : null,
        });
        await this.mailer.send({
          to: record.email,
          ...mail,
          attachments: [
            {
              filename: `${invoiceNumber(record.reference)}.pdf`,
              content: pdf,
              contentType: 'application/pdf',
            },
          ],
        });
      }

      const vendorMailto = vendor ? (vendor.email ?? vendor.ownerEmail) : null;
      if (vendorMailto) {
        const mail = newOrderVendorEmail({
          reference: record.reference,
          vendorName: vendor!.name,
          customerName: record.fullName,
          itemCount: record.lines.reduce((sum, line) => sum + line.quantity, 0),
          totalCents: record.totalCents,
          currency: record.currency,
        });
        await this.mailer.send({ to: vendorMailto, ...mail });
      }
    } catch (error) {
      this.logger.warn(
        `Échec des e-mails de commande ${record.reference} : ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  /**
   * Retire du stock tous les articles d'une commande, ou aucun.
   *
   * Vérification et retrait dans la même transaction : deux clients sur le
   * dernier exemplaire ne peuvent plus être acceptés tous les deux. Les
   * quantités sont cumulées par article, une même référence répétée sur deux
   * lignes ne contourne donc pas le contrôle.
   */
  private async holdStock(lines: OrderLineRecord[]): Promise<Record<string, number> | null> {
    const wanted = new Map<string, number>();
    for (const line of lines) {
      wanted.set(line.productId, (wanted.get(line.productId) ?? 0) + line.quantity);
    }
    return this.products.transact([...wanted.keys()], (docs) => {
      const writes = new Map<string, Record<string, unknown>>();
      const held: Record<string, number> = {};
      for (const [productId, quantity] of wanted) {
        const product = docs.get(productId);
        if (!product || product.stock === null || product.stock === undefined) continue;
        if (product.stock < quantity) {
          throw new BadRequestException(
            product.stock === 0
              ? `« ${product.name} » est épuisé.`
              : `« ${product.name} » : il ne reste que ${product.stock} exemplaire(s).`,
          );
        }
        held[productId] = quantity;
        writes.set(productId, { stock: product.stock - quantity, updatedAt: new Date() });
      }
      return { writes, result: Object.keys(held).length ? held : null };
    });
  }

  /** Remet des quantités en stock (article supprimé ou non suivi : ignoré). */
  private async returnStock(held: Record<string, number> | null | undefined): Promise<void> {
    if (!held || !Object.keys(held).length) return;
    await this.products
      .transact(Object.keys(held), (docs) => {
        const writes = new Map<string, Record<string, unknown>>();
        for (const [productId, quantity] of Object.entries(held)) {
          const product = docs.get(productId);
          if (!product || typeof product.stock !== 'number') continue;
          writes.set(productId, { stock: product.stock + quantity, updatedAt: new Date() });
        }
        return { writes, result: undefined };
      })
      .catch((cause: unknown) => {
        this.logger.warn(`Stock non rendu : ${String(cause)}`);
      });
  }

  /** Rend le stock d'une commande annulée ou impayée, une seule fois. */
  private async releaseOrderStock(orderId: string): Promise<void> {
    const held = await this.orders.transact([orderId], (docs) => {
      const current = docs.get(orderId)?.stockHeld ?? null;
      return {
        writes: new Map<string, Record<string, unknown>>(
          current ? [[orderId, { stockHeld: null }]] : [],
        ),
        result: current,
      };
    });
    await this.returnStock(held);
  }

  /**
   * Référence lisible `CMD-2026-000001`, tirée d'un compteur atomique.
   *
   * Compter les commandes existantes donnait deux fois la même référence à deux
   * clients simultanés — et cette référence sert de clé de paiement. Au premier
   * usage, le compteur reprend après la plus grande référence déjà attribuée ;
   * si les commandes sont illisibles, on échoue plutôt que de repartir de 1.
   */
  private async nextReference(now: Date): Promise<string> {
    const year = now.getFullYear();
    const prefix = `CMD-${year}-`;
    const counterId = `shop-orders-${year}`;
    const counters = documentStore<{ id: string; value?: number }>(
      COLLECTIONS.trackingCounters,
      this.firestore.ready,
      () => this.firestore.client,
    );

    let floor = 0;
    if (!(await counters.get(counterId))) {
      for (const order of await this.orders.list()) {
        if (!order.reference?.startsWith(prefix)) continue;
        floor = Math.max(floor, Number.parseInt(order.reference.slice(prefix.length), 10) || 0);
      }
    }
    const value = await counters.transact([counterId], (docs) => {
      const next = Math.max(docs.get(counterId)?.value ?? 0, floor) + 1;
      return {
        writes: new Map([[counterId, { value: next, updatedAt: new Date() }]]),
        result: next,
      };
    });
    return `${prefix}${String(value).padStart(6, '0')}`;
  }

  /** Liste pour l'écran d'administration. */
  async listOrders(query: ListOrdersFilterDto = {}): Promise<{
    data: OrderRecord[];
    meta: { total: number; newCount: number; commissionCents: number };
  }> {
    const items = await this.orders.list().catch(() => [] as OrderRecord[]);
    const term = query.search?.trim().toLowerCase();
    const filtered = items
      .filter((order) => !query.status || order.status === query.status)
      .filter(
        (order) =>
          !query.vendorId || order.lines.some((line) => line.vendorId === query.vendorId),
      )
      .filter(
        (order) =>
          !term ||
          `${order.reference} ${order.fullName} ${order.phone} ${order.email ?? ''} ${order.city ?? ''}`
            .toLowerCase()
            .includes(term),
      )
      .sort(byDateDesc);

    return {
      data: filtered,
      meta: {
        total: filtered.length,
        newCount: filtered.filter((order) => order.status === 'NEW').length,
        // Recette de la plateforme sur les commandes affichées : c'est la
        // question que pose une place de marché.
        commissionCents: filtered
          .filter(isSale)
          .reduce((sum, order) => sum + (order.commissionCents ?? 0), 0),
      },
    };
  }

  /**
   * Photo de chaque article, pour que la commande se prépare **de vue**.
   *
   * Une ligne de commande ne conserve que le nom et le prix ; le vendeur, lui,
   * reconnaît un article à sa photo. On relit donc le catalogue de sa boutique
   * (jamais celui des autres) et on associe l'image à chaque ligne.
   */
  private async photoByProduct(vendorId: string): Promise<Map<string, string>> {
    const products = await this.listProducts().catch(() => [] as ProductRecord[]);
    const photos = new Map<string, string>();
    for (const product of products) {
      if (product.vendorId !== vendorId) continue;
      const photo = product.imageUrl || product.images?.[0];
      if (photo) photos.set(product.id, photo);
    }
    return photos;
  }

  /**
   * Commandes vues par un fournisseur : les lignes de **sa** boutique, avec le
   * nom et le téléphone du client. Ni e-mail ni adresse dans la liste.
   */
  async vendorOrders(vendorId: string): Promise<VendorOrderView[]> {
    const items = await this.orders.list().catch(() => [] as OrderRecord[]);
    const photos = await this.photoByProduct(vendorId);
    return items
      .filter((order) => order.lines.some((line) => line.vendorId === vendorId))
      // Gate de paiement : le fournisseur ne prépare que les commandes
      // payées — Mobile Money confirmé (`PAID`) ou à encaisser au retrait
      // (`COD`, historique). En attente ou échouée : masquée.
      .filter(isPayable)
      .sort(byDateDesc)
      .map((order) => {
        const lines = order.lines.filter((line) => line.vendorId === vendorId);
        const subtotalCents = lines.reduce((sum, line) => sum + line.lineTotalCents, 0);
        return {
          id: order.id,
          reference: order.reference,
          paymentStatus: payableStatus(order),
          createdAt: order.createdAt,
          status: order.vendorStatus?.[vendorId] ?? 'NEW',
          /** Statut côté opérateur : le fournisseur voit où en est la remise. */
          orderStatus: order.status,
          lines: lines.map((line) => ({
            productId: line.productId,
            name: line.name,
            quantity: line.quantity,
            unitPriceCents: line.unitPriceCents,
            lineTotalCents: line.lineTotalCents,
            imageUrl: photos.get(line.productId) ?? null,
          })),
          subtotalCents,
          currency: order.currency,
          city: order.city,
          pickupAgencyId: order.pickupAgencyId,
          note: order.note,
          // Résumé du client : de quoi reconnaître la commande dans une liste
          // (« Chantal · Pointe-Noire ») sans ouvrir chaque fiche.
          customerName: order.fullName,
          customerPhone: order.phone,
        };
      });
  }

  /**
   * Clients d'une boutique, regroupés par téléphone.
   *
   * Un client n'est pas une fiche à part : c'est quelqu'un qui a commandé. On
   * agrège donc l'historique — nombre de commandes, total dépensé, dernière
   * commande — plutôt que d'inventer un carnet d'adresses séparé qui
   * divergerait des commandes réelles.
   */
  async vendorClients(
    vendorId: string,
    currency: string,
  ): Promise<
    {
      key: string;
      fullName: string;
      phone: string;
      email: string | null;
      city: string | null;
      orders: number;
      spentCents: number;
      lastOrderAt: string;
      lastReference: string;
    }[]
  > {
    const items = await this.orders.list().catch(() => [] as OrderRecord[]);
    const mine = items.filter(
      (order) => isSale(order) && order.lines.some((line) => line.vendorId === vendorId),
    );
    const byClient = new Map<
      string,
      {
        key: string;
        fullName: string;
        phone: string;
        email: string | null;
        city: string | null;
        orders: number;
        spentCents: number;
        lastOrderAt: Date;
        lastReference: string;
      }
    >();

    for (const order of mine) {
      const key = order.phone.replace(/\D/g, '') || order.fullName.toLowerCase();
      // On n'additionne pas des dollars et des francs : seules les commandes dans
      // la devise de la boutique comptent dans le total.
      const spent = order.currency === currency ? vendorSubtotal(order, vendorId) : 0;
      const created =
        order.createdAt instanceof Date ? order.createdAt : new Date(order.createdAt);
      const current = byClient.get(key);
      if (!current) {
        byClient.set(key, {
          key,
          fullName: order.fullName,
          phone: order.phone,
          email: order.email,
          city: order.city,
          orders: 1,
          spentCents: spent,
          lastOrderAt: created,
          lastReference: order.reference,
        });
        continue;
      }
      current.orders += 1;
      current.spentCents += spent;
      if (created > current.lastOrderAt) {
        current.lastOrderAt = created;
        current.lastReference = order.reference;
        current.fullName = order.fullName;
        current.city = order.city ?? current.city;
        current.email = order.email ?? current.email;
      }
    }

    return [...byClient.values()]
      .sort((a, b) => b.lastOrderAt.getTime() - a.lastOrderAt.getTime())
      .map((client) => ({
        ...client,
        currency,
        lastOrderAt: client.lastOrderAt.toISOString(),
      }));
  }

  /**
   * Commande complète d'une boutique : **avec** les coordonnées du client.
   *
   * Décision produit : le vendeur qui prépare une commande a besoin de joindre
   * son client — le préparer sans savoir à qui il envoie l'a déjà bloqué au
   * guichet. Il ne voit que les commandes qui **lui appartiennent** (au moins
   * une ligne de sa boutique) et jamais celles d'une autre boutique.
   */
  async vendorOrderDetail(
    vendorId: string,
    orderId: string,
  ): Promise<{
    order: OrderRecord;
    lines: (OrderLineRecord & { imageUrl: string | null })[];
    subtotalCents: number;
    deliveryCents: number;
  }> {
    const order = await this.orders.get(orderId).catch(() => null);
    // Même barrière que la liste : une commande impayée n'existe pas encore pour
    // le vendeur, ni en fiche ni en facture.
    if (
      !order ||
      !isPayable(order) ||
      !order.lines.some((line) => line.vendorId === vendorId)
    ) {
      throw new NotFoundException('Commande introuvable.');
    }
    const photos = await this.photoByProduct(vendorId);
    const lines = order.lines
      .filter((line) => line.vendorId === vendorId)
      .map((line) => ({ ...line, imageUrl: photos.get(line.productId) ?? null }));
    const subtotalCents = lines.reduce((sum, line) => sum + line.lineTotalCents, 0);
    // Les frais de livraison restent au prorata de la part du vendeur : c'est
    // ce qu'il facture, jamais les frais d'une autre boutique de la commande.
    const allLines = order.lines.reduce((sum, line) => sum + line.lineTotalCents, 0);
    const share = allLines > 0 ? subtotalCents / allLines : 1;
    return {
      order,
      lines,
      subtotalCents,
      deliveryCents: Math.round(deliveryOf(order) * share),
    };
  }

  /**
   * Avancement d'une commande pour une boutique donnée.
   *
   * Le fournisseur ne peut pas toucher au statut global : il indique que sa
   * part est prête, l'opérateur décide de la suite. `CONFIRMED` lui est ouvert
   * (valider une commande reçue), pas `DELIVERED` ni `CANCELLED` — ce sont des
   * décisions de l'opérateur.
   */
  async setVendorStatus(
    vendorId: string,
    orderId: string,
    status: OrderStatus,
  ): Promise<{ updated: true; status: OrderStatus }> {
    const order = await this.orders.get(orderId);
    if (!order || !order.lines.some((line) => line.vendorId === vendorId)) {
      throw new NotFoundException('Commande introuvable.');
    }
    const allowed: OrderStatus[] = ['CONFIRMED', 'PREPARING', 'READY'];
    if (!allowed.includes(status)) {
      throw new BadRequestException('Un fournisseur ne peut indiquer que : à préparer, en préparation, prête.');
    }
    const pay = payableStatus(order);
    if (pay !== 'PAID' && pay !== 'COD') {
      throw new BadRequestException(
        pay === 'PENDING'
          ? 'Paiement Mobile Money en attente : cette commande n’entre pas en préparation.'
          : 'Paiement non reçu : cette commande n’entre pas en préparation.',
      );
    }

    if (order.status === 'CANCELLED' || order.status === 'DELIVERED') {
      throw new BadRequestException(
        order.status === 'CANCELLED'
          ? 'Cette commande a été annulée : elle ne se prépare plus.'
          : 'Cette commande est déjà remise au client.',
      );
    }

    // Relu dans la transaction : deux boutiques d'une même commande ne
    // s'effacent pas mutuellement.
    await this.orders.transact([orderId], (docs) => ({
      writes: new Map([
        [
          orderId,
          {
            vendorStatus: { ...(docs.get(orderId)?.vendorStatus ?? {}), [vendorId]: status },
            updatedAt: new Date(),
          },
        ],
      ]),
      result: undefined,
    }));
    return { updated: true, status };
  }

  /**
   * Chiffres d'une boutique : articles, publiés, épuisés, ventes.
   *
   * Une vente est une commande payée (ou à encaisser au retrait) et non
   * annulée ; le montant ne porte que sur la devise de la boutique.
   */
  async vendorStats(
    vendorId: string,
    shopCurrency?: string,
  ): Promise<{
    products: number;
    published: number;
    outOfStock: number;
    orders: number;
    pending: number;
    salesCents: number;
    currency: string;
  }> {
    const [products, orders] = await Promise.all([
      this.products.list().catch(() => [] as ProductRecord[]),
      this.orders.list().catch(() => [] as OrderRecord[]),
    ]);
    const mine = products.filter((item) => item.vendorId === vendorId);
    const currency = shopCurrency ?? mine[0]?.currency ?? 'USD';
    const related = orders.filter(
      (order) => isSale(order) && order.lines.some((line) => line.vendorId === vendorId),
    );
    const salesCents = related
      .filter((order) => order.currency === currency)
      .reduce((sum, order) => sum + vendorSubtotal(order, vendorId), 0);

    return {
      products: mine.length,
      published: mine.filter((item) => item.published).length,
      outOfStock: mine.filter(
        (item) => item.published && typeof item.stock === 'number' && item.stock <= 0,
      ).length,
      orders: related.length,
      pending: related.filter(
        (order) =>
          order.status !== 'DELIVERED' && (order.vendorStatus?.[vendorId] ?? 'NEW') !== 'READY',
      ).length,
      salesCents,
      currency,
    };
  }

  /**
   * Ce que l'opérateur doit à une boutique, par devise, en unités entières.
   *
   * Seules comptent les commandes **encaissées en ligne** : l'argent d'une
   * commande payée au retrait n'est jamais passé par la passerelle. La part
   * devient disponible à la livraison ; avant, elle reste en attente. Les frais
   * de livraison et la commission ne reviennent pas au vendeur.
   */
  async vendorEarnings(vendorId: string): Promise<VendorEarnings> {
    const cents = new Map<string, { available: number; pending: number }>();
    for (const order of await this.orders.list()) {
      if (!isSale(order) || payableStatus(order) !== 'PAID') continue;
      const mine = order.lines.filter((line) => line.vendorId === vendorId);
      if (mine.length === 0) continue;
      const share = mine.reduce(
        (sum, line) => sum + line.lineTotalCents - (line.commissionCents ?? 0),
        0,
      );
      const row = cents.get(order.currency) ?? { available: 0, pending: 0 };
      row[order.status === 'DELIVERED' ? 'available' : 'pending'] += share;
      cents.set(order.currency, row);
    }
    return Object.fromEntries(
      [...cents].map(([currency, row]) => [
        currency,
        { available: Math.floor(row.available / 100), pending: Math.floor(row.pending / 100) },
      ]),
    );
  }

  /**
   * Relit une commande par référence + téléphone.
   *
   * C'est le même principe que le suivi public : le client confirme sa
   * commande juste après l'avoir passée, sans compte. Exiger les deux évite
   * qu'une référence devinée suffise à lire l'adresse de quelqu'un.
   */
  async findOrder(reference: string, phone: string): Promise<OrderRecord | null> {
    const wanted = reference.trim().toUpperCase();
    const digits = phone.replace(/\D/g, '');
    if (!wanted || digits.length < 4) return null;
    const items = await this.orders.list().catch(() => [] as OrderRecord[]);
    const match = items.find(
      (order) =>
        order.reference?.toUpperCase() === wanted &&
        order.phone.replace(/\D/g, '').endsWith(digits.slice(-4)),
    );
    return match ?? null;
  }

  /**
   * Commandes de la boutique d'un **client connecté**.
   *
   * Deux clés seulement, et aucune ne vient d'un formulaire :
   *  - l'adresse e-mail du compte (les commandes passées avec cette adresse) ;
   *  - le téléphone de sa fiche client, quand il en a enregistré un.
   *
   * Une commande sans e-mail et sans téléphone ne peut donc pas être « revendiquée »
   * par quelqu'un qui devinerait une référence : il faudrait déjà connaître le
   * numéro de la personne.
   */
  async ordersForClient(input: {
    uid?: string | null;
    email?: string | null;
    phone?: string | null;
  }): Promise<OrderRecord[]> {
    const uid = input.uid?.trim() || null;
    const email = input.email?.trim().toLowerCase() || null;
    const digits = (input.phone ?? '').replace(/\D/g, '');
    const phone = digits.length >= 6 ? digits : null;
    if (!uid && !email && !phone) return [];

    const items = await this.orders.list().catch(() => [] as OrderRecord[]);
    return items
      .filter((order) => {
        // Une commande revendiquée appartient à ce compte, et à lui seul.
        if (uid && order.claimedUid === uid) return true;
        // Une commande revendiquée par quelqu'un d'autre n'est pas la nôtre,
        // même si l'e-mail ou le téléphone coïncident (numéro partagé).
        if (order.claimedUid) return false;
        const orderEmail = (order.email ?? '').trim().toLowerCase();
        if (email && orderEmail && orderEmail === email) return true;
        if (phone) {
          const orderPhone = (order.phone ?? '').replace(/\D/g, '');
          // Le pays et le préfixe changent souvent : la comparaison porte sur
          // les neuf derniers chiffres, jamais sur la mise en forme saisie.
          if (orderPhone.length >= 6 && orderPhone.slice(-9) === phone.slice(-9)) {
            return true;
          }
        }
        return false;
      })
      .sort(byDateDesc);
  }

  /** Vignettes des articles d'une commande (photo de la ligne au moment de l'achat). */
  async orderLinePhotos(order: OrderRecord): Promise<Map<string, string>> {
    const catalogue = await this.products.list().catch(() => [] as ProductRecord[]);
    const byId = new Map(catalogue.map((item) => [item.id, item]));
    const photos = new Map<string, string>();
    for (const line of order.lines ?? []) {
      const photo = byId.get(line.productId)?.imageUrl;
      if (photo) photos.set(line.productId, photo);
    }
    return photos;
  }

  /**
   * Rattache une commande passée sans compte au compte du client.
   *
   * Deux facteurs, ceux du reçu : la référence **et** les 4 derniers chiffres
   * du téléphone saisi à la commande. Le serveur ne dit jamais lequel des deux
   * est faux — sinon une référence devinée suffirait à confirmer qu'une
   * commande existe. Une commande déjà revendiquée par un autre compte n'est
   * jamais reprise : le rattachement est définitif.
   */
  async claimOrder(uid: string, reference: string, phone: string): Promise<OrderRecord> {
    const wanted = reference.trim().toUpperCase();
    const digits = phone.replace(/\D/g, '');
    if (!wanted || digits.length < 4) {
      throw new NotFoundException('Commande introuvable.');
    }

    const items = await this.orders.list().catch(() => [] as OrderRecord[]);
    const match = items.find(
      (order) =>
        order.reference?.toUpperCase() === wanted &&
        order.phone.replace(/\D/g, '').endsWith(digits.slice(-4)),
    );
    if (!match) throw new NotFoundException('Commande introuvable.');
    if (match.claimedUid && match.claimedUid !== uid) {
      throw new ForbiddenException('Cette commande est déjà rattachée à un autre compte.');
    }
    if (match.claimedUid === uid) return match;

    await this.orders.put(
      match.id,
      { claimedUid: uid, updatedAt: new Date() } as unknown as Record<string, unknown>,
      { merge: true },
    );
    return { ...match, claimedUid: uid };
  }

  async getOrder(id: string): Promise<OrderRecord> {
    const order = await this.orders.get(id);
    if (!order) throw new NotFoundException('Commande introuvable.');
    return order;
  }

  async updateOrder(id: string, dto: UpdateOrderDto): Promise<OrderRecord> {
    const existing = await this.orders.get(id);
    if (!existing) throw new NotFoundException('Commande introuvable.');

    const patch: Record<string, unknown> = { updatedAt: new Date() };
    if (dto.status !== undefined && existing.status === 'CANCELLED' && dto.status !== 'CANCELLED') {
      // Rouvrir une commande annulée reprend le stock rendu — s'il en reste.
      if (existing.stockHeld === null) patch.stockHeld = await this.holdStock(existing.lines);
    }
    if (dto.status !== undefined) patch.status = dto.status;
    if (dto.internalNote !== undefined) patch.internalNote = dto.internalNote?.trim() || null;
    if (dto.totalCents !== undefined) patch.totalCents = Math.round(dto.totalCents);

    await this.orders.put(id, patch, { merge: true });
    if (dto.status === 'CANCELLED') await this.releaseOrderStock(id);
    return { ...existing, ...(patch as Partial<OrderRecord>), id } as OrderRecord;
  }
}

/**
 * Une commande telle que la voit un fournisseur dans sa liste.
 */
export type VendorOrderView = {
  id: string;
  reference: string;
  createdAt: Date;
  status: OrderStatus;
  orderStatus: OrderStatus;
  /** Paiement : seules les commandes payées (ou à encaisser) sont visibles. */
  paymentStatus?: 'PENDING' | 'PAID' | 'COD' | 'FAILED' | 'EXPIRED';
  lines: {
    /** Article commandé : sert à retrouver sa photo dans le catalogue. */
    productId?: string;
    name: string;
    quantity: number;
    unitPriceCents: number;
    lineTotalCents: number;
    /** Vignette de l'article, relue dans le catalogue de la boutique. */
    imageUrl?: string | null;
  }[];
  subtotalCents: number;
  currency: string;
  city: string | null;
  pickupAgencyId: string | null;
  /** Consigne de retrait laissée par le client, s'il y en a une. */
  note: string | null;
  /** Nom et téléphone : le vendeur doit pouvoir joindre qui a commandé. */
  customerName: string;
  customerPhone: string;
};

/** Un article du flux produits, au format attendu par Meta / Google. */
export type ProductFeedItem = {
  id: string;
  title: string;
  description: string;
  link: string;
  imageLink: string | null;
  additionalImageLinks: string[];
  price: string;
  salePrice?: string;
  availability: 'in_stock' | 'out_of_stock';
  brand: string;
  condition: string;
  productType?: string;
};

/** Le fournisseur ne prépare que ce qui est payé, ou à encaisser au retrait. */
function isPayable(order: OrderRecord): boolean {
  const pay = payableStatus(order);
  return pay === 'PAID' || pay === 'COD';
}

/** Une vente : commande payable et non annulée. */
function isSale(order: OrderRecord): boolean {
  return isPayable(order) && order.status !== 'CANCELLED';
}

/** Part d'une boutique dans une commande. */
function vendorSubtotal(order: OrderRecord, vendorId: string): number {
  return order.lines
    .filter((line) => line.vendorId === vendorId)
    .reduce((sum, line) => sum + line.lineTotalCents, 0);
}

/** Frais de livraison d'une commande : ce que le total ajoute aux articles. */
export function deliveryOf(order: OrderRecord): number {
  const lines = order.lines.reduce((sum, line) => sum + line.lineTotalCents, 0);
  return Math.max(0, order.totalCents - lines);
}

/** Frais de livraison dus, offerts à partir du seuil configuré. */
export function deliveryFeeFor(
  subtotalCents: number,
  settings: { deliveryFeeCents: number; freeDeliveryFromCents: number },
): number {
  const free =
    settings.freeDeliveryFromCents > 0 && subtotalCents >= settings.freeDeliveryFromCents;
  return free ? 0 : Math.max(0, settings.deliveryFeeCents);
}

/** Ligne montrée au client : sans la commission, qui regarde le vendeur. */
export type PublicOrderLine = Omit<OrderLineRecord, 'commissionCents'>;

export function publicLine(line: OrderLineRecord): PublicOrderLine {
  const { commissionCents: _commission, ...visible } = line;
  return visible;
}

/** Réponse à une commande déjà enregistrée, renvoyée une seconde fois. */
function replayOf(order: OrderRecord) {
  return {
    id: order.id,
    reference: order.reference,
    accepted: true,
    replayed: true,
    totalCents: order.totalCents,
    deliveryCents: deliveryOf(order),
    currency: order.currency,
    lines: order.lines.map(publicLine),
    paymentStatus: payableStatus(order),
    paymentHint: null,
    payment: publicPayment(order),
  };
}

const LATE_PAYMENT_NOTE =
  'Paiement reçu après expiration : vérifiez que l’article est encore disponible.';

/** Ce que le client a à payer, dans sa devise. */
function publicPayment(order: { payment?: OrderPayment | null }) {
  const payment = order.payment;
  return payment
    ? {
        country: payment.country,
        currency: payment.currency,
        amount: payment.amount,
        fee: payment.fee,
        url: payment.url,
      }
    : null;
}

function isOnSale(item: { priceCents: number; compareAtCents: number | null }): boolean {
  return item.compareAtCents !== null && item.compareAtCents > item.priceCents;
}

function feedPrice(cents: number, currency: string): string {
  return `${(cents / 100).toFixed(2)} ${currency}`;
}

/** Un prix barré sous le prix de vente annoncerait une fausse promotion. */
function assertPromotion(compareAtCents: number | null | undefined, priceCents: number): void {
  if (compareAtCents && compareAtCents <= priceCents) {
    throw new BadRequestException('Le prix barré doit être supérieur au prix de vente.');
  }
}

/**
 * Photos de galerie : nettoyées, dédoublonnées, plafonnées.
 *
 * Une valeur vide dans un tableau se traduit par une `<img src="">` qui
 * recharge la page entière sur certains navigateurs ; on la retire ici plutôt
 * que dans chaque écran.
 */
/** État payable d'une commande (les fichiers d'avant la passerelle = retrait). */
export function payableStatus(
  order: OrderRecord,
): 'PENDING' | 'PAID' | 'COD' | 'FAILED' | 'EXPIRED' {
  return order.paymentStatus ?? 'COD';
}

function cleanImages(images: string[] | undefined): string[] {
  if (!images?.length) return [];
  return Array.from(new Set(images.map((url) => url.trim()).filter(Boolean))).slice(0, 8);
}

/** Une URL d'image relative devient absolue pour le flux. */
function absoluteImage(url: string | null, base: string): string | null {
  if (!url) return null;
  if (/^https?:\/\//i.test(url)) return url;
  return `${base}${url.startsWith('/') ? '' : '/'}${url}`;
}
