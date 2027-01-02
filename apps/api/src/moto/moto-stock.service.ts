import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { newId } from '../firebase/firestore.utils.js';
import { MotoNotifier } from './moto-notifier.service.js';
import type { MovementDto, ProductDto } from './moto.dto.js';
import { MotoPeopleService } from './moto-people.service.js';
import { MotoStore } from './moto.store.js';
import type { Movement, MovementType, Product, Ride } from './moto.types.js';
import { localDay } from './pricing.js';

/**
 * Stock des e-commerçants dans notre dépôt.
 *
 * La quantité n'est jamais saisie directement : elle change par un mouvement,
 * et chaque mouvement garde le solde qu'il laisse. Une livraison qui part sort
 * la marchandise toute seule ; un échec l'y remet.
 */
@Injectable()
export class MotoStockService {
  constructor(
    private readonly store: MotoStore,
    private readonly people: MotoPeopleService,
    private readonly notifier: MotoNotifier,
  ) {}

  async products(merchantId: string): Promise<Product[]> {
    return (await this.store.products.where('merchantId', ['==', merchantId])).sort(
      (a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name),
    );
  }

  async movements(merchantId: string, from: string, to: string): Promise<Movement[]> {
    return (
      await this.store.movements.where('merchantDay', ...this.store.between(`${merchantId}_${from}`, `${merchantId}_${to}`))
    ).sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
  }

  async addProduct(merchantId: string, dto: ProductDto, by: string | null): Promise<Product> {
    await this.people.merchant(merchantId);
    const now = new Date();
    const product: Product = {
      id: newId(),
      merchantId,
      name: dto.name.trim(),
      sku: dto.sku?.trim() || null,
      price: dto.price ?? 0,
      quantity: 0,
      alertAt: dto.alertAt ?? 0,
      active: true,
      createdAt: now,
      updatedAt: now,
    };
    await this.store.products.put(product.id, product);
    if (dto.quantity) {
      await this.apply(product.id, 'IN', () => dto.quantity!, { by, note: null });
    }
    return this.product(product.id);
  }

  async editProduct(id: string, dto: Partial<ProductDto>): Promise<Product> {
    const product = await this.product(id);
    await this.store.products.put(id, {
      name: dto.name?.trim() || product.name,
      sku: dto.sku === undefined ? product.sku : dto.sku?.trim() || null,
      price: dto.price ?? product.price,
      alertAt: dto.alertAt ?? product.alertAt,
      active: dto.active ?? product.active,
      updatedAt: new Date(),
    });
    return this.product(id);
  }

  /** Entrée, sortie ou inventaire saisi par l'équipe. */
  async move(id: string, dto: MovementDto, by: string | null): Promise<Product> {
    if (dto.type !== 'ADJUST' && dto.quantity === 0) {
      throw new BadRequestException('Indiquez une quantité.');
    }
    await this.apply(
      id,
      dto.type,
      (stock) => {
        if (dto.type === 'ADJUST') return dto.quantity - stock;
        if (dto.type === 'IN') return dto.quantity;
        if (dto.quantity > stock) {
          throw new BadRequestException(`Il n’y a que ${stock} unité(s) en stock.`);
        }
        return -dto.quantity;
      },
      { by, note: dto.note?.trim() || null },
    );
    return this.product(id);
  }

  /** Vérifie que le dépôt a de quoi servir cette course. */
  async assertAvailable(ride: Pick<Ride, 'items'>): Promise<void> {
    for (const item of ride.items) {
      const product = await this.store.products.get(item.productId);
      if (product && product.quantity < item.quantity) {
        throw new BadRequestException(
          `Stock insuffisant pour « ${product.name} » : ${product.quantity} en dépôt, ${item.quantity} demandé(s).`,
        );
      }
    }
  }

  /** Mouvement automatique d'une course : sortie au départ, retour si échec. */
  async forRide(ride: Ride, type: 'DELIVERY' | 'RETURN', by: string | null): Promise<void> {
    for (const item of ride.items) {
      await this.apply(item.productId, type, () => (type === 'DELIVERY' ? -item.quantity : item.quantity), {
        by,
        note: null,
        ride: ride.reference,
      }).catch((error: unknown) => {
        // Article supprimé entre-temps : la course, elle, doit continuer.
        if (!(error instanceof NotFoundException)) throw error;
      });
    }
  }

  private async product(id: string): Promise<Product> {
    const product = await this.store.products.get(id);
    if (!product) throw new NotFoundException('Cet article n’existe plus.');
    return product;
  }

  private async apply(
    id: string,
    type: MovementType,
    change: (stock: number) => number,
    info: { by: string | null; note: string | null; ride?: string },
  ): Promise<void> {
    const now = new Date();
    const { product, quantity } = await this.store.products.transact([id], (docs) => {
      const found = docs.get(id);
      if (!found) throw new NotFoundException('Cet article n’existe plus.');
      const delta = change(found.quantity);
      const next = { ...found, quantity: found.quantity + delta };
      return {
        writes: new Map([[id, { quantity: next.quantity, updatedAt: now }]]),
        result: { product: next, quantity: delta },
      };
    });
    if (quantity === 0) return;

    const day = localDay(now);
    const movement: Movement = {
      id: newId(),
      merchantId: product.merchantId,
      productId: id,
      productName: product.name,
      type,
      quantity,
      balance: product.quantity,
      rideReference: info.ride ?? null,
      note: info.note,
      by: info.by,
      day,
      merchantDay: `${product.merchantId}_${day}`,
      createdAt: now,
    };
    await this.store.movements.put(movement.id, movement);

    // Une seule alerte, au passage du seuil.
    if (quantity < 0 && product.quantity <= product.alertAt && product.quantity - quantity > product.alertAt) {
      const merchant = await this.store.merchants.get(product.merchantId);
      if (merchant) this.notifier.lowStock(product, merchant);
    }
  }
}
