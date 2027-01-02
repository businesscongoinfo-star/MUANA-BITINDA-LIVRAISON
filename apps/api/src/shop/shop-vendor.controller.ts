import {
  Body,
  BadRequestException,
  Controller,
  Delete,
  ForbiddenException,
  Res,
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
import {
  FirebaseAuthGuard,
  ManagerGuard,
  type AuthenticatedRequest,
} from '../firebase/auth.guard.js';
import { FirebaseAuthService } from '../firebase/auth.service.js';
import { FirebaseAccountsService } from '../firebase/firebase-accounts.service.js';
import { ShopService } from './shop.service.js';
import type { OrderStatus } from './shop.dto.js';
import { buildInvoicePdf, invoiceNumber } from './shop-invoice-pdf.js';
import { ShopVendorService } from './shop-vendor.service.js';
import { ShopMessagesService } from './shop-messages.service.js';
import {
  AddVendorMemberDto,
  CreateProductDto,
  CreateVendorInviteDto,
  ListVendorsQueryDto,
  MarketplaceSettingsDto,
  PaySubscriptionDto,
  PaySubscriptionOnlineDto,
  ReviewVendorDto,
  UpdateProductDto,
  UpdateVendorDto,
  UpdateVendorMemberDto,
  VendorApplicationDto,
  VendorReplyDto,
} from './shop.dto.js';
import { FeatureGate } from '../common/features.js';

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
 *  - lire une commande qui ne contient aucun article de sa boutique ;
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
    private readonly shopMessages: ShopMessagesService,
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
  @UseGuards(FeatureGate('vendorSignup'))
  async apply(@Req() request: AuthenticatedRequest, @Body() dto: VendorApplicationDto) {
    const user = request.user!;
    return this.vendors.apply(user.uid, user.email ?? null, dto);
  }

  /** La boutique du compte connecté, ou `null` si le compte n'en a pas. */
  @Get()
  async mine(@Req() request: AuthenticatedRequest) {
    const vendor = (await this.vendors.findByOwner(request.user!.uid)) ?? (await this.vendors.findByMember(request.user!.uid))?.vendor ?? null;
    return vendor ?? null;
  }

  @Patch()
  async updateOwn(@Req() request: AuthenticatedRequest, @Body() dto: UpdateVendorDto) {
    // La fiche de la boutique (nom, logo, description) engage la vitrine
    // publique : le propriétaire seul la modifie, même si un membre a reçu
    // les droits « réglages » — ces droits ouvrent la lecture, pas la marque.
    if (!(await this.vendors.findByOwner(request.user!.uid))) {
      throw new ForbiddenException(
        'Seul le propriétaire modifie la fiche de la boutique.',
      );
    }
    return this.vendors.updateOwn(request.user!.uid, dto);
  }

  // --------------------------------------------------------- abonnement

  /**
   * État d'abonnement du propriétaire : configuration à payer (montant,
   * devise, instructions) et statut — à jour, à régler, en attente.
   */
  @Get('subscription')
  subscription(@Req() request: AuthenticatedRequest) {
    return this.vendors.subscriptionForOwner(request.user!.uid);
  }

  /**
   * Dépôt de la référence du paiement (virement ou Mobile Money) : l'admin
   * la valide ensuite. Aucune passerelle, aucune clé.
   */
  @Post('subscription/pay')
  paySubscription(@Req() request: AuthenticatedRequest, @Body() dto: PaySubscriptionDto) {
    return this.vendors.submitSubscriptionPayment(request.user!.uid, dto.reference);
  }

  /**
   * Paiement d'abonnement par Mobile Money : push USSD au numéro du vendeur,
   * confirmation par le webhook. Le dépôt manuel ci-dessus reste le secours.
   */
  @Post('subscription/pay-online')
  paySubscriptionOnline(
    @Req() request: AuthenticatedRequest,
    @Body() dto: PaySubscriptionOnlineDto,
    @Headers('origin') origin?: string,
  ) {
    return this.vendors.paySubscriptionOnline(
      request.user!.uid,
      dto.phone ?? '',
      dto.country,
      returnSiteUrl(origin),
    );
  }

  /** Chiffres de la boutique : articles, ventes, commandes à préparer. */
  @Get('stats')
  async stats(@Req() request: AuthenticatedRequest) {
    const { vendor } = await this.vendors.access(request.user!.uid);
    return this.shop.vendorStats(vendor.id, vendor.currency);
  }

  // ------------------------------------------------------------- catalogue

  @Get('products')
  async products(@Req() request: AuthenticatedRequest) {
    const { vendor } = await this.vendors.access(request.user!.uid);
    const all = await this.shop.listProducts();
    return all.filter((product) => product.vendorId === vendor.id);
  }

  @Post('products')
  async createProduct(
    @Req() request: AuthenticatedRequest,
    @Body() dto: CreateProductDto,
  ) {
    const { vendor, canManageProducts } = await this.vendors.access(request.user!.uid);
    if (!canManageProducts) {
      throw new ForbiddenException('Votre accès ne permet pas de gérer les articles.');
    }
    // Le rattachement vient du serveur, jamais du formulaire.
    return this.shop.createProduct({ ...dto, vendorId: vendor.id });
  }

  @Patch('products/:id')
  async updateProduct(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: UpdateProductDto,
  ) {
    const { vendor, canManageProducts } = await this.vendors.access(request.user!.uid);
    if (!canManageProducts) {
      throw new ForbiddenException('Votre accès ne permet pas de gérer les articles.');
    }
    const product = await this.shop.productForOwner(id, vendor.id);
    if (!product) throw new NotFoundException('Article introuvable.');
    return this.shop.updateProduct(id, { ...dto, vendorId: vendor.id });
  }

  @Delete('products/:id')
  async deleteProduct(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    const { vendor, canManageProducts } = await this.vendors.access(request.user!.uid);
    if (!canManageProducts) {
      throw new ForbiddenException('Votre accès ne permet pas de gérer les articles.');
    }
    const product = await this.shop.productForOwner(id, vendor.id);
    if (!product) throw new NotFoundException('Article introuvable.');
    return this.shop.deleteProduct(id);
  }

  // ------------------------------------------------------------- commandes

  /** Commandes à préparer — sans les coordonnées du client. */
  @Get('orders')
  async orders(@Req() request: AuthenticatedRequest) {
    const { vendor } = await this.vendors.access(request.user!.uid);
    if (vendor.status !== 'ACTIVE') {
      throw new ForbiddenException(
        'Votre boutique n’est pas encore validée : les commandes apparaîtront ici une fois la boutique active.',
      );
    }
    return this.shop.vendorOrders(vendor.id);
  }

  /**
   * Détail d'une commande de la boutique, **avec** les coordonnées du client.
   *
   * Le vendeur doit pouvoir joindre la personne qui a commandé : sans cela, il
   * prépare un colis sans savoir à qui l'annoncer, et le client rappelle
   * l'opérateur. Le contrôle est le même que partout ici : la commande doit
   * contenir au moins une ligne de **sa** boutique.
   */
  @Get('orders/:id')
  async orderDetail(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    const { vendor } = await this.vendors.access(request.user!.uid);
    const detail = await this.shop.vendorOrderDetail(vendor.id, id);
    return {
      id: detail.order.id,
      reference: detail.order.reference,
      status: detail.order.vendorStatus?.[vendor.id] ?? 'NEW',
      orderStatus: detail.order.status,
      createdAt: detail.order.createdAt,
      currency: detail.order.currency,
      subtotalCents: detail.subtotalCents,
      deliveryCents: detail.deliveryCents,
      totalCents: detail.subtotalCents + detail.deliveryCents,
      note: detail.order.note,
      pickupAgencyId: detail.order.pickupAgencyId,
      lines: detail.lines.map((line) => ({
        name: line.name,
        quantity: line.quantity,
        unitPriceCents: line.unitPriceCents,
        lineTotalCents: line.lineTotalCents,
        // Photo de l'article, relue dans le catalogue de la boutique.
        imageUrl: line.imageUrl ?? null,
      })),
      // Coordonnées du client : c'est l'objet de cette route.
      customer: {
        fullName: detail.order.fullName,
        phone: detail.order.phone,
        email: detail.order.email,
        city: detail.order.city,
        address: detail.order.address,
        country: detail.order.country,
      },
    };
  }

  /**
   * Facture PDF d'une commande de la boutique.
   *
   * `inline` par défaut : le navigateur affiche la facture et l'imprime
   * directement. `?download=1` force le téléchargement d'un fichier, ce que
   * demandent les vendeurs qui archivent leurs ventes.
   */
  @Get('orders/:id/invoice')
  async orderInvoice(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Query('download') download: string | undefined,
    @Res() response: import('express').Response,
  ) {
    const { vendor } = await this.vendors.access(request.user!.uid);
    const detail = await this.shop.vendorOrderDetail(vendor.id, id);
    const order = detail.order;

    const pdf = buildInvoicePdf({
      number: invoiceNumber(order.reference),
      reference: order.reference,
      createdAt:
        order.createdAt instanceof Date ? order.createdAt : new Date(order.createdAt),
      vendorName: vendor.name,
      vendorCity: vendor.city,
      vendorPhone: vendor.phone,
      vendorEmail: vendor.email,
      customerName: order.fullName,
      customerPhone: order.phone,
      customerCity: order.city,
      customerAddress: order.address,
      lines: detail.lines.map((line) => ({
        name: line.name,
        quantity: line.quantity,
        unitPriceCents: line.unitPriceCents,
        lineTotalCents: line.lineTotalCents,
      })),
      subtotalCents: detail.subtotalCents,
      deliveryCents: detail.deliveryCents,
      totalCents: detail.subtotalCents + detail.deliveryCents,
      currency: order.currency,
      status: order.status,
      note: order.note,
      contactEmail: vendor.email,
    });

    const name = `${invoiceNumber(order.reference)}.pdf`;
    response.set({
      'content-type': 'application/pdf',
      'content-disposition': `${download ? 'attachment' : 'inline'}; filename="${name}"`,
      'content-length': String(pdf.length),
      'cache-control': 'private, no-store',
    });
    response.end(pdf);
  }

  @Patch('orders/:id')
  async setOrderStatus(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() body: { status?: string },
  ) {
    const { vendor, canManageOrders } = await this.vendors.access(request.user!.uid);
    if (!canManageOrders) {
      throw new ForbiddenException('Votre accès ne permet pas de gérer les commandes.');
    }
    const status = (body?.status ?? '') as OrderStatus;
    if (!['CONFIRMED', 'PREPARING', 'READY'].includes(status)) {
      throw new BadRequestException(
        'Une boutique peut valider une commande, la passer en préparation ou la marquer prête.',
      );
    }
    return this.shop.setVendorStatus(vendor.id, id, status);
  }

  /**
   * Clients de la boutique, agrégés depuis ses commandes.
   *
   * Le vendeur n'a pas accès à la base clients de l'opérateur : il ne voit que
   * les personnes qui ont commandé **chez lui**, avec le total de leurs achats
   * dans **sa** boutique.
   */
  @Get('clients')
  async clients(@Req() request: AuthenticatedRequest) {
    const { vendor } = await this.vendors.access(request.user!.uid);
    return this.shop.vendorClients(vendor.id, vendor.currency);
  }

  // ------------------------------------------------------------- messagerie

  /**
   * Conversations clients de la boutique.
   *
   * Un membre d'équipe actif les voit aussi : répondre à une question sur un
   * article fait partie de la préparation des commandes, pas de la fiche de
   * la boutique (réservée au propriétaire).
   */
  @Get('messages')
  async messages(@Req() request: AuthenticatedRequest) {
    return this.shopMessages.forVendor(request.user!.uid);
  }

  /** Réponse de la boutique dans une conversation. */
  @Post('messages/:id')
  async replyMessage(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: VendorReplyDto,
  ) {
    return this.shopMessages.replyVendor(request.user!.uid, id, {
      message: dto.message,
      authorName: dto.authorName ?? request.user!.fullName ?? null,
    });
  }

  /** Marque le fil comme lu côté boutique. */
  @Post('messages/:id/read')
  readMessage(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.shopMessages.markVendorRead(request.user!.uid, id);
  }

  // ---------------------------------------------------------------- équipe

  /**
   * Équipe de la boutique.
   *
   * On renvoie les rattachements **et** le nom de chaque membre, pour que
   * l'écran n'ait pas à recroiser l'annuaire complet du personnel.
   */
  /**
   * Invitations d'équipe en cours.
   *
   * Un code à usage unique, valable sept jours, que le propriétaire dicte au
   * futur membre. C'est l'alternative au rattachement par e-mail, qui exigeait
   * une fiche du personnel : un vendeur n'en a pas.
   */
  @Get('team/invites')
  async teamInvites(@Req() request: AuthenticatedRequest) {
    const { vendor, isOwner } = await this.vendors.access(request.user!.uid);
    if (!isOwner) {
      throw new ForbiddenException('Seul le propriétaire gère l’équipe de la boutique.');
    }
    return this.vendors.listInvites(vendor.id);
  }

  @Post('team/invites')
  async createTeamInvite(
    @Req() request: AuthenticatedRequest,
    @Body() body: CreateVendorInviteDto,
  ) {
    const { vendor, isOwner } = await this.vendors.access(request.user!.uid);
    if (!isOwner) {
      throw new ForbiddenException('Seul le propriétaire gère l’équipe de la boutique.');
    }
    return this.vendors.createInvite(vendor.id, body);
  }

  @Delete('team/invites/:id')
  async cancelTeamInvite(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    const { vendor, isOwner } = await this.vendors.access(request.user!.uid);
    if (!isOwner) {
      throw new ForbiddenException('Seul le propriétaire gère l’équipe de la boutique.');
    }
    return this.vendors.cancelInvite(vendor.id, id);
  }

  @Get('team')
  async team(@Req() request: AuthenticatedRequest) {
    const { vendor } = await this.vendors.access(request.user!.uid);
    const members = await this.vendors.listMembers(vendor.id);
    const known = await Promise.all(
      members.map((member) => this.auth.findMemberById(member.memberId).catch(() => null)),
    );
    return members.map((member, index) => ({
      ...member,
      fullName: known[index]?.fullName ?? null,
      email: known[index]?.email ?? null,
    }));
  }

  /**
   * Rattache une personne à l'équipe.
   *
   * Par `memberId` (fiche déjà connue) ou par `email` : un vendeur n'a pas
   * accès à l'annuaire du personnel — `/users` lui est fermé — et ne peut donc
   * pas choisir un identifiant dans une liste. Il saisit l'e-mail de son
   * collègue, on retrouve la fiche. Un e-mail inconnu est refusé : on ne crée
   * pas de compte dans le dos de l'opérateur.
   */
  @Post('team')
  async addTeamMember(
    @Req() request: AuthenticatedRequest,
    @Body() body: AddVendorMemberDto,
  ) {
    const { vendor, isOwner } = await this.vendors.access(request.user!.uid);
    if (!isOwner) {
      throw new ForbiddenException('Seul le propriétaire gère l’équipe de la boutique.');
    }
    const memberId = (body.memberId ?? '').trim();
    const email = (body.email ?? '').trim().toLowerCase();
    if (!memberId && !email) {
      throw new BadRequestException('Indiquez l’e-mail ou choisissez un membre à rattacher.');
    }
    const found = memberId
      ? await this.auth.findMemberById(memberId).catch(() => null)
      : await this.auth.findMemberByEmail(email).catch(() => null);
    if (!found) {
      throw new NotFoundException(
        'Aucun compte ne correspond à cette personne. Envoyez-lui plutôt une invitation par code.',
      );
    }
    // L'`uid` de connexion est ce qui ouvre le back-office : sans lui, le
    // membre figurait dans l'équipe mais ne pouvait pas entrer.
    if (!found.uid) {
      throw new BadRequestException(
        'Cette personne n’a pas encore de compte de connexion. Envoyez-lui une invitation par code.',
      );
    }
    return this.vendors.addMember(vendor.id, {
      ...body,
      memberId: found.id,
      memberUid: found.uid,
      memberEmail: found.email ?? email,
    });
  }

  @Patch('team/:id')
  async updateTeamMember(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() body: UpdateVendorMemberDto,
  ) {
    const { vendor, isOwner } = await this.vendors.access(request.user!.uid);
    if (!isOwner) {
      throw new ForbiddenException('Seul le propriétaire gère l’équipe de la boutique.');
    }
    return this.vendors.updateMember(vendor.id, id, body);
  }

  @Delete('team/:id')
  async removeTeamMember(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    const { vendor, isOwner } = await this.vendors.access(request.user!.uid);
    if (!isOwner) {
      throw new ForbiddenException('Seul le propriétaire gère l’équipe de la boutique.');
    }
    return this.vendors.removeMember(vendor.id, id);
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
    const owned = await this.vendors.findByOwner(user.uid);
    const joined = owned ? null : await this.vendors.findByMember(user.uid);
    const vendor = owned ?? joined?.vendor ?? null;
    const member = joined?.member ?? null;
    // Sans Firestore, la fiche équipe est introuvable : on ne peut pas dire si
    // l'appelant appartient au personnel. On répond `false` plutôt que de
    // laisser croire à un accès d'administration.
    const staff = await this.auth.findMember(user.uid).catch(() => null);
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
            logoUrl: vendor.logoUrl,
            // Sans ces deux champs, le formulaire les croyait vides et les
            // effaçait à chaque enregistrement.
            bannerUrl: vendor.bannerUrl ?? null,
            accentColor: vendor.accentColor ?? null,
          }
        : null,
      /** Le compte est-il propriétaire, ou simple membre de l'équipe ? */
      role: owned ? 'OWNER' : member ? 'MEMBER' : null,
      member: member
        ? {
            id: member.id,
            role: member.role,
            canManageProducts: member.canManageProducts,
            canManageOrders: member.canManageOrders,
            canManageSettings: member.canManageSettings,
          }
        : null,
      /** Un membre du personnel peut aussi ouvrir une boutique ; on le dit. */
      isStaff: Boolean(staff),
      canSelfApprove: settings.autoApprove,
    };
  }
}

/**
 * Activation d'une invitation d'équipe.
 *
 * **Sans session** : le futur membre n'a pas encore de compte, c'est le code
 * qui prouve son invitation. La route crée le compte Firebase, rattache le
 * membre à la boutique et consomme le code, en une seule fois.
 */
@Controller('shop/vendor-invites')
export class ShopVendorInviteController {
  constructor(
    private readonly vendors: ShopVendorService,
    private readonly accounts: FirebaseAccountsService,
  ) {}

  /** Vérifie un code avant création du compte (aperçu de la boutique). */
  @Get('lookup')
  async lookup(@Query('code') code?: string) {
    const invite = await this.vendors.inviteByCode(code ?? '');
    const vendor = await this.vendors.get(invite.vendorId).catch(() => null);
    return {
      email: invite.email,
      fullName: invite.fullName,
      role: invite.role,
      shopName: vendor?.name ?? null,
      slug: vendor?.slug ?? null,
      expiresAt: invite.expiresAt,
    };
  }

  /**
   * Rejoint l'équipe avec un compte **déjà connecté**.
   *
   * Une personne qui a déjà un compte NATAPHIL (cliente, ancienne employée) ne
   * peut pas en créer un second avec la même adresse. Son identité est ici
   * celle de sa session : le code ne peut donc pas être utilisé par quelqu'un
   * d'autre, et son mot de passe n'est jamais redemandé.
   */
  @Post('join')
  @UseGuards(FirebaseAuthGuard)
  async join(
    @Req() request: AuthenticatedRequest,
    @Body() body: { code?: string },
  ) {
    const user = request.user!;
    const result = await this.vendors.redeemInviteForAccount({
      code: body?.code ?? '',
      uid: user.uid,
      email: user.email ?? null,
    });
    return {
      ok: true,
      shopName: result.vendor.name,
      slug: result.vendor.slug,
      role: result.member.role,
    };
  }

  /**
   * Active l'invitation : mot de passe choisi, compte créé, équipe rejointe.
   *
   * Le mot de passe n'est jamais stocké ici : il part directement à Firebase
   * Authentication. Un code déjà utilisé ou expiré est refusé **avant** toute
   * création de compte.
   */
  @Post('activate')
  async activate(
    @Body()
    body: {
      code?: string;
      email?: string;
      password?: string;
      fullName?: string;
    },
  ) {
    const password = body?.password ?? '';
    if (password.length < 8) {
      throw new BadRequestException('Choisissez un mot de passe de 8 caractères minimum.');
    }
    const email = (body?.email ?? '').trim().toLowerCase();
    if (!email) {
      throw new BadRequestException('Indiquez votre adresse e-mail.');
    }
    if (!this.accounts.ready) {
      throw new BadRequestException(
        'La création de compte n’est pas disponible sur ce serveur. Demandez au responsable de vous ouvrir un accès.',
      );
    }
    const result = await this.vendors.redeemInvite({
      code: body?.code ?? '',
      uid: '',
      email,
      password,
      fullName: body?.fullName,
    });
    return {
      ok: true,
      shopName: result.vendor.name,
      slug: result.vendor.slug,
      role: result.member.role,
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
  constructor(
    private readonly vendors: ShopVendorService,
    private readonly shop: ShopService,
  ) {}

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
  updateMarketplaceSettings(@Body() body: MarketplaceSettingsDto) {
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

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.shop.deleteVendor(id);
  }
}
