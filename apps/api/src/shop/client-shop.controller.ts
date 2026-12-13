import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { AuthenticatedRequest } from '../firebase/auth.guard.js';
import { ClientAuthGuard } from '../client-accounts/client-auth.guard.js';
import { ClientAccountsService } from '../client-accounts/client-accounts.service.js';
import { ShopService } from './shop.service.js';
import { ShopMessagesService } from './shop-messages.service.js';
import {
  ClaimShopOrderDto,
  ClientReplyDto,
  StartShopConversationDto,
} from './shop.dto.js';

/**
 * Espace **client** de la boutique.
 *
 * Distinct de `/client/support` : ici on ne parle pas à l'opérateur mais au
 * **vendeur** d'un article, et on retrouve **ses commandes**. Les deux portes
 * se ressemblent volontairement (même garde, même règle 404), parce que c'est
 * le même client qui passe de l'une à l'autre.
 *
 * Aucune identité ne vient de l'URL : le jeton identifie le client, et les
 * lectures sont bornées par son `uid` (messages) ou par son e-mail et son
 * téléphone (commandes).
 */
@Controller('client/shop')
@UseGuards(ClientAuthGuard)
export class ClientShopController {
  constructor(
    private readonly messages: ShopMessagesService,
    private readonly shop: ShopService,
    private readonly accounts: ClientAccountsService,
  ) {}

  // ------------------------------------------------------------ conversations

  /** Conversations du client avec les boutiques, la plus récente d'abord. */
  @Get('conversations')
  async conversations(@Req() request: AuthenticatedRequest) {
    const uid = request.user!.uid;
    const [data, unread] = await Promise.all([
      this.messages.forClient(uid),
      this.messages.unreadForClient(uid),
    ]);
    return { data, unread };
  }

  /** Ouvre (ou reprend) une conversation avec une boutique. */
  @Post('conversations')
  async start(
    @Body() dto: StartShopConversationDto,
    @Req() request: AuthenticatedRequest,
  ) {
    const user = request.user!;
    // Nom et e-mail : ceux du compte, jamais ceux du formulaire quand l'API
    // les connaît déjà — un client ne signe pas au nom d'un autre.
    const account = await this.accounts
      .ensureAccount(user.uid, user.email)
      .catch(() => null);
    return this.messages.startClientConversation(user.uid, {
      vendorSlug: dto.vendorSlug,
      vendorId: dto.vendorId,
      productId: dto.productId,
      subject: dto.subject,
      message: dto.message,
      clientName: dto.clientName?.trim() || account?.fullName || user.name || 'Client',
      clientEmail: account?.email ?? user.email ?? dto.clientEmail ?? null,
    });
  }

  @Get('conversations/:id')
  conversation(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.messages.clientConversation(request.user!.uid, id);
  }

  @Post('conversations/:id/messages')
  async reply(
    @Param('id') id: string,
    @Body() dto: ClientReplyDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.messages.appendClient(id, request.user!.uid, {
      body: dto.message,
      clientName: dto.clientName,
    });
  }

  /** Marque le fil comme lu : le badge du menu retombe à zéro. */
  @Post('conversations/:id/read')
  read(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.messages.markClientRead(request.user!.uid, id);
  }

  // ---------------------------------------------------------------- commandes

  /**
   * Rattache une commande passée **avant** la création du compte.
   *
   * Référence + 4 derniers chiffres du téléphone, comme le reçu. Le
   * rattachement est définitif : une commande déjà rattachée à un autre compte
   * n'est jamais reprise (403).
   */
  @Post('orders/claim')
  async claim(
    @Body() dto: ClaimShopOrderDto,
    @Req() request: AuthenticatedRequest,
  ) {
    const order = await this.shop.claimOrder(
      request.user!.uid,
      dto.reference,
      dto.phone,
    );
    return {
      id: order.id,
      reference: order.reference,
      status: order.status,
      totalCents: order.totalCents,
      currency: order.currency,
    };
  }

  /**
   * Historique des commandes du client connecté.
   *
   * La vignette de chaque ligne est jointe : le client doit reconnaître ce
   * qu'il a acheté sans ouvrir chaque commande.
   */
  @Get('orders')
  async orders(@Req() request: AuthenticatedRequest) {
    const user = request.user!;
    const account = await this.accounts
      .ensureAccount(user.uid, user.email)
      .catch(() => null);

    const rows = await this.shop.ordersForClient({
      uid: user.uid,
      email: account?.email ?? user.email ?? null,
      phone: account?.phone ?? null,
    });

    const data = await Promise.all(
      rows.slice(0, 100).map(async (order) => {
        const photos = await this.shop.orderLinePhotos(order);
        return {
          id: order.id,
          reference: order.reference,
          status: order.status,
          createdAt: order.createdAt,
          currency: order.currency,
          totalCents: order.totalCents,
          city: order.city,
          pickupAgencyId: order.pickupAgencyId,
          note: order.note,
          lines: order.lines.map((line) => ({
            productId: line.productId,
            name: line.name,
            quantity: line.quantity,
            unitPriceCents: line.unitPriceCents,
            lineTotalCents: line.lineTotalCents,
            vendorName: line.vendorName,
            imageUrl: photos.get(line.productId) ?? null,
          })),
        };
      }),
    );

    return {
      data,
      meta: {
        total: data.length,
        spentCents: data
          .filter((order) => order.status !== 'CANCELLED')
          .reduce((sum, order) => sum + order.totalCents, 0),
        currency: data[0]?.currency ?? null,
      },
    };
  }
}
