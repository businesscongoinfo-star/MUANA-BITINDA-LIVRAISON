import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DatabaseExceptionFilter } from './common/database.filter.js';
import { securityHeaders } from './common/security-headers.js';
import { AppModule, ObserveInstrument } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    instrument: ObserveInstrument,
    // Signature du webhook WhatsApp (voir whatsapp-webhook.controller.ts).
    rawBody: true,
  });

  app.use(securityHeaders);

  // Autorise le front Next.js (dev) à appeler l'API.
  app.enableCors({
    origin: (process.env.CORS_ORIGINS ?? 'http://localhost:3000').split(','),
    credentials: true,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: false },
    }),
  );

  app.useGlobalFilters(new DatabaseExceptionFilter());
  // `/health` et `/` restent hors du préfixe : les deux servent de sonde de
  // disponibilité (Render interroge `/` par défaut, les écrans d'administration
  // interrogent `/health`). Avec le préfixe, `/` renvoyait 404 et l'hébergeur
  // attendait indéfiniment avant d'abandonner le déploiement.
  app.setGlobalPrefix('api', { exclude: ['health', '/'] });

  await app.listen(process.env.PORT ?? 3001);
}
await bootstrap();
