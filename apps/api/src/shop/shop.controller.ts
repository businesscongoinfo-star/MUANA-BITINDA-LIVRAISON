import {
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { FirebaseAuthGuard, ManagerGuard } from '../firebase/auth.guard.js';
import { ShopService } from './shop.service.js';
import {
  CreateOrderDto,
  CreateProductDto,
  ListOrdersQueryDto,
  UpdateOrderDto,
  UpdateProductDto,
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
  constructor(private readonly shop: ShopService) {}

  /** Articles en vente, triés par ordre d'affichage. */
  @Get('products')
  products() {
    return this.shop.publicProducts();
  }

  /** Dépôt d'une commande (rejouable avec `clientKey`). */
  @Post('orders')
  createOrder(@Body() dto: CreateOrderDto) {
    return this.shop.createOrder(dto);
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
      lines: order.lines,
      totalCents: order.totalCents,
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
  constructor(private readonly shop: ShopService) {}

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
  listOrders(@Query() query: ListOrdersQueryDto) {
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
