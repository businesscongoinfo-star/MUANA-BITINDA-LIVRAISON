import {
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
import { ShopVendorService, commissionOf, type VendorRecord } from './shop-vendor.service.js';
import { MailerService } from '../notifications/mailer.service.js';
import {
  newOrderVendorEmail,
  orderJustificationEmail,
  paymentFailedEmail,
  paymentRequestEmail,
} from '../notifications/notification-templates.js';
import { MonerailsService } from '../payments/monerails.service.js';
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
  ) {}

  /** Boutiques visibles ; vide quand la place de marché n'est pas branchée. */
  private async visibleVendors(): Promise<Map<string, { slug: string; name: string }>> {
    if (!this.vendors) return new Map();
    const list = await this.vendors.list().catch(() => []);
    return new Map(
      list
        .filter((vendor) => vendor.status === 'ACTIVE' && vendor.open !== false)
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
        link: `${base}/boutique?article=${encodeURIComponent(item.id)}`,
        imageLink: absoluteImage(item.imageUrl, base),
        additionalImageLinks: item.images
          .map((url) => absoluteImage(url, base))
          .filter((url): url is string => Boolean(url)),
        price: `${(item.priceCents / 100).toFixed(2)} ${item.currency}`,
        salePrice:
          item.compareAtCents && item.compareAtCents > item.priceCents
            ? `${(item.priceCents / 100).toFixed(2)} ${item.currency}`
            : undefined,
        availability: item.stock === 0 ? 'out_of_stock' : 'in_stock',
        brand: 'NATAPHIL',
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
    vendorSalesCents: number;
  }> {
    const items = await this.products.list().catch(() => [] as ProductRecord[]);
    const categories = Array.from(
      new Set(items.map((item) => item.category).filter((value): value is string => Boolean(value))),
    ).sort();

    const vendors = this.vendors ? await this.vendors.list().catch(() => []) : [];
    const orders = await this.orders.list().catch(() => [] as OrderRecord[]);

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
    if (dto.compareAtCents !== undefined) patch.compareAtCents = dto.compareAtCents;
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
  async createOrder(dto: CreateOrderDto): Promise<{
    id: string | null;
    reference: string;
    accepted: boolean;
    replayed: boolean;
    totalCents: number;
    currency: string;
    lines: OrderLineRecord[];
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
      if (previous) {
        return {
          id: previous.id,
          reference: previous.reference,
          accepted: true,
          replayed: true,
          totalCents: previous.totalCents,
          currency: previous.currency,
          lines: previous.lines,
        };
      }
    }

    const catalogue = await this.products.list().catch(() => [] as ProductRecord[]);
    const byId = new Map(catalogue.map((item) => [item.id, item]));

    // Boutiques : la part de chaque fournisseur est figée à l'achat. Un article
    // d'une boutique non validée (ou fermée) est refusé comme un article
    // dépublié — la validation ne doit pas pouvoir être contournée par le
    // panier.
    const vendorList = this.vendors ? await this.vendors.list().catch(() => []) : [];
    const vendorById = new Map(vendorList.map((vendor) => [vendor.id, vendor]));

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
        if (!vendor || vendor.status !== 'ACTIVE' || vendor.open === false) {
          throw new BadRequestException(`« ${product.name} » n’est plus en vente.`);
        }
      }
      if (product.stock !== null && product.stock !== undefined) {
        if (product.stock < line.quantity) {
          throw new BadRequestException(
            product.stock === 0
              ? `« ${product.name} » est épuisé.`
              : `« ${product.name} » : il ne reste que ${product.stock} exemplaire(s).`,
          );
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

    const totalCents = lines.reduce((sum, line) => sum + line.lineTotalCents, 0);
    const commissionCents = lines.reduce((sum, line) => sum + line.commissionCents, 0);
    const now = new Date();
    const id = newId();
    const reference = await this.nextReference(now);

    // Paiement Mobile Money : la collection part AVANT la commande — si le
    // client refuse ou si la passerelle répond, aucune commande fantôme ne
    // reste en base. Le retrait (défaut) ne touche jamais à l'API.
    const paymentMethod = dto.paymentMethod === 'ONLINE' ? ('ONLINE' as const) : ('RETRAIT' as const);
    let collection: { id: string; message: string | null; ussdCode: string | null } | null = null;
    if (paymentMethod === 'ONLINE') {
      if (currency !== 'XAF') {
        throw new BadRequestException(
          'Le paiement Mobile Money n’est disponible qu’en francs CFA (XAF) : choisissez le paiement au retrait pour cette commande.',
        );
      }
      const phone = dto.paymentPhone?.trim() ?? '';
      if (phone.length < 6) {
        throw new BadRequestException('Indiquez votre numéro Mobile Money pour payer maintenant.');
      }
      if (!this.monerails?.configured) {
        throw new BadRequestException(
          'Paiement Mobile Money indisponible pour le moment : choisissez le paiement au retrait.',
        );
      }
      collection = await this.monerails.createCollection({
        amountMinor: Math.round(totalCents / 100),
        currency: 'XAF',
        phone,
        customerName: dto.fullName,
        description: `Commande ${reference}`,
        clientReference: reference,
        metadata: { order_reference: reference },
        idempotencyKey: `order-${reference}`,
      });
    }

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
      vendorStatus: Object.fromEntries(
        lines
          .filter((line) => line.vendorId)
          .map((line) => [line.vendorId as string, 'NEW' as OrderStatus]),
      ),
      internalNote: null,
      clientKey: dto.clientKey?.trim() || null,
      claimedUid: null,
      paymentMethod,
      paymentStatus: paymentMethod === 'ONLINE' ? 'PENDING' : 'COD',
      paymentPhone: paymentMethod === 'ONLINE' ? (dto.paymentPhone?.trim() ?? null) : null,
      paymentCollectionId: collection?.id ?? null,
      createdAt: now,
      updatedAt: now,
    };

    await this.orders.put(id, record, { merge: false });
    await this.decrementStock(lines);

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
      currency,
      lines,
      paymentStatus: record.paymentStatus,
      paymentHint: collection
        ? { message: collection.message, ussdCode: collection.ussdCode }
        : null,
    };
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
    if (payableStatus(order) !== 'PENDING') return;

    const updated: OrderRecord = { ...order, paymentStatus: status, updatedAt: new Date() };
    await this.orders.put(order.id, updated, { merge: false });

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
    return { paymentStatus: payableStatus(order) };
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
      const subtotalCents = record.lines.reduce((sum, line) => sum + line.lineTotalCents, 0);
      const deliveryCents = Math.max(0, record.totalCents - subtotalCents);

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
   * Décrémente le stock des articles suivis.
   *
   * Un stock qui passerait sous zéro est ramené à zéro : deux commandes
   * simultanées sur le dernier exemplaire ne doivent pas produire un stock
   * négatif, et la commande déjà acceptée reste honorée manuellement.
   */
  private async decrementStock(lines: OrderLineRecord[]): Promise<void> {
    for (const line of lines) {
      const product = await this.products.get(line.productId).catch(() => null);
      if (!product || product.stock === null || product.stock === undefined) continue;
      const next = Math.max(0, product.stock - line.quantity);
      await this.products
        .put(line.productId, { stock: next, updatedAt: new Date() }, { merge: true })
        .catch((cause: unknown) => {
          // Le stock n'est pas critique : la commande est enregistrée, l'équipe
          // ajustera. On trace plutôt que d'échouer après coup.
          this.logger.warn(`Stock non mis à jour pour ${line.productId}: ${String(cause)}`);
        });
    }
  }

  /** Référence lisible `CMD-2026-000001`, comme les devis. */
  private async nextReference(now: Date): Promise<string> {
    const year = now.getFullYear();
    let count = 0;
    try {
      const all = await this.orders.list();
      count = all.filter((order) => order.reference?.startsWith(`CMD-${year}-`)).length;
    } catch {
      count = 0;
    }
    return `CMD-${year}-${String(count + 1).padStart(6, '0')}`;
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
        commissionCents: filtered.reduce(
          (sum, order) => sum + (order.commissionCents ?? 0),
          0,
        ),
      },
    };
  }

  /**
   * Commandes vues par un fournisseur.
   *
   * **Projection volontairement réduite** : le numéro de commande, les
   * articles de *sa* boutique, les quantités, la ville de retrait et
   * l'avancement. Ni nom, ni téléphone, ni adresse : le fournisseur prépare un
   * colis, il ne reçoit pas le carnet d'adresses des clients. C'est l'opérateur
   * qui prend contact et organise la remise.
   */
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

  async vendorOrders(vendorId: string): Promise<VendorOrderView[]> {
    const items = await this.orders.list().catch(() => [] as OrderRecord[]);
    const photos = await this.photoByProduct(vendorId);
    return items
      .filter((order) => order.lines.some((line) => line.vendorId === vendorId))
      // Gate de paiement : le fournisseur ne prépare que les commandes
      // payées — Mobile Money confirmé (`PAID`) ou à encaisser au retrait
      // (`COD`, historique). En attente ou échouée : masquée.
      .filter((order) => {
        const pay = payableStatus(order);
        return pay === 'PAID' || pay === 'COD';
      })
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
    const mine = items.filter((order) => order.lines.some((line) => line.vendorId === vendorId));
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
      const spent = order.lines
        .filter((line) => line.vendorId === vendorId)
        .reduce((sum, line) => sum + line.lineTotalCents, 0);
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
    if (!order || !order.lines.some((line) => line.vendorId === vendorId)) {
      throw new NotFoundException('Commande introuvable.');
    }
    const photos = await this.photoByProduct(vendorId);
    const lines = order.lines
      .filter((line) => line.vendorId === vendorId)
      .map((line) => ({ ...line, imageUrl: photos.get(line.productId) ?? null }));
    const subtotalCents = lines.reduce((sum, line) => sum + line.lineTotalCents, 0);
    // Les frais de livraison restent au prorata de la part du vendeur : c'est
    // ce qu'il facture, jamais les frais d'une autre boutique de la commande.
    const total = order.totalCents || subtotalCents;
    const deliveryCents = Math.max(0, total - (order.lines.reduce((sum, l) => sum + l.lineTotalCents, 0)));
    const share = total > 0 ? subtotalCents / Math.max(1, total) : 1;
    return {
      order,
      lines,
      subtotalCents,
      deliveryCents: Math.round(deliveryCents * Math.min(1, share)),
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

    await this.orders.put(
      orderId,
      { vendorStatus: { ...(order.vendorStatus ?? {}), [vendorId]: status }, updatedAt: new Date() },
      { merge: true },
    );
    return { updated: true, status };
  }

  /** Chiffres d'une boutique : articles, publiés, épuisés, ventes. */
  async vendorStats(vendorId: string): Promise<{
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
    const related = orders.filter((order) =>
      order.lines.some((line) => line.vendorId === vendorId),
    );
    const salesCents = related.reduce(
      (sum, order) =>
        sum +
        order.lines
          .filter((line) => line.vendorId === vendorId)
          .reduce((inner, line) => inner + line.lineTotalCents, 0),
      0,
    );

    return {
      products: mine.length,
      published: mine.filter((item) => item.published).length,
      outOfStock: mine.filter(
        (item) => item.published && typeof item.stock === 'number' && item.stock <= 0,
      ).length,
      orders: related.length,
      pending: related.filter((order) => (order.vendorStatus?.[vendorId] ?? 'NEW') !== 'READY')
        .length,
      salesCents,
      currency: mine[0]?.currency ?? 'USD',
    };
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
    if (dto.status !== undefined) patch.status = dto.status;
    if (dto.internalNote !== undefined) patch.internalNote = dto.internalNote?.trim() || null;
    if (dto.totalCents !== undefined) patch.totalCents = Math.round(dto.totalCents);

    await this.orders.put(id, patch, { merge: true });
    return { ...existing, ...(patch as Partial<OrderRecord>), id } as OrderRecord;
  }
}

/**
 * Une commande telle que la voit un fournisseur.
 *
 * Volontairement sans données client : voir `vendorOrders`.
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
