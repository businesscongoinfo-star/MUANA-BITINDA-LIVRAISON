import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { FirestoreService } from '../firebase/firestore.service.js';
import { COLLECTIONS, byDateDesc, searchKey } from '../firebase/firestore.helpers.js';
import { newId } from '../firebase/firestore.utils.js';
import { documentStore } from '../common/document-store.js';
import {
  CreateOrderDto,
  CreateProductDto,
  ListOrdersQueryDto,
  UpdateOrderDto,
  UpdateProductDto,
  type OrderStatus,
} from './shop.dto.js';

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
  /** Prix barré (promotion), en centimes. */
  compareAtCents: number | null;
  /** Poids en grammes, pour le fret. */
  weightGrams: number | null;
  /** Mots-clés de recherche, séparés par des virgules. */
  tags: string | null;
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
  internalNote: string | null;
  clientKey: string | null;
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
  compareAtCents: number | null;
  stock: number | null;
  /** `false` quand le stock est épuisé : le bouton commander se désactive. */
  available: boolean;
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

  constructor(private readonly firestore: FirestoreService) {}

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
      compareAtCents: null,
      weightGrams: null,
      tags: null,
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
    const items = await this.products.list().catch(() => [] as ProductRecord[]);
    return items
      .filter((item) => item.published)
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
        compareAtCents: item.compareAtCents ?? null,
        stock: item.stock ?? null,
        available: item.stock === null || item.stock === undefined || item.stock > 0,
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
  }> {
    const items = await this.products.list().catch(() => [] as ProductRecord[]);
    const categories = Array.from(
      new Set(items.map((item) => item.category).filter((value): value is string => Boolean(value))),
    ).sort();

    return {
      products: items.length,
      published: items.filter((item) => item.published).length,
      outOfStock: items.filter(
        (item) => item.published && typeof item.stock === 'number' && item.stock <= 0,
      ).length,
      categories,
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
      compareAtCents: dto.compareAtCents ?? null,
      weightGrams: dto.weightGrams ?? null,
      tags: dto.tags?.trim() || null,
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
    if (dto.stock !== undefined) patch.stock = dto.stock;
    if (dto.published !== undefined) patch.published = dto.published;
    if (dto.sortOrder !== undefined) patch.sortOrder = dto.sortOrder;

    await this.products.put(id, patch, { merge: true });
    return { ...existing, ...(patch as Partial<ProductRecord>), id } as ProductRecord;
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

    const lines: OrderLineRecord[] = [];
    for (const line of dto.lines) {
      const product = byId.get(line.productId);
      if (!product) {
        throw new BadRequestException('Un article de la commande n’existe plus.');
      }
      if (!product.published) {
        throw new BadRequestException(`« ${product.name} » n’est plus en vente.`);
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
      lines.push({
        productId: product.id,
        name: product.name,
        unitPriceCents: product.priceCents,
        quantity: line.quantity,
        lineTotalCents: product.priceCents * line.quantity,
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
    const now = new Date();
    const id = newId();
    const reference = await this.nextReference(now);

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
      internalNote: null,
      clientKey: dto.clientKey?.trim() || null,
      createdAt: now,
      updatedAt: now,
    };

    await this.orders.put(id, record, { merge: false });
    await this.decrementStock(lines);

    return {
      id,
      reference,
      accepted: true,
      replayed: false,
      totalCents,
      currency,
      lines,
    };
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
  async listOrders(query: ListOrdersQueryDto = {}): Promise<{
    data: OrderRecord[];
    meta: { total: number; newCount: number };
  }> {
    const items = await this.orders.list().catch(() => [] as OrderRecord[]);
    const term = query.search?.trim().toLowerCase();
    const filtered = items
      .filter((order) => !query.status || order.status === query.status)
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
        newCount: items.filter((order) => order.status === 'NEW').length,
      },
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
