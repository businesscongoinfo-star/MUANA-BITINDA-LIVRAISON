import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';

/**
 * Accès à la base via Prisma avec l'adaptateur `pg` (driver pur JS).
 *
 * Si `DATABASE_URL` est absent, on cible une adresse injoignable : la requête
 * échoue vite et le filtre global la traduit en 503 explicite.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor() {
    super({
      adapter: new PrismaPg({
        connectionString:
          process.env.DATABASE_URL ??
          'postgresql://127.0.0.1:1/none?connect_timeout=1',
      }),
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
