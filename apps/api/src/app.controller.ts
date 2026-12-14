import { Controller, Get } from '@nestjs/common';
import { FirestoreService } from './firebase/firestore.service.js';

@Controller()
export class AppController {
  constructor(
    private readonly firestore: FirestoreService,
  ) {}

  /**
   * Sonde de disponibilité.
   *
   * Elle est montée hors du préfixe `/api` (voir `main.ts`) pour rester
   * joignable même si le routage de l'API change, et elle ne touche pas la
   * base : une sonde doit répondre vite. Les écrans d'administration
   * l'interrogent pour distinguer « API en ligne, base absente » d'une panne
   * réseau.
   */
  @Get('health')
  health() {
    return {
      ok: true,
      database: this.firestore.ready ? 'firestore' : 'demo',
      uptime: Math.round(process.uptime()),
    };
  }

  /**
   * Racine du service.
   *
   * Sert de sonde par défaut aux hébergeurs (Render interroge `/` tant qu'aucun
   * chemin de santé n'est déclaré). Elle répond la même chose que `/health`,
   * en 200, sans toucher à la base : une racine qui renvoie 404 fait passer un
   * service en parfaite santé pour un service mort.
   */
  @Get()
  getHello(): { ok: true; service: 'api'; health: string } {
    return { ok: true, service: 'api', health: '/health' };
  }
}
