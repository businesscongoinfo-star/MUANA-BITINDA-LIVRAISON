import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { isDemoMode } from '../common/demo-data.js';
import { NotificationQueueService } from '../notifications/notification-queue.service.js';
import { ShopVendorService } from './shop-vendor.service.js';
import { ShopService } from './shop.service.js';

/**
 * Travail de fond, sans dépendre d'une tâche planifiée extérieure : relance des
 * messages en échec, paiements restés en attente, rappels d'abonnement.
 *
 * `BACKGROUND_TASKS=off` le coupe ; hors production, il ne démarre pas.
 */
@Injectable()
export class ShopTasksService implements OnModuleInit {
  private readonly logger = new Logger('ShopTasks');
  private running = false;

  constructor(
    private readonly shop: ShopService,
    private readonly vendors: ShopVendorService,
    private readonly queue: NotificationQueueService,
  ) {}

  onModuleInit(): void {
    if (process.env.BACKGROUND_TASKS === 'off' || process.env.NODE_ENV !== 'production') return;
    setTimeout(() => void this.run(), 2 * 60_000).unref();
    setInterval(() => void this.run(), 30 * 60_000).unref();
  }

  async run(): Promise<void> {
    if (this.running || isDemoMode()) return;
    this.running = true;
    try {
      await this.step('messages', () => this.queue.run({ limit: 30, maxAgeHours: 48 }));
      await this.step('paiements', () => this.shop.sweepPayments());
      await this.step('abonnements', () => this.vendors.remindSubscriptions());
    } finally {
      this.running = false;
    }
  }

  /** Une tâche en panne ne prive pas les autres de leur passage. */
  private async step(name: string, work: () => Promise<unknown>): Promise<void> {
    try {
      await work();
    } catch (error) {
      this.logger.warn(`${name} : ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}
