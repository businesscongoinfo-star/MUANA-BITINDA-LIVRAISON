import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DatabaseExceptionFilter } from './common/database.filter.js';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';

/**
 * Point d'entrée pour un déploiement serverless (Vercel).
 *
 * En local, `main.ts` reste utilisé (`npm run start:dev`).
 * Vercel appelle `api/index.js` et réutilise l'instance Nest entre les
 * invocations à chaud : on ne recrée pas l'application à chaque requête.
 */
type Cached = { app: NestExpressApplication } | undefined;

let cached: Cached;

export async function createApp(): Promise<NestExpressApplication> {
  if (cached?.app) return cached.app;

  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: ['error', 'warn', 'log'],
    // Le webhook WhatsApp est signé sur le **corps brut** : sans lui, la
    // signature de Meta ne peut pas être recalculée et le webhook est refusé.
    rawBody: true,
  });

  app.enableCors({
    origin: (process.env.CORS_ORIGINS ?? '*').split(','),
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
  app.setGlobalPrefix('api');

  await app.init();

  cached = { app };
  return app;
}
