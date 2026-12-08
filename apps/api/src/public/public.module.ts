import { Module } from '@nestjs/common';
import { PublicController } from './public.controller.js';
import { ShipmentsModule } from '../shipments/shipments.module.js';
import { CustomersModule } from '../customers/customers.module.js';
import { AgenciesModule } from '../agencies/agencies.module.js';
import { ClientAccountsModule } from '../client-accounts/client-accounts.module.js';

/**
 * Routes publiques du site vitrine.
 *
 * Réutilise les services existants : aucune duplication de logique métier, mais
 * uniquement des réponses réduites au strict nécessaire.
 */
@Module({
  imports: [
    ShipmentsModule,
    CustomersModule,
    AgenciesModule,
    ClientAccountsModule,
  ],
  controllers: [PublicController],
})
export class PublicModule {}
