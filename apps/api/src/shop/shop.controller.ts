import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { returnSiteUrl } from '../common/public-site.js';
import { FirebaseAuthGuard, ManagerGuard } from '../firebase/auth.guard.js';
import { ShopService, deliveryOf, payableStatus, publicLine } from './shop.service.js';
import { ShopSettingsService } from './shop-settings.service.js';
import { ShopVendorService } from './shop-vendor.service.js';
import {
  CreateOrderDto,
  CreateProductDto,
  ListOrdersFilterDto,
  ListOrdersQueryDto,
  ShopChannelDto,
  ShopSettingsDto,
  ShopStaffDto,
  SubscriptionActionDto,
  SubscriptionConfigDto,
  UpdateOrderDto,
  UpdateProductDto,
  UpdateShopStaffDto,
  type ShopChannel,
} from './shop.dto.js';

/**
 * Boutique publique.
 *
 * Deux routes seulement sont ouvertes sans compte :
 *  - lire les articles **publiés** (projection minimale, sans donnée interne) ;
 *  - déposer une commande, puis la relire avec sa référence et son téléphone.
 *
 * Aucune liste de commandes n'est exposée : chaque commande contient le nom,
 * le téléphone et l'adresse d'un client.
 */
@Controller('shop')
export class PublicShopController {
  constructor(
    private readonly shop: ShopService,
    private readonly settingsService: ShopSettingsService,
    private readonly vendors: ShopVendorService,
  ) {}

  /** Articles en vente, triés par ordre d'affichage. */
  @Get('products')
  products() {
    return this.shop.publicProducts();
  }

  /**
   * Réglages publics de la vitrine (horaires, frais, mention de paiement).
   *
   * Aucune donnée interne n'en sort : ce document ne contient que ce qui est
   * affiché au client. Les connecteurs et l'équipe ne sont jamais publics.
   */
  @Get('settings')
  settings() {
    return this.settingsService.read();
  }

  /**
   * Flux produits pour les plateformes publicitaires.
   *
   * Route ouverte, comme tout flux marchand : Meta, Shopify, Chariow et YouCan
   * viennent le lire sans authentification. Elle ne contient que le catalogue
   * publié — jamais une commande ni un client.
   */
  @Get('feed')
  async feed(@Req() request: { headers: Record<string, string | undefined> }) {
    return this.shop.feedXml(publicOrigin(request.headers));
  }

  /** Dépôt d'une commande (rejouable avec `clientKey`). */
  @Post('orders')
  createOrder(@Body() dto: CreateOrderDto, @Headers('origin') origin?: string) {
    return this.shop.createOrder(dto, returnSiteUrl(origin));
  }

  /**
   * Relecture d'une commande : référence + 4 derniers chiffres du téléphone.
   *
   * Un `404` volontaire quand l'un des deux ne correspond pas — on ne dit pas
   * lequel, pour ne pas laisser deviner les références existantes.
   */
  @Get('orders/:reference')
  async order(@Param('reference') reference: string, @Query('phone') phone?: string) {
    const order = await this.shop.findOrder(reference, phone ?? '');
    if (!order) throw new NotFoundException('Commande introuvable.');
    return {
      reference: order.reference,
      status: order.status,
      lines: order.lines.map(publicLine),
      totalCents: order.totalCents,
      deliveryCents: deliveryOf(order),
      paymentStatus: payableStatus(order),
      currency: order.currency,
      pickupAgencyId: order.pickupAgencyId,
      createdAt: order.createdAt,
    };
  }
}

/**
 * Gestion de la boutique, réservée à l'équipe.
 *
 * `settings.manage` est la permission qui ouvre déjà les Réglages du site :
 * publier un article relève du même niveau de confiance que changer le nom de
 * la marque.
 */
@Controller('shop/admin')
@UseGuards(FirebaseAuthGuard, ManagerGuard('settings.manage'))
export class ShopAdminController {
  constructor(
    private readonly shop: ShopService,
    private readonly settingsService: ShopSettingsService,
    // Abonnement manuel des boutiques : configuration et validations.
    private readonly vendors: ShopVendorService,
  ) {}

  /** Compteurs du tableau de bord : articles, publiés, épuisés, rayons. */
  @Get('stats')
  stats() {
    return this.shop.stats();
  }

  // ------------------------------------------------------------- réglages

  // --------------------------------------------------------- abonnement

  /** Configuration globale + état de chaque boutique (abonnement manuel). */
  @Get('subscription')
  subscription() {
    return this.vendors.adminSubscriptionView();
  }

  /** Montant, devise, instructions et activation de l'abonnement. */
  @Patch('subscription')
  updateSubscription(@Body() dto: SubscriptionConfigDto) {
    return this.vendors.updateSubscriptionConfig(dto);
  }

  /** Validation ou refus d'un paiement déposé par un vendeur. */
  @Post('subscription/validate')
  validateSubscription(@Body() dto: SubscriptionActionDto) {
    return this.vendors.validateSubscriptionPayment(dto.vendorId, dto.action, dto.reference);
  }

  @Get('settings')
  readSettings() {
    return this.settingsService.read();
  }

  @Patch('settings')
  updateSettings(@Body() dto: ShopSettingsDto) {
    return this.settingsService.update(dto);
  }

  // ---------------------------------------------------------------- équipe

  @Get('staff')
  listStaff() {
    return this.settingsService.listStaff();
  }

  @Post('staff')
  addStaff(@Body() dto: ShopStaffDto) {
    return this.settingsService.addStaff(dto);
  }

  @Patch('staff/:id')
  updateStaff(@Param('id') id: string, @Body() dto: UpdateShopStaffDto) {
    return this.settingsService.updateStaff(id, dto);
  }

  @Delete('staff/:id')
  removeStaff(@Param('id') id: string) {
    return this.settingsService.removeStaff(id);
  }

  // ---------------------------------------------------------- plateformes

  @Get('channels')
  listChannels() {
    return this.settingsService.listChannels();
  }

  @Post('channels')
  saveChannel(@Body() dto: ShopChannelDto) {
    return this.settingsService.saveChannel(dto);
  }

  /**
   * Vérifie la configuration d'une plateforme.
   *
   * Aucun appel sortant : voir `ShopSettingsService.testChannel`. Le résultat
   * dit ce qui est vérifiable ici et date le contrôle.
   */
  @Post('channels/:channel/test')
  testChannel(@Param('channel') channel: ShopChannel) {
    const origin =
      process.env.PUBLIC_SITE_URL?.trim() ?? 'https://muana-bitinda-livraison-web.vercel.app';
    return this.settingsService.testChannel(channel, origin);
  }

  @Get('products')
  listProducts() {
    return this.shop.listProducts();
  }

  @Post('products')
  createProduct(@Body() dto: CreateProductDto) {
    return this.shop.createProduct(dto);
  }

  @Patch('products/:id')
  updateProduct(@Param('id') id: string, @Body() dto: UpdateProductDto) {
    return this.shop.updateProduct(id, dto);
  }

  @Delete('products/:id')
  deleteProduct(@Param('id') id: string) {
    return this.shop.deleteProduct(id);
  }

  @Get('orders')
  listOrders(@Query() query: ListOrdersFilterDto) {
    return this.shop.listOrders(query);
  }

  @Get('orders/:id')
  getOrder(@Param('id') id: string) {
    return this.shop.getOrder(id);
  }

  @Patch('orders/:id')
  updateOrder(@Param('id') id: string, @Body() dto: UpdateOrderDto) {
    return this.shop.updateOrder(id, dto);
  }
}

/**
 * Place de marché côté vitrine.
 *
 * Séparée du reste pour une raison de lisibilité : ces routes parlent des
 * **boutiques**, pas des articles. La vitrine les charge en même temps que le
 * catalogue pour afficher les badges vendeur et l'annuaire.
 */
@Controller('shop/marketplace')
export class ShopMarketplaceController {
  constructor(private readonly vendors: ShopVendorService) {}

  /**
   * Annuaire public des boutiques validées.
   *
   * Chemin distinct de `/shop/vendors` (réservé à la direction) : deux routes
   * de même forme auraient fait répondre l'annuaire public aux décisions
   * d'administration, ou l'inverse.
   */
  @Get()
  async overview() {
    const [vendors, settings] = await Promise.all([
      this.vendors.publicVendors(),
      this.vendors.readMarketplaceSettings(),
    ]);
    return {
      vendors,
      /** Ouverture des candidatures : la vitrine peut afficher « devenir vendeur ». */
      openToVendors: true,
      autoApprove: settings.autoApprove,
    };
  }

  /** Une boutique publique, par son adresse (`/boutique/b/monsieur-cafe`). */
  @Get(':slug')
  async vendor(@Param('slug') slug: string) {
    const found = await this.vendors.publicVendorBySlug(slug);
    if (!found) throw new NotFoundException('Boutique introuvable.');
    return found;
  }
}

/**
 * Origine publique du site, pour construire les liens absolus du flux.
 *
 * Derrière Vercel, `host` est le domaine qui sert l'API ; `x-forwarded-host`
 * porte celui du site quand la requête vient d'un proxy. On préfère l'origine
 * configurée (`PUBLIC_SITE_URL`) : un flux pointe vers le site, pas vers l'API.
 */
function publicOrigin(headers: Record<string, string | undefined>): string {
  const configured = process.env.PUBLIC_SITE_URL?.trim();
  if (configured) return configured.replace(/\/$/, '');

  const host = headers['x-forwarded-host'] ?? headers.host ?? 'localhost:3000';
  const proto = headers['x-forwarded-proto'] ?? 'https';
  return `${proto}://${host}`;
}
