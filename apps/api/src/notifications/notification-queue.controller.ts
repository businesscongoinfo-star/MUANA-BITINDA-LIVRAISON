import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { IsString, MaxLength, MinLength } from 'class-validator';
import { FirebaseAuthGuard, ManagerGuard } from '../firebase/auth.guard.js';
import { NotificationQueueService } from './notification-queue.service.js';
import { EVENT_LABELS } from './event-templates.js';
import { ListQueueQueryDto, RunQueueDto } from '../shipments/interoffice.dto.js';

class TestQueueDto {
  /** Numéro de suivi servant au message de vérification. */
  @IsString()
  @MinLength(3)
  @MaxLength(40)
  trackingNumber!: string;

  /** Événement à simuler (`READY_FOR_PICKUP`…). */
  @IsString()
  @MaxLength(40)
  event!: string;
}

/**
 * Supervision de la file d'envoi.
 *
 * Le worker qui « rattrape » les échecs est déclenché par le cron Vercel via
 * `POST /notifications/queue/run` : aucune tâche ne dépend donc du navigateur
 * d'un employé (exigence du point 12 du cahier des charges).
 */
@Controller('notifications/queue')
export class NotificationQueueController {
  constructor(private readonly queue: NotificationQueueService) {}

  /** Vue de la file : statuts, tentatives, dernier message d'erreur. */
  @Get()
  @UseGuards(FirebaseAuthGuard)
  list(@Query() query: ListQueueQueryDto) {
    return this.queue.list(query);
  }

  /** Gabarits disponibles (l'interface propose une liste fermée). */
  @Get('events')
  @UseGuards(FirebaseAuthGuard)
  events() {
    return Object.entries(EVENT_LABELS).map(([value, label]) => ({ value, label }));
  }

  @Get(':id')
  @UseGuards(FirebaseAuthGuard)
  findOne(@Param('id') id: string) {
    return this.queue.findOne(id);
  }

  /** Traite les messages échus (cron Vercel, ou bouton « Lancer la file »). */
  @Post('run')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('settings.manage'))
  run(@Body() dto: RunQueueDto) {
    return this.queue.run({
      limit: dto.limit ?? 20,
      channel: dto.channel === 'both' ? undefined : dto.channel,
    });
  }

  /** Relance immédiate d'un message en échec. */
  @Post(':id/retry')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('settings.manage'))
  retry(@Param('id') id: string) {
    return this.queue.retry(id);
  }

  /**
   * Vérification de bout en bout : met un message de test en file pour un
   * colis réel et renvoie le résultat de l'envoi. C'est ce bouton que le
   * superviseur utilise après avoir branché Resend ou Twilio.
   */
  @Post('test')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('settings.manage'))
  test(@Body() dto: TestQueueDto) {
    return this.queue.testMessage(dto.trackingNumber, dto.event);
  }
}
