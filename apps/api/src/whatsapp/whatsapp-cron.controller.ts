import {
  Controller,
  ForbiddenException,
  Get,
  Headers,
  Logger,
  Post,
  Query,
} from '@nestjs/common';
import { timingSafeEqual } from 'node:crypto';
import { WhatsappService } from './whatsapp.service.js';

/**
 * Déclencheur planifié du canal WhatsApp.
 *
 * Le cron Vercel n'a pas de session Firebase : il ne peut donc pas passer par
 * `POST /whatsapp/run` (réservé aux administrateurs connectés). Cette route
 * est la seule du module à accepter un **secret partagé**.
 *
 * Trois garde-fous :
 *  - sans `WHATSAPP_CRON_SECRET` défini, la route refuse tout (403) : aucune
 *    surface d'attaque nouvelle tant que l'exploitant n'a rien configuré ;
 *  - comparaison en temps constant, pour ne pas laisser fuiter le secret
 *    octet par octet ;
 *  - l'appel ne peut que **traiter la file existante**. Il ne crée aucun
 *    message et ne permet donc pas d'écrire à un client choisi.
 */
@Controller('whatsapp/cron')
export class WhatsappCronController {
  private readonly logger = new Logger('WhatsappCron');

  constructor(private readonly whatsapp: WhatsappService) {}

  /** Groupe de crons Vercel (GET) et appels manuels (POST). */
  @Get()
  runGet(
    @Headers('x-cron-secret') secret: string | undefined,
    @Query('limit') limit?: string,
  ) {
    return this.run(secret, limit);
  }

  @Post()
  runPost(
    @Headers('x-cron-secret') secret: string | undefined,
    @Query('limit') limit?: string,
  ) {
    return this.run(secret, limit);
  }

  private async run(secret: string | undefined, limit?: string) {
    this.assertSecret(secret);

    const parsed = Number.parseInt(limit ?? '', 10);
    const bounded = Number.isFinite(parsed)
      ? Math.min(Math.max(parsed, 1), 100)
      : 20;

    const started = Date.now();
    const report = await this.whatsapp.run({ limit: bounded });
    this.logger.log(
      `File WhatsApp traitée : ${report.processed} message(s), ${report.accepted} accepté(s), ${report.retrying} à relancer.`,
    );

    return {
      ...report,
      at: new Date().toISOString(),
      durationMs: Date.now() - started,
    };
  }

  private assertSecret(secret: string | undefined): void {
    const expected = process.env.WHATSAPP_CRON_SECRET;
    if (!expected) {
      throw new ForbiddenException(
        'WHATSAPP_CRON_SECRET n’est pas configuré sur le serveur : déclencheur planifié refusé.',
      );
    }
    if (!secret) throw new ForbiddenException('Secret de cron manquant.');

    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(secret, 'utf8');
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw new ForbiddenException('Secret de cron invalide.');
    }
  }
}
