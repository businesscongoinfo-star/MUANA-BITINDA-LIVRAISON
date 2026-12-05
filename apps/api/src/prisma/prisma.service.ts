import { Global, Injectable, Module, OnModuleDestroy } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';

/**
 * Accès à la base via Prisma avec l'adaptateur `pg` (driver pur JS).
 *
 * Si `DATABASE_URL` est absent (ex. première mise en ligne sans base branchée),
 * on ne bloque pas le démarrage : les routes qui touchent la base renverront
 * une erreur 503 explicite plutôt qu'un crash de la fonction serverless.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor() {
    const connectionString = process.env.DATABASE_URL;

    super(
      connectionString
        ? { adapter: new PrismaPg({ connectionString }) }
        : {
            adapter: new PrismaPg({
              // Cible inévitablement injoignable : la connexion échoue à la
              // première requête, ce qui est converti en 503 côté contrôleur.
              connectionString: 'postgresql://127.0.0.1:1/none?connect_timeout=1',
            }),
          },
    );
  }

  get isConfigured(): boolean {
    return Boolean(process.env.DATABASE_URL);
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}

@Global()
@Module({
  providers: [PrismaService],
  exports: [PrismaService],
})
export class PrismaModule {}
