import { Controller, Get } from '@nestjs/common';
import { AppService } from './app.service.js';
import { FirestoreService } from './firebase/firestore.service.js';

@Controller()
export class AppController {
  constructor(
    private readonly appService: AppService,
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

  @Get()
  getHello(): string {
    return this.appService.getHello();
  }
}
