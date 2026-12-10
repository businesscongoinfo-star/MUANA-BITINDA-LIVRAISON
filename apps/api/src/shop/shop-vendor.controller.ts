import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  FirebaseAuthGuard,
  ManagerGuard,
  type AuthenticatedRequest,
} from '../firebase/auth.guard.js';
import { FirebaseAuthService } from '../firebase/auth.service.js';
import { ShopService } from './shop.service.js';
import { ShopVendorService } from './shop-vendor.service.js';
import {
  CreateProductDto,
  ListVendorsQueryDto,
  ReviewVendorDto,
  UpdateProductDto,
  UpdateVendorDto,
  VendorApplicationDto,
} from './shop.dto.js';

/**
 * Espace fournisseur.
 *
 * Ouvert à **tout compte connecté** — un fournisseur n'est pas un membre du
 * personnel, il n'a donc aucune permission de l'entreprise. Chaque route
 * retrouve la boutique par le compte (`ownerUid`) : un identifiant de boutique
 * reçu du navigateur ne sert jamais à choisir la boutique, seulement à la
 * nommer. C'est ce qui empêche un fournisseur de lire ou de modifier le
 * catalogue d'un autre.
 *
 * Ce qu'un fournisseur ne peut pas faire, et qui reste ici par construction :
 *  - lire une commande complète (nom, téléphone, adresse du client) ;
 *  - changer le statut global d'une commande ;
 *  - fixer sa commission ou valider sa propre boutique.
 */
@Controller('shop/vendor')
@UseGuards(FirebaseAuthGuard)
export class ShopVendorController {
  constructor(
    private readonly vendors: ShopVendorService,
    private readonly shop: ShopService,
    private readonly auth: FirebaseAuthService,
  ) {}

  /**
   * Vrai quand l'appelant fait partie de l'équipe.
   *
   * La permission `settings.manage` ouvre déjà la gestion des boutiques ; un
   * simple membre du personnel ne doit pas devenir fournisseur par accident,
   * mais il n'est pas non plus un fournisseur : on le traite comme un
   * opérateur pour ses propres essais.
   */
  private isOperator(request: AuthenticatedRequest): boolean {
    const user = request.user;
    if (!user) return false;
    return Boolean(user.permissions?.includes('settings.manage'));
  }

  /** Crée la boutique du compte connecté. */
  @Post()
  async apply(@Req() request: AuthenticatedRequest, @Body() dto: VendorApplicationDto) {
    const user = request.user!;
    return this.vendors.apply(user.uid, user.email ?? null, dto);
  }

  /** La boutique du compte connecté, ou `null` si le compte n'en a pas. */
  @Get()
  async mine(@Req() request: AuthenticatedRequest) {
    const vendor = await this.vendors.findByOwner(request.user!.uid);
    return vendor ?? null;
  }

  @Patch()
  async updateOwn(@Req() request: AuthenticatedRequest, @Body() dto: UpdateVendorDto) {
    return this.vendors.updateOwn(request.user!.uid, dto);
  }

  /** Chiffres de la boutique : articles, ventes, commandes à préparer. */
  @Get('stats')
  async stats(@Req() request: AuthenticatedRequest) {
    const vendor = await this.vendors.requireOwned(request.user!.uid);
    return this.shop.vendorStats(vendor.id);
  }

  // ------------------------------------------------------------- catalogue

  @Get('products')
  async products(@Req() request: AuthenticatedRequest) {
    const vendor = await this.vendors.requireOwned(request.user!.uid);
    const all = await this.shop.listProducts();
    return all.filter((product) => product.vendorId === vendor.id);
  }

  @Post('products')
  async createProduct(
    @Req() request: AuthenticatedRequest,
    @Body() dto: CreateProductDto,
  ) {
    const vendor = await this.vendors.requireOwned(request.user!.uid);
    // Le rattachement vient du serveur, jamais du formulaire.
    return this.shop.createProduct({ ...dto, vendorId: vendor.id });
  }

  @Patch('products/:id')
  async updateProduct(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: UpdateProductDto,
  ) {
    const vendor = await this.vendors.requireOwned(request.user!.uid);
    const product = await this.shop.productForOwner(id, vendor.id);
    if (!product) throw new NotFoundException('Article introuvable.');
    return this.shop.updateProduct(id, { ...dto, vendorId: vendor.id });
  }

  @Delete('products/:id')
  async deleteProduct(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    const vendor = await this.vendors.requireOwned(request.user!.uid);
    const product = await this.shop.productForOwner(id, vendor.id);
    if (!product) throw new NotFoundException('Article introuvable.');
    return this.shop.deleteProduct(id);
  }

  // ------------------------------------------------------------- commandes

  /** Commandes à préparer — sans les coordonnées du client. */
  @Get('orders')
  async orders(@Req() request: AuthenticatedRequest) {
    const vendor = await this.vendors.requireOwned(request.user!.uid);
    if (vendor.status !== 'ACTIVE') {
      throw new ForbiddenException(
        'Votre boutique n’est pas encore validée : les commandes apparaîtront ici une fois la boutique active.',
      );
    }
    return this.shop.vendorOrders(vendor.id);
  }

  @Patch('orders/:id')
  async setOrderStatus(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() body: { status?: string },
  ) {
    const vendor = await this.vendors.requireOwned(request.user!.uid);
    const status = (body?.status ?? '') as 'NEW' | 'PREPARING' | 'READY';
    return this.shop.setVendorStatus(vendor.id, id, status);
  }

  /**
   * Qui suis-je, côté fournisseur ?
   *
   * Le front a besoin de savoir s'il doit afficher « créer ma boutique » ou le
   * tableau de bord. On renvoie aussi le statut, pour que l'écran explique
   * l'attente de validation au lieu d'un catalogue vide.
   */
  @Get('session')
  async session(@Req() request: AuthenticatedRequest) {
    const user = request.user!;
    const vendor = await this.vendors.findByOwner(user.uid);
    // Sans Firestore, la fiche équipe est introuvable : on ne peut pas dire si
    // l'appelant appartient au personnel. On répond `false` plutôt que de
    // laisser croire à un accès d'administration.
    const member = await this.auth.findMember(user.uid).catch(() => null);
    const settings = await this.vendors.readMarketplaceSettings();

    return {
      uid: user.uid,
      email: user.email ?? null,
      vendor: vendor
        ? {
            id: vendor.id,
            name: vendor.name,
            slug: vendor.slug,
            status: vendor.status,
            open: vendor.open,
            commissionBps: vendor.commissionBps,
            reviewNote: vendor.reviewNote,
            currency: vendor.currency,
            // Réglages de la boutique : le tableau de bord les pré-remplissait
            // avec des chaînes vides, si bien qu'enregistrer ses horaires
            // depuis « Réglages » effaçait sa description et sa ville.
            city: vendor.city,
            country: vendor.country,
            phone: vendor.phone,
            contactName: vendor.contactName,
            description: vendor.description,
            email: vendor.email,
            pickupInfo: vendor.pickupInfo,
          }
        : null,
      /** Un membre du personnel peut aussi ouvrir une boutique ; on le dit. */
      isStaff: Boolean(member),
      canSelfApprove: settings.autoApprove,
    };
  }
}

/**
 * Gestion des boutiques par la direction.
 *
 * Séparée de `shop/admin` (réservé à `settings.manage`) pour une raison
 * simple : ce sont les seules routes qui donnent une vue sur les revenus d'un
 * tiers, elles méritent d'être nommées.
 */
@Controller('shop/vendors')
@UseGuards(FirebaseAuthGuard, ManagerGuard('settings.manage'))
export class ShopVendorsAdminController {
  constructor(private readonly vendors: ShopVendorService) {}

  @Get()
  list(@Query() query: ListVendorsQueryDto) {
    return this.vendors.list().then((items) => {
      const term = query.search?.trim().toLowerCase();
      return items
        .filter((item) => !query.status || item.status === query.status)
        .filter(
          (item) =>
            !term ||
            `${item.name} ${item.slug} ${item.city} ${item.contactName} ${item.ownerEmail ?? ''} ${item.phone}`
              .toLowerCase()
              .includes(term),
        );
    });
  }

  @Get('settings')
  marketplaceSettings() {
    return this.vendors.readMarketplaceSettings();
  }

  /**
   * Réglages de la place de marché.
   *
   * `autoApprove` reste à `false` par défaut : ouvrir la publication sans
   * relecture est une décision commerciale, pas un réglage technique. Le taux
   * par défaut s'applique aux nouvelles boutiques seulement — changer le taux
   * global ne réécrit pas les contrats déjà acceptés.
   */
  @Patch('settings')
  updateMarketplaceSettings(
    @Body() body: { autoApprove?: boolean; defaultCommissionBps?: number },
  ) {
    return this.vendors.updateMarketplaceSettings({
      autoApprove: body.autoApprove,
      defaultCommissionBps: body.defaultCommissionBps,
    });
  }

  @Get(':id')
  get(@Param('id') id: string) {
    return this.vendors.get(id);
  }

  @Patch(':id')
  review(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: ReviewVendorDto,
  ) {
    const reviewer = request.user?.email ?? request.user?.uid ?? 'inconnu';
    return this.vendors.review(id, reviewer, dto);
  }
}
