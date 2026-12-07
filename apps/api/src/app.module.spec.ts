import { describe, expect, it } from 'vitest';
import { Test } from '@nestjs/testing';
import { AppModule } from './app.module.js';

/**
 * Non-régression du démarrage.
 *
 * Les tests des services les construisent à la main, donc ils ne voient jamais
 * les oublis de `imports`/`exports` entre modules Nest. C'est exactement ce qui
 * a cassé le déploiement : `NewsletterService` consomme `MailerService`, mais
 * `NewsletterModule` importait `NotificationsModule` qui ne l'exportait pas, et
 * l'API refusait de démarrer (`UnknownDependenciesException`) alors que tous les
 * tests passaient. Ce test instancie le graphe de dépendances complet.
 */
describe('AppModule', () => {
  it('résout tout le graphe de dépendances (démarrage)', async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();

    expect(moduleRef).toBeDefined();

    await moduleRef.close();
  }, 30_000);
});
