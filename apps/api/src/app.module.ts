import { Module } from '@nestjs/common';
import { createObserveModule } from '@nestjs/observe';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { RateLimitInterceptor } from './common/rate-limit.interceptor.js';
import { AuditInterceptor } from './audit/audit.interceptor.js';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { FirebaseModule } from './firebase/firebase.module.js';
import { AuthModule } from './auth/auth.module.js';
import { AgenciesModule } from './agencies/agencies.module.js';
import { NetworkModule } from './network/network.module.js';
import { ClientAccountsModule } from './client-accounts/client-accounts.module.js';
import { SupportModule } from './support/support.module.js';
import { TeamMessagingModule } from './team-messaging/team-messaging.module.js';
import { CustomersModule } from './customers/customers.module.js';
import { ShipmentsModule } from './shipments/shipments.module.js';
import { UsersModule } from './users/users.module.js';
import { PublicModule } from './public/public.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { WhatsappModule } from './whatsapp/whatsapp.module.js';
import { FilesModule } from './files/files.module.js';
import { QuotesModule } from './quotes/quotes.module.js';
import { ShopModule } from './shop/shop.module.js';
import { PaymentsModule } from './payments/payments.module.js';
import { CatalogModule } from './catalog/catalog.module.js';
import { SiteModule } from './site/site.module.js';
import { NewsletterModule } from './newsletter/newsletter.module.js';
import { MotoModule } from './moto/moto.module.js';
import { AuditModule } from './audit/audit.module.js';
import { StatusController } from './status/status.controller.js';
import { BootstrapController } from './auth/bootstrap.controller.js';

export const { ObserveModule, ObserveInstrument } = createObserveModule();

@Module({
  imports: [
    // Distributed tracing, auto-correlated logs, request/job metrics, error
    // telemetry, alarms, and more — out of the box. Sign up at https://observe.nestjs.com,
    // then run `npx @nestjs/observe link` to write your key pair into .env.
    ObserveModule.forRoot({
      appKey: process.env.OBSERVE_APP_KEY ?? 'YOUR_APP_KEY',
      appSecret: process.env.OBSERVE_APP_SECRET ?? 'YOUR_APP_SECRET',
      serviceId: 'api',
    }),
    FirebaseModule,
    AuthModule,
    AgenciesModule,
    NetworkModule,
    ClientAccountsModule,
    SupportModule,
    TeamMessagingModule,
    CustomersModule,
    ShipmentsModule,
    UsersModule,
    PublicModule,
    NotificationsModule,
    // Canal WhatsApp (ajout de la vague 5) : modules indépendants du reste.
    WhatsappModule,
    // Envoi de photos (appareil ou galerie) vers Firebase Storage.
    FilesModule,
    QuotesModule,
    ShopModule,
    PaymentsModule,
    CatalogModule,
    SiteModule,
    NewsletterModule,
    AuditModule,
    MotoModule,
  ],
  controllers: [AppController, StatusController, BootstrapController],
  providers: [
    AppService,
    // Limitation de débit globale : voir common/rate-limit.interceptor.ts.
    { provide: APP_INTERCEPTOR, useClass: RateLimitInterceptor },
    { provide: APP_INTERCEPTOR, useClass: AuditInterceptor },
  ],
})
export class AppModule {}
